import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import express, { type Request, type Response } from 'express';
import mongoose from 'mongoose';
import { resumePendingDeletions } from './src/server/services/account.ts';
import { initAuthSecret, verifyMutationOrigin } from './src/server/auth.ts';
import { initMonitoring } from './src/server/monitoring.ts';
import { shutdownPostHogAi } from './src/server/gemini.ts';
import { initPostHogLogs, serverLog, shutdownPostHogLogs } from './src/server/posthogLogs.ts';
import { config, isProduction, telemetryConfig } from './src/server/config.ts';
import { connectDatabase } from './src/server/db.ts';
import { errorHandler } from './src/server/middleware/errorHandler.ts';
import { HttpError, route } from './src/server/utils/http.ts';
import { DEFAULT_TAGLINE, getPricingConfig, getSetting, listTemplatePlans } from './src/server/repository.ts';
import { adminRouter, studioRouter } from './src/server/routes/admin.ts';
import { adaptiveRouter } from './src/server/routes/adaptive.ts';
import { aiRouter } from './src/server/routes/ai.ts';
import { accountRouter } from './src/server/routes/account.ts';
import { authRouter } from './src/server/routes/auth.ts';
import { billingRouter } from './src/server/routes/billing.ts';
import { contentRouter } from './src/server/routes/content.ts';
import { cardioRouter } from './src/server/routes/cardio.ts';
import { badgesRouter, challengesRouter, leaderboardRouter, notificationsRouter } from './src/server/routes/engagement.ts';
import { foodRouter } from './src/server/routes/food.ts';
import { mealsRouter } from './src/server/routes/meals.ts';
import { nutritionRouter } from './src/server/routes/nutrition.ts';
import { trainingRouter } from './src/server/routes/training.ts';
import { muscleMapRouter } from './src/server/routes/muscleMap.ts';
import { SEED_FOODS } from './src/data/foods.ts';
import { ExerciseModel } from './src/server/models/index.ts';
import { seedDatabase } from './src/server/seed.ts';
import { getPlatformIntegrations } from './src/server/services/integrations.ts';

initMonitoring();
initPostHogLogs();
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
// Server-Sent Events must not be buffered by compression.
app.use(compression({ filter: (req, res) => !String(res.getHeader('Content-Type') ?? '').startsWith('text/event-stream') && compression.filter(req, res) }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(
  express.json({
    limit: '2mb',
    // Payment webhooks verify a signature over the exact bytes received.
    verify: (req, _res, buf) => {
      if (req.url?.startsWith('/api/webhooks/')) (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);

// Block cross-site browser writes, including on public routes such as sign-in.
// Payment webhooks are server-to-server and carry their own signatures.
app.use('/api', (req, _res, next) => {
  if (req.path.startsWith('/webhooks/') || verifyMutationOrigin(req)) return next();
  next(new HttpError(403, 'Cross-origin request blocked.'));
});

// ---------- HEALTH & CONFIG ----------
app.get('/api/health', (_req: Request, res: Response) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ ok, integrations: getPlatformIntegrations() });
});

app.get(
  '/api/public/config',
  route(async (_req, res) => {
    const [pricing, brandTagline, templates, exerciseCount] = await Promise.all([
      getPricingConfig(),
      getSetting<string>('brand_tagline'),
      listTemplatePlans(),
      ExerciseModel.estimatedDocumentCount(),
    ]);
    res.json({
      pricing,
      integrations: getPlatformIntegrations(),
      brandTagline: brandTagline || DEFAULT_TAGLINE,
      featuredPlan: templates[0] ?? null,
      /** Real catalogue sizes, shown on the marketing site. */
      stats: { exercises: exerciseCount, foods: SEED_FOODS.length },
      /** Public client identifiers only (never secrets). Empty strings mean the feature is off. */
      telemetry: {
        posthogKey: telemetryConfig.posthogKey,
        posthogHost: telemetryConfig.posthogHost,
        sentryDsn: telemetryConfig.sentryWebDsn,
        sentryMobileDsn: telemetryConfig.sentryMobileDsn,
        environment: telemetryConfig.environment,
        release: telemetryConfig.release,
      },
    });
  })
);

app.use('/api/auth', authRouter);
app.use('/api/account', accountRouter);
app.use('/api/content', contentRouter);
app.use('/api/admin', adminRouter);
app.use('/api/ai/studio', studioRouter);
app.use('/api/ai', aiRouter);
app.use('/api/nutrition', nutritionRouter);
app.use('/api/food', foodRouter);
app.use('/api/meals', mealsRouter);
app.use('/api/cardio', cardioRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/challenges', challengesRouter);
app.use('/api/badges', badgesRouter);
app.use('/api/leaderboard', leaderboardRouter);
app.use('/api', billingRouter);
app.use('/api', adaptiveRouter);
app.use('/api/progress/muscle-map', muscleMapRouter);
app.use('/api', trainingRouter);
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Unknown API route.')));
app.use(errorHandler);

// ---------- VITE DEV MIDDLEWARE / PROD STATIC ----------
async function startServer() {
  await connectDatabase();
  await initAuthSecret();
  await seedDatabase();
  const resumed = await resumePendingDeletions();
  if (resumed) {
    console.log(`Finished ${resumed} interrupted account deletion(s).`);
    serverLog.info('Resumed interrupted account deletions', { resumed_count: resumed });
  }

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found. Run npm run build.');
      }
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`REPWISE server listening on http://0.0.0.0:${config.port} (${isProduction ? 'production' : 'development'})`);
    serverLog.info('Server started', { port: config.port, mode: isProduction ? 'production' : 'development' });
  });
}

// Flush buffered PostHog logs on shutdown only; never block startup or request handling on delivery.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    serverLog.info('Server shutting down', { signal });
    void Promise.all([shutdownPostHogLogs(), shutdownPostHogAi()]).finally(() => process.exit(0));
  });
}

startServer().catch((err) => {
  // Driver messages can echo the connection string, so credentials are masked before logging.
  console.error('Startup failed:', String(err?.message ?? err).replace(/\/\/[^@/\s]+@/g, '//***@'));
  serverLog.error('Server startup failed', { error_name: String(err?.name ?? 'Error') });
  void shutdownPostHogLogs(2000).finally(() => process.exit(1));
});

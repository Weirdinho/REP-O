import 'dotenv/config';
import { flushMonitoring, initMonitoring, release, reportError } from './src/server/monitoring.ts';

initMonitoring();
import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import express, { type Request, type Response } from 'express';
import mongoose from 'mongoose';
import { viewShared } from './src/server/controllers/shareController.ts';
import { unsubscribePage, unsubscribeDo } from './src/server/controllers/notificationController.ts';
import { jsonBody, plainInput } from './src/server/middleware/input.ts';
import { network, networkBudget, rateLimit } from './src/server/middleware/rateLimit.ts';
import { securityHeaders } from './src/server/middleware/securityHeaders.ts';
import { startScheduler } from './src/server/services/scheduler.ts';
import { resumePendingDeletions } from './src/server/services/account.ts';
import { USER_COOKIE_NAME, extractToken, initAuthSecret, verifyMutationOrigin } from './src/server/auth.ts';
import { config, isProduction } from './src/server/config.ts';
import { connectDatabase } from './src/server/db.ts';
import { errorHandler } from './src/server/middleware/errorHandler.ts';
import { HttpError, route } from './src/server/utils/http.ts';
import { logError, oneLine, requestId } from './src/server/utils/log.ts';
import { warnAtStart } from './src/server/services/securityCheck.ts';
import { planLimits } from './src/server/services/entitlements.ts';
import { DEFAULT_TAGLINE, getPricingConfig, getSetting, listTemplatePlans } from './src/server/repository.ts';
import { SEED_FOODS } from './src/data/foods.ts';
import { ExerciseModel } from './src/server/models/index.ts';
import { seedDatabase } from './src/server/seed.ts';
import { API_ROUTES } from './src/server/routes/index.ts';
import { getPlatformIntegrations } from './src/server/services/integrations.ts';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
// Express shows error details to visitors unless it is told that this is production, and it only looks at NODE_ENV.
app.set('env', isProduction ? 'production' : 'development');
// ?a[$gt]=1 stays a strange name with a plain value instead of becoming an object.
app.set('query parser', 'simple');
app.use(requestId);
// Server-Sent Events must not be buffered by compression.
app.use(compression({ filter: (req, res) => !String(res.getHeader('Content-Type') ?? '').startsWith('text/event-stream') && compression.filter(req, res) }));
// CSP_MODE=report-only | off lets you loosen the policy without a code change if a new third-party script is added.
app.use(securityHeaders({ production: isProduction, cspMode: process.env.CSP_MODE?.trim() }));
// Block cross-site browser writes, including on public routes such as sign-in.
// Payment webhooks are server-to-server and carry their own signatures.
app.use('/api', (req, _res, next) => {
  if (req.path.startsWith('/webhooks/') || verifyMutationOrigin(req)) return next();
  next(new HttpError(403, 'Cross-origin request blocked.'));
});
// Only now is anything read: who sends too much, or from another website, has been turned away.
app.use('/api', networkBudget);
app.use(jsonBody, plainInput);

// ---------- HEALTH & CONFIG ----------
// Liveness: the process is up and answering. Does not touch the database, so a database blip never restarts the server.
app.get('/healthz', (_req: Request, res: Response) => {
  res.json({ ok: true, uptimeSec: Math.round(process.uptime()) });
});

// Readiness: the database answers a ping. Use this for uptime monitors. Reveals the release id, nothing private.
app.get(
  '/api/health',
  route(async (_req, res) => {
    let db = mongoose.connection.readyState === 1;
    if (db) {
      try {
        await mongoose.connection.db!.admin().ping();
      } catch {
        db = false;
      }
    }
    res.status(db ? 200 : 503).json({ ok: db, db, release: release(), integrations: getPlatformIntegrations() });
  }),
);

// Browsers post CSP violations here. Stored nowhere; a short line in the log is enough to spot a blocked script.
app.post(
  '/api/csp-report',
  express.json({ type: ['application/csp-report', 'application/json', 'application/reports+json'], limit: '8kb' }),
  rateLimit(30, 60_000, network),
  (req: Request, res: Response) => {
    const r = (req.body?.['csp-report'] ?? req.body ?? {}) as Record<string, unknown>;
    console.warn('CSP violation:', oneLine(r['violated-directive'] ?? r.effectiveDirective ?? '?', 60), oneLine(r['blocked-uri'] ?? r.blockedURL ?? '?', 120).replace(/\?.*$/, ''));
    res.status(204).end();
  },
);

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
      /** The limits this server enforces, shown in every plan comparison. */
      planLimits,
    });
  })
);

// Public: opened from the weekly email. The token in the link identifies the person, so no sign-in is needed.
app.get('/api/notifications/unsubscribe', unsubscribePage);
// Public: a workout the owner chose to share. Unguessable token, expires, can be revoked; rate limited.
app.get('/api/share/workout/:token', rateLimit(60, 60_000, network), viewShared);
app.post('/api/notifications/unsubscribe', express.urlencoded({ extended: false, limit: '2kb' }), rateLimit(20, 60 * 60_000, network), route(unsubscribeDo));
for (const [path, router] of API_ROUTES) app.use(path, router);
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Unknown API route.')));
app.use(errorHandler);

// ---------- VITE DEV MIDDLEWARE / PROD STATIC ----------
async function startServer() {
  await connectDatabase();
  await initAuthSecret();
  await seedDatabase();
  const resumed = await resumePendingDeletions();
  if (resumed) console.log(`Finished ${resumed} interrupted account deletion(s).`);
  startScheduler();
  await warnAtStart().catch((err) => logError(err));

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    // Built files carry a hash in their name, so browsers may keep them for good. Everything else is checked on each visit.
    app.use('/assets', express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y', index: false }));
    // A page from before a deploy can ask for a file that no longer exists. It must get a 404, not the HTML page, so it can reload itself.
    app.use('/assets', (_req: Request, res: Response) => { res.set('Cache-Control', 'no-store').status(404).type('text').send('Not found'); });
    // The public pages with their content already in them, for people without an account on this device. Somebody who is signed in, or arrives with
    // something in the address (a payment, a shared video), gets the app itself.
    app.get(['/', '/privacy', '/terms'], (req: Request, res: Response, next) => {
      const name = req.path === '/' ? 'welcome' : req.path.slice(1), file = path.join(distDir, 'prerendered', `${name}.html`);
      res.vary('Cookie');
      if (name === 'welcome' && (extractToken(req, USER_COOKIE_NAME) || Object.keys(req.query).some((k) => !/^(utm_|ref$|gclid$|fbclid$)/.test(k)))) return next();
      res.sendFile(file, { headers: { 'Cache-Control': 'no-cache' } }, (err) => { if (err && !res.headersSent) next(); });
    });
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        console.error('The built website is missing: run "npm run build" before starting the server.');
        res.status(503).type('text').send('REPWISE is being updated. Please try again in a few minutes.');
      }
    });
    app.use(errorHandler); // broken addresses outside /api
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`REPWISE server listening on http://0.0.0.0:${config.port} (${isProduction ? 'production' : 'development'})`);
  });

  // Render sends SIGTERM on every deploy: stop taking new requests, let running ones finish, then close the database.
  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`${signal} received, shutting down.`);
    const force = setTimeout(() => process.exit(0), 10_000);
    force.unref();
    server.close(async () => {
      await flushMonitoring();
      await mongoose.disconnect().catch(() => undefined);
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => {
  logError(reason);
  reportError(reason, { route: 'unhandledRejection' });
});
process.on('uncaughtException', (err) => {
  logError(err);
  reportError(err, { route: 'uncaughtException' });
  flushMonitoring().finally(() => process.exit(1));
});

startServer().catch((err) => {
  // Driver messages can echo the connection string, so credentials are masked before logging.
  console.error('Startup failed:', String(err?.message ?? err).replace(/\/\/[^@/\s]+@/g, '//***@'));
  process.exit(1);
});

/** Admin portal and AI Content Studio. */
import { Router, type Request } from 'express';
import {
  ADMIN_COOKIE_NAME,
  claimFirstAdminPasscode,
  clearSessionCookie,
  isAdminClaimedOrEnvConfigured,
  readAdminSession,
  requireAdmin,
  requireFullAdmin,
  setSessionCookie,
  signToken,
  verifyAdminPasscode,
  type AuthedRequest,
} from '../auth.ts';
import { config } from '../config.ts';
import { generateStudioScriptAndScenes, isGeminiConfigured, regenerateStudioScene } from '../gemini.ts';
import { HttpError, numberInRange, oneOf, rateLimit, route, text } from '../http.ts';
import {
  ContentProjectModel,
  ContentVideoModel,
  ExerciseModel,
  FavoriteModel,
  MUSCLE_GROUPS,
  PaymentModel,
  UserModel,
  WorkoutSessionModel,
  newId,
  toPlain,
} from '../models/index.ts';
import {
  DEFAULT_TAGLINE,
  getPricingConfig,
  getSetting,
  listContentProjects,
  listContentVideos,
  listExercises,
  listPayments,
  listTemplatePlans,
  serializeProject,
  serializeUser,
  serializeVideo,
  setSetting,
} from '../repository.ts';
import { getPlatformIntegrations } from '../services/integrations.ts';
import type { Exercise, PlatformSettings } from '../../types/repwise.ts';

export const adminRouter = Router();
export const studioRouter = Router();

const DAY = 86_400_000;
const passcodeLimit = rateLimit(10, 15 * 60_000);

function startAdminSession(req: Request, res: any, role: 'admin' | 'content_manager') {
  const token = signToken({ sub: 'repwise-admin', role, kind: 'admin' }, 60 * 60 * 12);
  setSessionCookie(req, res, ADMIN_COOKIE_NAME, token, 60 * 60 * 12);
  return token;
}

adminRouter.get(
  '/status',
  route(async (req, res) => {
    const role = readAdminSession(req);
    res.json({
      ...(await isAdminClaimedOrEnvConfigured()),
      authenticated: Boolean(role),
      adminRole: role ?? 'admin',
    });
  })
);

adminRouter.post(
  '/claim',
  passcodeLimit,
  route(async (req, res) => {
    const passcode = String(req.body?.passcode ?? '');
    if (passcode.length < 8) throw new HttpError(400, 'Choose an admin passcode of at least 8 characters.');
    // On a public deployment the first visitor must not be able to take over the site.
    if (!config.allowAdminClaim) {
      throw new HttpError(403, 'Set the ADMIN_PASSCODE environment secret to enable admin access.');
    }
    if (!(await claimFirstAdminPasscode(passcode))) {
      throw new HttpError(409, 'Admin passcode is already claimed or configured via environment secret.');
    }
    res.json({ ok: true, token: startAdminSession(req, res, 'admin'), role: 'admin' });
  })
);

adminRouter.post(
  '/login',
  passcodeLimit,
  route(async (req, res) => {
    const role = req.body?.role === 'content_manager' ? 'content_manager' : 'admin';
    if (!(await verifyAdminPasscode(String(req.body?.passcode ?? '')))) {
      throw new HttpError(401, 'Invalid administrator passcode.');
    }
    res.json({ ok: true, token: startAdminSession(req, res, role), role });
  })
);

adminRouter.post('/logout', (req, res) => {
  clearSessionCookie(req, res, ADMIN_COOKIE_NAME);
  res.json({ ok: true });
});

adminRouter.use(requireAdmin);

async function platformSettings(): Promise<PlatformSettings> {
  return {
    pricing: await getPricingConfig(),
    integrations: getPlatformIntegrations(),
    brandTagline: (await getSetting<string>('brand_tagline')) || DEFAULT_TAGLINE,
    maintenanceMode: (await getSetting<boolean>('maintenance_mode')) === true,
  };
}

/** Cumulative registered athletes at the end of each of the last five weeks. */
async function athleteGrowth() {
  const weeks = [4, 3, 2, 1, 0];
  return Promise.all(
    weeks.map(async (ago) => {
      const end = new Date(Date.now() - ago * 7 * DAY);
      return {
        label: end.toISOString().slice(5, 10),
        value: await UserModel.countDocuments({ isSample: false, createdAt: { $lte: end } }),
      };
    })
  );
}

adminRouter.get(
  '/overview',
  route(async (req: AuthedRequest, res) => {
    const real = { isSample: false };
    const sampleIds = (await UserModel.find({ isSample: true }).select('_id').lean()).map((u) => u._id);
    const realSessions = { userId: { $nin: sampleIds } };
    const activePro = { ...real, planTier: 'pro' as const, subscriptionStatus: 'active' as const };

    const [totalUsers, activeUsers, proUsers, totalWorkouts, popular, users, videos, settings] = await Promise.all([
      UserModel.countDocuments(real),
      UserModel.countDocuments({ ...real, lastSeenAt: { $gte: new Date(Date.now() - 30 * DAY) } }),
      UserModel.find(activePro).select('billingInterval appliedPaymentIds').lean(),
      WorkoutSessionModel.countDocuments(realSessions),
      WorkoutSessionModel.aggregate([
        { $match: realSessions },
        { $unwind: '$exercises' },
        { $group: { _id: '$exercises.exerciseName', sessions: { $sum: 1 } } },
        { $sort: { sessions: -1, _id: 1 } },
        { $limit: 6 },
      ]),
      UserModel.find(real).sort({ createdAt: -1 }).limit(200).lean(),
      listContentVideos(),
      platformSettings(),
    ]);

    // Recurring revenue counts only members who have actually paid, at monthly-equivalent USD list price.
    const paid = new Set(
      (await PaymentModel.find({ status: 'succeeded' }).select('_id').lean()).map((p) => String(p._id))
    );
    const mrrUsd = proUsers
      .filter((u) => u.appliedPaymentIds?.some((id) => paid.has(id)))
      .reduce(
        (sum, u) =>
          sum + (u.billingInterval === 'yearly' ? settings.pricing.usdYearly / 12 : settings.pricing.usdMonthly),
        0
      );

    const totalViews = videos.reduce((sum, v) => sum + v.views, 0);
    const conversions = videos.reduce((sum, v) => sum + v.appConversions, 0);
    const fullAdmin = req.adminRole === 'admin';

    res.json({
      adminRole: req.adminRole,
      stats: {
        totalUsers,
        activeUsers,
        proSubscribers: proUsers.length,
        mrrUsd: Math.round(mrrUsd),
        totalWorkouts,
        totalContentViews: totalViews,
        conversionRatePct: totalViews > 0 ? Number(((conversions / totalViews) * 100).toFixed(2)) : 0,
      },
      growthTrend: await athleteGrowth(),
      popularExercises: popular.map((p) => ({ name: p._id, sessions: p.sessions })),
      // Content managers do not receive athlete or payment records.
      users: fullAdmin ? users.map(serializeUser) : [],
      payments: fullAdmin ? await listPayments() : [],
      exercises: await listExercises(),
      programs: await listTemplatePlans(),
      videos,
      projects: await listContentProjects(),
      settings,
    });
  })
);

adminRouter.patch(
  '/users/:id',
  requireFullAdmin,
  route(async (req, res) => {
    const { planTier, role, emailVerified } = req.body ?? {};
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    if (planTier !== undefined) {
      set.planTier = oneOf(planTier, ['free', 'pro'] as const, 'plan');
      set.subscriptionStatus = planTier === 'pro' ? 'active' : 'free';
      unset.proUntil = 1;
    }
    if (role !== undefined) set.role = oneOf(role, ['consumer', 'admin', 'content_manager'] as const, 'role');
    if (emailVerified !== undefined) set.emailVerified = Boolean(emailVerified);

    const updated = await UserModel.findByIdAndUpdate(
      String(req.params.id),
      { $set: set, ...(unset.proUntil ? { $unset: unset } : {}) },
      { returnDocument: 'after' }
    );
    if (!updated) throw new HttpError(404, 'User not found.');
    res.json({ user: serializeUser(updated) });
  })
);

const HIGHLIGHT_BY_MUSCLE: Record<string, Exercise['highlightZones']> = {
  Chest: ['chest'],
  Back: ['back'],
  Shoulders: ['shoulders'],
  Biceps: ['arms'],
  Triceps: ['arms'],
  Forearms: ['arms'],
  'Abs & Core': ['core'],
  Quadriceps: ['quads'],
  Hamstrings: ['hamstrings'],
  Glutes: ['glutes'],
  Calves: ['calves'],
  'Full Body': ['quads', 'back', 'core'],
};

adminRouter.post(
  '/exercises',
  route(async (req, res) => {
    const body = req.body ?? {};
    const name = text(body.name, 100);
    const equipment = text(body.equipment, 100);
    if (!name || !body.muscleGroup || !equipment) {
      throw new HttpError(400, 'Exercise name, muscle group, and equipment are required.');
    }
    const muscleGroup = oneOf(body.muscleGroup, MUSCLE_GROUPS, 'muscle group');
    if (await ExerciseModel.exists({ name }).collation({ locale: 'en', strength: 2 })) {
      throw new HttpError(409, 'An exercise with this name already exists.');
    }

    // Borrow the animation rig of a similar movement until one is authored.
    const rig =
      (await ExerciseModel.findOne({ muscleGroup }).sort({ sortOrder: 1 }).lean()) ??
      (await ExerciseModel.findOne().sort({ sortOrder: 1 }).lean());
    const list = (value: unknown, fallback: string[]) =>
      Array.isArray(value) && value.length ? value.map((v) => text(v, 300)) : fallback;

    const created = await ExerciseModel.create({
      ...body,
      _id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'exercise'}-${newId('x').slice(-6)}`,
      name,
      muscleGroup,
      equipment,
      startingPosition: text(body.startingPosition, 500) || 'Assume an athletic, balanced starting stance.',
      movementSequence: list(body.movementSequence, [
        'Initiate movement under control.',
        'Reach target depth or peak contraction.',
        'Return smoothly to start.',
      ]),
      correctTechnique: list(body.correctTechnique, ['Maintain neutral spine and controlled tempo.']),
      breathingInstructions:
        text(body.breathingInstructions, 500) || 'Inhale during eccentric, exhale on concentric effort.',
      commonMistakes: list(body.commonMistakes, ['Rushing tempo or using momentum.']),
      safetyTips: list(body.safetyTips, ['Stop if joint discomfort occurs.']),
      poses: Array.isArray(body.poses) && body.poses.length ? body.poses : (rig?.poses ?? []),
      highlightZones: body.highlightZones ?? HIGHLIGHT_BY_MUSCLE[muscleGroup],
      sortOrder: -Date.now() / 1e6,
    });
    const { sortOrder, ...exercise } = toPlain<Record<string, unknown>>(created);
    res.status(201).json({ exercise });
  })
);

adminRouter.delete(
  '/exercises/:id',
  route(async (req, res) => {
    const id = String(req.params.id);
    const result = await ExerciseModel.deleteOne({ _id: id });
    if (result.deletedCount === 0) throw new HttpError(404, 'Exercise not found.');
    await ExerciseModel.updateMany({ relatedIds: id }, { $pull: { relatedIds: id } });
    res.json({ ok: true });
  })
);

/** Creates or updates a studio project from editor input. */
async function saveProject(body: any) {
  const id = /^proj-[\w-]{1,60}$/.test(body?.id) ? body.id : newId('proj');
  const project = (await ContentProjectModel.findById(id)) ?? new ContentProjectModel({ _id: id });
  const editable = [
    'title',
    'topic',
    'targetAudience',
    'targetMuscleGroup',
    'durationSec',
    'category',
    'language',
    'objective',
    'cta',
    'voiceStyle',
    'soundEffects',
    'status',
    'script',
    'scenes',
  ];
  for (const key of editable) if (body?.[key] !== undefined) project.set(key, body[key]);
  if (!project.title?.trim()) project.title = 'Untitled Studio Short';
  await project.save();
  // Archiving a project takes its video out of the Explore feed.
  if (project.status === 'Archived') await removeVideo(id);
  return project;
}

async function removeVideo(projectId: string) {
  const video = await ContentVideoModel.findOneAndDelete({ projectId });
  if (video) await FavoriteModel.deleteMany({ videoId: video._id });
}

const projectResponse = async (project: any) =>
  serializeProject(project, await ContentVideoModel.findOne({ projectId: project._id }).lean());

adminRouter.post(
  '/projects',
  route(async (req, res) => {
    const project = await saveProject(req.body);
    res.status(201).json({ project: await projectResponse(project) });
  })
);

adminRouter.post(
  '/projects/:id/publish',
  route(async (req, res) => {
    const project = await ContentProjectModel.findById(String(req.params.id));
    if (!project) throw new HttpError(404, 'Project not found.');
    if (project.scenes.length === 0) throw new HttpError(400, 'Add at least one scene before publishing.');
    project.status = 'Published';
    await project.save();

    const scenes = project.scenes.map((s: any) => s.toObject());
    const projectId = String(project._id);
    // Republishing updates the content but keeps the engagement counters.
    const video = await ContentVideoModel.findOneAndUpdate(
      { projectId },
      {
        $set: {
          title: project.title,
          category: project.category,
          description: project.objective || project.script?.explanation || project.topic,
          targetMuscles: [project.targetMuscleGroup],
          relatedExerciseIds: [...new Set(scenes.map((s) => s.exerciseId).filter(Boolean))],
          durationSec: scenes.reduce((sum, s) => sum + s.durationSec, 0) || project.durationSec,
          scenes,
          publishedAt: new Date(),
        },
        $setOnInsert: { _id: `vid-${projectId}`, creator: 'REPWISE Studio', ctaLabel: 'Open Related Exercise' },
      },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
    res.json({ project: await projectResponse(project), video: serializeVideo(video) });
  })
);

adminRouter.delete(
  '/projects/:id',
  route(async (req, res) => {
    const id = String(req.params.id);
    const result = await ContentProjectModel.deleteOne({ _id: id });
    if (result.deletedCount === 0) throw new HttpError(404, 'Project not found.');
    await removeVideo(id);
    res.json({ ok: true });
  })
);

adminRouter.put(
  '/settings',
  requireFullAdmin,
  route(async (req, res) => {
    const { pricing, brandTagline, maintenanceMode } = req.body ?? {};
    if (pricing) {
      const current = await getPricingConfig();
      const price = (key: 'usdMonthly' | 'usdYearly' | 'ngnMonthly' | 'ngnYearly') =>
        numberInRange(pricing[key] ?? current[key], 1, 100_000_000, 'Prices');
      await setSetting('pricing_config', {
        usdMonthly: price('usdMonthly'),
        usdYearly: price('usdYearly'),
        ngnMonthly: price('ngnMonthly'),
        ngnYearly: price('ngnYearly'),
        trialDays: numberInRange(pricing.trialDays ?? current.trialDays, 0, 90, 'Trial days'),
      });
    }
    if (typeof brandTagline === 'string') await setSetting('brand_tagline', text(brandTagline, 200) || DEFAULT_TAGLINE);
    if (typeof maintenanceMode === 'boolean') await setSetting('maintenance_mode', maintenanceMode);
    res.json({ settings: await platformSettings() });
  })
);

// ---------- AI CONTENT STUDIO ----------
studioRouter.use(requireAdmin, (_req, _res, next) => {
  next(
    isGeminiConfigured()
      ? undefined
      : new HttpError(
          503,
          'Gemini AI is not connected. Add GEMINI_API_KEY to the server environment, or author scenes manually in the editor.',
          { configured: false }
        )
  );
});

const studioFailure = (err: unknown) => {
  console.error(err);
  return new HttpError(502, 'The AI studio request failed. Please try again.');
};

studioRouter.post(
  '/script',
  route(async (req, res) => {
    const topic = text(req.body?.topic, 500);
    if (!topic) throw new HttpError(400, 'Enter an exercise or topic first.');
    try {
      const result = await generateStudioScriptAndScenes({
        topic,
        targetAudience: text(req.body?.targetAudience, 40) || 'Beginner',
        targetMuscleGroup: req.body?.targetMuscleGroup || 'Quadriceps',
        durationSec: Number(req.body?.durationSec) || 30,
        category: req.body?.category || 'Exercise tutorials',
        language: text(req.body?.language, 40) || 'English',
        objective: text(req.body?.objective, 1000),
        cta: text(req.body?.cta, 300) || 'Practice this movement in REPWISE.',
        catalog: await listExercises(),
      });
      res.json({ configured: true, ...result });
    } catch (err) {
      throw studioFailure(err);
    }
  })
);

studioRouter.post(
  '/regenerate-scene',
  route(async (req, res) => {
    if (!req.body?.scene) throw new HttpError(400, 'Choose a scene to regenerate.');
    try {
      res.json({
        scene: await regenerateStudioScene({
          projectTitle: text(req.body?.projectTitle, 160) || 'REPWISE Short',
          scene: req.body.scene,
          instruction: text(req.body?.instruction, 500),
        }),
      });
    } catch (err) {
      throw studioFailure(err);
    }
  })
);

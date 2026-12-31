import { exercisesChanged } from '../repository.ts';
import type { Request, Response } from 'express';
import type { Exercise, PlatformSettings } from '../../types/repwise.ts';
import {
  ADMIN_COOKIE_NAME,
  claimFirstAdminPasscode,
  clearSessionCookie,
  isAdminClaimedOrEnvConfigured,
  readAdminSession,
  setSessionCookie,
  signToken,
  verifyAdminPasscode,
} from '../auth.ts';
import type { AuthedRequest } from '../auth.ts';
import { config } from '../config.ts';
import {
  ContentProjectModel,
  ContentVideoModel,
  ExerciseModel,
  FavoriteModel,
  PaymentModel,
  UserModel,
  WorkoutSessionModel,
  newId,
  toPlain,
} from '../models/index.ts';
import { MUSCLE_GROUPS } from '../models/shared.ts';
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
import { adjustXp, listAudit, listLedger, reverseXp, suspicious, userProgression } from '../services/adminXp.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';

const DAY = 86_400_000;

function startAdminSession(req: Request, res: any, role: 'admin' | 'content_manager') {
  const token = signToken({ sub: 'repwise-admin', role, kind: 'admin' }, 60 * 60 * 12);
  setSessionCookie(req, res, ADMIN_COOKIE_NAME, token, 60 * 60 * 12);
  return token;
}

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
    }),
  );
}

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

export const getAdminStatus = route(async (req, res) => {
  const role = readAdminSession(req);
  res.json({
    ...(await isAdminClaimedOrEnvConfigured()),
    authenticated: Boolean(role),
    adminRole: role ?? 'admin',
  });
});

export const claimAdmin = route(async (req, res) => {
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
});

export const adminLogin = route(async (req, res) => {
  const role = req.body?.role === 'content_manager' ? 'content_manager' : 'admin';
  if (!(await verifyAdminPasscode(String(req.body?.passcode ?? '')))) {
    throw new HttpError(401, 'Invalid administrator passcode.');
  }
  res.json({ ok: true, token: startAdminSession(req, res, role), role });
});

export const adminLogout = (req: Request, res: Response) => {
  clearSessionCookie(req, res, ADMIN_COOKIE_NAME);
  res.json({ ok: true });
};

export const getOverview = route(async (req: AuthedRequest, res) => {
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
    (await PaymentModel.find({ status: 'succeeded' }).select('_id').lean()).map((p) => String(p._id)),
  );
  const mrrUsd = proUsers
    .filter((u) => u.appliedPaymentIds?.some((id) => paid.has(id)))
    .reduce(
      (sum, u) =>
        sum + (u.billingInterval === 'yearly' ? settings.pricing.usdYearly / 12 : settings.pricing.usdMonthly),
      0,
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
});

export const updateUser = route(async (req, res) => {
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
    { returnDocument: 'after' },
  );
  if (!updated) throw new HttpError(404, 'User not found.');
  res.json({ user: serializeUser(updated) });
});

export const createExercise = route(async (req, res) => {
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
    _id: `${
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'exercise'
    }-${newId('x').slice(-6)}`,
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
  exercisesChanged();
  const { sortOrder, ...exercise } = toPlain<Record<string, unknown>>(created);
  res.status(201).json({ exercise });
});

export const deleteExercise = route(async (req, res) => {
  const id = String(req.params.id);
  const result = await ExerciseModel.deleteOne({ _id: id });
  if (result.deletedCount === 0) throw new HttpError(404, 'Exercise not found.');
  await ExerciseModel.updateMany({ relatedIds: id }, { $pull: { relatedIds: id } });
  exercisesChanged();
  res.json({ ok: true });
});

export const upsertProject = route(async (req, res) => {
  const project = await saveProject(req.body);
  res.status(201).json({ project: await projectResponse(project) });
});

export const publishProject = route(async (req, res) => {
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
    { upsert: true, returnDocument: 'after', runValidators: true },
  );
  res.json({ project: await projectResponse(project), video: serializeVideo(video) });
});

export const deleteProject = route(async (req, res) => {
  const id = String(req.params.id);
  const result = await ContentProjectModel.deleteOne({ _id: id });
  if (result.deletedCount === 0) throw new HttpError(404, 'Project not found.');
  await removeVideo(id);
  res.json({ ok: true });
});

export const updateSettings = route(async (req, res) => {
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
  if (typeof brandTagline === 'string')
    await setSetting('brand_tagline', text(brandTagline, 200) || DEFAULT_TAGLINE);
  if (typeof maintenanceMode === 'boolean') await setSetting('maintenance_mode', maintenanceMode);
  res.json({ settings: await platformSettings() });
});

// ---------- XP ledger (full administrators only; every change is an appended, audited row) ----------

const actorOf = (req: AuthedRequest) => ({ role: (req.adminRole ?? 'content_manager') as 'admin' | 'content_manager', ip: req.ip });

export const adminXpLedger = route(async (req: AuthedRequest, res) => {
  res.json(await listLedger(req.query as Record<string, string>));
});
export const adminXpUser = route(async (req: AuthedRequest, res) => {
  res.json(await userProgression(String(req.params.id)));
});
export const adminXpSuspicious = route(async (_req: AuthedRequest, res) => {
  res.json(await suspicious());
});
export const adminXpAudit = route(async (req: AuthedRequest, res) => {
  res.json(await listAudit(req.query as Record<string, string>));
});
export const adminXpAdjust = route(async (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const r = await adjustXp({ userId: String(b.userId ?? ''), amount: b.amount, reason: b.reason, operator: b.operator, requestId: b.requestId, confirm: b.confirm }, actorOf(req));
  res.status(r.duplicate ? 200 : 201).json(r);
});
export const adminXpReverse = route(async (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  res.status(201).json(await reverseXp(String(req.params.id), { reason: b.reason, operator: b.operator, confirm: b.confirm }, actorOf(req)));
});

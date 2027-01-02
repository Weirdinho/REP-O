import { exercisesChanged } from '../repository.ts';
import type { Request, Response } from 'express';
import type { Exercise, PlatformSettings } from '../../types/repwise.ts';
import type { AuthedRequest } from '../auth.ts';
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
import { adminStatus, audit, changeRole, claimPasscode, confirmSecondStep, listActions, resetSecondStep, signInAdmin, signOutAdmin } from '../services/adminAccess.ts';
import { addressSeen, securityItems } from '../services/securityCheck.ts';
import { clientIp } from '../utils/network.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';

const DAY = 86_400_000;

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

export const getAdminStatus = route(async (req: AuthedRequest, res) => {
  res.json(await adminStatus(req));
});

/** Development, or a server that explicitly allows it: chooses the passcode, then goes on like a sign-in. */
export const claimAdmin = route(async (req: AuthedRequest, res) => {
  const passcode = String(req.body?.passcode ?? '').slice(0, 200);
  await claimPasscode(passcode);
  res.json({ ok: true, ...(await signInAdmin(req, res, { passcode })) });
});

export const adminLogin = route(async (req: AuthedRequest, res) => {
  res.json({ ok: true, ...(await signInAdmin(req, res, req.body ?? {})) });
});
export const adminSecondStep = route(async (req: AuthedRequest, res) => {
  res.json({ ok: true, ...(await confirmSecondStep(req, res, req.body ?? {})) });
});

export const adminLogout = route(async (req: Request, res: Response) => {
  await signOutAdmin(req, res);
  res.json({ ok: true });
});

export const adminActions = route(async (req: AuthedRequest, res) => {
  res.json(await listActions(req.query as Record<string, string>));
});
export const adminSecurity = route(async (req: AuthedRequest, res) => {
  res.json({ items: await securityItems(), address: addressSeen(req) });
});
export const adminResetSecondStep = route(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  await resetSecondStep(req, id);
  await audit(req, { action: 'second_step_reset', target: { kind: 'user', id } });
  res.json({ ok: true });
});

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

export const updateUser = route(async (req: AuthedRequest, res) => {
  const { planTier, role, emailVerified } = req.body ?? {}, id = String(req.params.id);
  const before: any = await UserModel.findById(id).select('planTier subscriptionStatus proUntil role emailVerified').lean();
  if (!before) throw new HttpError(404, 'User not found.');
  const set: Record<string, unknown> = {};
  if (planTier !== undefined) {
    set.planTier = oneOf(planTier, ['free', 'pro'] as const, 'plan');
    set.subscriptionStatus = planTier === 'pro' ? 'active' : 'free';
  }
  if (emailVerified !== undefined) set.emailVerified = emailVerified === true;
  const nextRole = role === undefined ? undefined : oneOf(role, ['consumer', 'admin', 'content_manager'] as const, 'role');
  if (nextRole !== undefined && nextRole !== before.role) await changeRole(req, id, nextRole);
  const updated = await UserModel.findByIdAndUpdate(id, { $set: set, ...(planTier !== undefined ? { $unset: { proUntil: 1 } } : {}) }, { returnDocument: 'after' });
  if (!updated) throw new HttpError(404, 'User not found.');
  const now: any = updated.toObject(), changed = (['planTier', 'role', 'emailVerified'] as const).filter((k) => before[k] !== now[k]);
  if (changed.length || planTier !== undefined) {
    await audit(req, { action: 'user_change', target: { kind: 'user', id }, detail: { before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, now[k]])), ...(planTier !== undefined && before.proUntil ? { proUntilWas: new Date(before.proUntil).toISOString() } : {}) } });
  }
  res.json({ user: serializeUser(updated) });
});

export const createExercise = route(async (req: AuthedRequest, res) => {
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

  // Only these may come from the request; everything else is worked out here.
  const given = Object.fromEntries((['secondaryMuscles', 'difficulty', 'exerciseType', 'location', 'recommendedSets', 'recommendedReps', 'recommendedRestSec', 'category', 'aliases'] as const).filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
  const created = await ExerciseModel.create({
    ...given,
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
  await audit(req, { action: 'exercise_add', target: { kind: 'exercise', id: String(created._id) }, detail: { name } });
  const { sortOrder, ...exercise } = toPlain<Record<string, unknown>>(created);
  res.status(201).json({ exercise });
});

export const deleteExercise = route(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const removed = await ExerciseModel.findOneAndDelete({ _id: id });
  if (!removed) throw new HttpError(404, 'Exercise not found.');
  await audit(req, { action: 'exercise_delete', target: { kind: 'exercise', id }, detail: { name: removed.name } });
  await ExerciseModel.updateMany({ relatedIds: id }, { $pull: { relatedIds: id } });
  exercisesChanged();
  res.json({ ok: true });
});

export const upsertProject = route(async (req: AuthedRequest, res) => {
  const project = await saveProject(req.body);
  await audit(req, { action: 'project_save', target: { kind: 'project', id: String(project._id) }, detail: { title: project.title, status: project.status } });
  res.status(201).json({ project: await projectResponse(project) });
});

export const publishProject = route(async (req: AuthedRequest, res) => {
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
  await audit(req, { action: 'project_publish', target: { kind: 'project', id: projectId }, detail: { title: project.title } });
  res.json({ project: await projectResponse(project), video: serializeVideo(video) });
});

export const deleteProject = route(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const removed = await ContentProjectModel.findOneAndDelete({ _id: id });
  if (!removed) throw new HttpError(404, 'Project not found.');
  await removeVideo(id);
  await audit(req, { action: 'project_delete', target: { kind: 'project', id }, detail: { title: removed.title } });
  res.json({ ok: true });
});

export const updateSettings = route(async (req: AuthedRequest, res) => {
  const { pricing, brandTagline, maintenanceMode } = req.body ?? {};
  const facts = async () => { const s = await platformSettings(); return { ...s.pricing, brandTagline: s.brandTagline, maintenanceMode: s.maintenanceMode } as Record<string, unknown>; };
  const before = await facts();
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
  const after = await facts(), changed = Object.keys(after).filter((k) => before[k] !== after[k]);
  if (changed.length) await audit(req, { action: 'settings_change', detail: { before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, after[k]])) } });
  res.json({ settings: await platformSettings() });
});

// ---------- XP ledger (full administrators only; every change is an appended, audited row) ----------

/** The name on the record is that of the account, not one that was typed in. */
const actorOf = (req: AuthedRequest) => ({ role: (req.adminRole ?? 'content_manager') as 'admin' | 'content_manager', operator: req.admin!.name, adminId: req.admin!.id, ip: clientIp(req) });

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
  const r = await adjustXp({ userId: String(b.userId ?? ''), amount: b.amount, reason: b.reason, requestId: b.requestId, confirm: b.confirm }, actorOf(req));
  res.status(r.duplicate ? 200 : 201).json(r);
});
export const adminXpReverse = route(async (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  res.status(201).json(await reverseXp(String(req.params.id), { reason: b.reason, confirm: b.confirm }, actorOf(req)));
});

import { weightTextIn } from '../../utils/units.ts';
import type { MuscleGroup } from '../../types/repwise.ts';
import { RECOVERY_MUSCLES } from '../../utils/recoveryEngine.ts';
import type { AuthedRequest } from '../auth.ts';
import { RecoveryLogModel, TrainingRecommendationModel } from '../models/index.ts';
import {
  PRO_LOCKED_RECOMMENDATIONS,
  computeProgression,
  computeReadiness,
  explainRecommendations,
  explanationContext,
  loadTrainingContext,
  localToday,
  persistRecommendations,
  proExtras,
  shapeReadiness,
  shapeRecommendation,
  toCheckIn,
  toRow,
} from '../services/adaptiveTraining.ts';
import { HttpError, numberInRange, route, text } from '../utils/http.ts';
import { recoveryOverview } from '../services/recovery.ts';
import { computeTrainingInsights, shapeInsights } from '../services/trainingInsights.ts';
import { computeWeeklyReview, resolveWeekStart } from '../services/weeklyReview.ts';
import { sampleExpiry } from './helpers.ts';

const isGiven = (v: unknown) => v !== undefined && v !== null && v !== '';
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const truthy = (v: unknown) => v === 'true' || v === '1';

// ---------- training recommendations ----------
export const getRecommendations = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const isPro = user.planTier === 'pro';
  const today = await localToday(user.id);
  const ctx = await loadTrainingContext(user.id);
  const plan = computeProgression(user, ctx, today);
  const rows = await persistRecommendations(user, plan.recommendations);
  const byId = new Map(ctx.exercises.map((e) => [e.id, e]));
  const recommendations = plan.recommendations.map((r) => shapeRecommendation(r, rows.get(r.exerciseId), isPro, byId.get(r.exerciseId)));

  const body: Record<string, unknown> = {
    plan: isPro ? 'pro' : 'free',
    date: today,
    activePlan: ctx.activePlan ? { id: ctx.activePlan.id, title: ctx.activePlan.title } : null,
    recommendations,
    method:
      'Double progression: build reps inside the rep range at one weight, then add one weight step once every working set reaches the top of the range without maxing out effort. Weight is never raised just because time passed.',
  };
  if (!isPro) {
    body.proLocked = [...PRO_LOCKED_RECOMMENDATIONS];
    return res.json(body);
  }
  const extras = proExtras(plan, ctx, user);
  const items = recommendations.map((r) => ({ ...r, substitutions: extras.stalledLifts.find((s) => s.exerciseId === r.exerciseId)?.substitutions }));
  const wantsExplanation = truthy(req.query.explain);
  const explained = wantsExplanation
    ? await explainRecommendations(user.id, today, weightTextIn(explanationContext(items, extras.weeklyHardSets), user.profile.units?.weight ?? 'kg'))
    : { explanation: null, explanationSource: 'deterministic' as const };
  res.json({ ...body, recommendations: items, ...extras, ...explained, proLocked: [] });
});

/** Volume per muscle, strength direction and schedule fit. Free members get the shaped version, decided here and not in the app. */
export const getTrainingInsights = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const isPro = user.planTier === 'pro';
  res.setHeader('Cache-Control', 'private, no-store');
  res.json(shapeInsights(await computeTrainingInsights(user, isPro), isPro));
});

const RATINGS = ['too_easy', 'about_right', 'too_hard'] as const;

export const respondToRecommendation = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const action = req.body?.action;
  if (action !== 'accept' && action !== 'modify' && action !== 'dismiss') throw new HttpError(400, 'Action must be accept, modify or dismiss.');
  const update: Record<string, unknown> = { respondedAt: new Date() };
  if (action === 'modify') {
    if (!isGiven(req.body?.nextWeightKg)) throw new HttpError(400, 'Enter the weight you want to use instead.');
    update.userNextWeightKg = numberInRange(req.body.nextWeightKg, 0, 1000, 'Weight (kg)');
  }
  update.status = action === 'accept' ? 'accepted' : action === 'modify' ? 'modified' : 'dismissed';
  const fb = req.body?.feedback;
  if (isGiven(fb)) {
    if (typeof fb !== 'object' || Array.isArray(fb)) throw new HttpError(400, 'Feedback must be an object.');
    const feedback: Record<string, string> = {};
    if (isGiven(fb.rating)) {
      if (!RATINGS.includes(fb.rating)) throw new HttpError(400, 'Rating must be too_easy, about_right or too_hard.');
      feedback.rating = fb.rating;
    }
    if (isGiven(fb.note)) {
      if (typeof fb.note !== 'string' || fb.note.trim().length > 200) throw new HttpError(400, 'Note must be 200 characters or fewer.');
      feedback.note = text(fb.note, 200);
    }
    if (Object.keys(feedback).length) update.feedback = feedback;
  }
  const id = text(req.params.id, 80);
  const existing = await TrainingRecommendationModel.findOne({ _id: id, userId: user.id }).lean();
  if (!existing) throw new HttpError(404, 'Recommendation not found.');
  if ((existing as any).status === 'superseded') throw new HttpError(409, 'A newer workout replaced this recommendation. Refresh to see the current one.');
  const $unset = action === 'modify' ? {} : { userNextWeightKg: '' };
  const saved = await TrainingRecommendationModel.findOneAndUpdate(
    { _id: id, userId: user.id, status: { $ne: 'superseded' } },
    { $set: update, ...(Object.keys($unset).length ? { $unset } : {}) },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!saved) throw new HttpError(409, 'A newer workout replaced this recommendation. Refresh to see the current one.');
  const row = toRow(saved);
  res.json({ recommendation: shapeRecommendation(row.snapshot, row, user.planTier === 'pro') });
});

export const getRecommendationHistory = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const isPro = user.planTier === 'pro';
  const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit)) || 20));
  const filter: Record<string, unknown> = { userId: user.id };
  const before = text(req.query.before, 80);
  if (before) {
    // Cursor "<ISO createdAt>_<id>" (as returned in nextBefore) or a plain ISO date.
    const [iso, id] = before.split('_');
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) throw new HttpError(400, 'Invalid "before" cursor.');
    filter.$or = id ? [{ createdAt: { $lt: at } }, { createdAt: at, _id: { $lt: id } }] : [{ createdAt: { $lt: at } }];
  }
  const docs = await TrainingRecommendationModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean();
  const page = docs.slice(0, limit);
  const items = page.map((d) => {
    const row = toRow(d);
    return shapeRecommendation(row.snapshot, row, isPro);
  });
  const last = page.at(-1) as any;
  res.json({
    items,
    nextBefore: docs.length > limit && last ? `${new Date(last.createdAt).toISOString()}_${last._id}` : null,
  });
});

// ---------- recovery ----------
export const saveCheckIn = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const today = await localToday(user.id);
  const date = text(body.date, 10) || today;
  if (!isDate(date)) throw new HttpError(400, 'Date must look like YYYY-MM-DD.');
  if (date > today) throw new HttpError(400, 'The check-in date cannot be in the future.');
  if (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`) > 30 * 86_400_000) throw new HttpError(400, 'Check-ins can only be added for the last 30 days.');

  const rawSoreness = body.soreness ?? {};
  if (typeof rawSoreness !== 'object' || Array.isArray(rawSoreness)) throw new HttpError(400, 'Soreness must be an object of muscle group to 0-3.');
  const soreness: Partial<Record<MuscleGroup, number>> = {};
  for (const [muscle, value] of Object.entries(rawSoreness)) {
    if (!(RECOVERY_MUSCLES as readonly string[]).includes(muscle)) throw new HttpError(400, `Unknown muscle group "${muscle.slice(0, 40)}".`);
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 3 || typeof value === 'boolean' || value === '') throw new HttpError(400, `Soreness for ${muscle} must be a whole number from 0 to 3.`);
    soreness[muscle as MuscleGroup] = n;
  }
  if (!isGiven(body.fatigue)) throw new HttpError(400, 'Fatigue (1-5) is required.');
  const fatigueRaw = Number(body.fatigue);
  if (!Number.isInteger(fatigueRaw) || fatigueRaw < 1 || fatigueRaw > 5) throw new HttpError(400, 'Fatigue must be a whole number from 1 to 5.');
  const sleepHours = isGiven(body.sleepHours) ? Math.round(numberInRange(body.sleepHours, 0, 24, 'Sleep (hours)') * 10) / 10 : undefined;

  const expiresAt = await sampleExpiry(user);
  const saved = await RecoveryLogModel.findOneAndUpdate(
    { userId: user.id, date },
    {
      $set: { soreness, fatigue: fatigueRaw, ...(expiresAt ? { expiresAt } : {}), ...(sleepHours !== undefined ? { sleepHours } : {}) },
      ...(sleepHours === undefined ? { $unset: { sleepHours: '' } } : {}),
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  const readiness = await computeReadiness(user, date);
  res.status(201).json({ checkIn: toCheckIn(saved), readiness: shapeReadiness(readiness, date, user.planTier === 'pro') });
});

export const getReadiness = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const today = await localToday(user.id);
  const date = text(req.query.date, 10) || today;
  if (!isDate(date)) throw new HttpError(400, 'Date must look like YYYY-MM-DD.');
  if (date > today) throw new HttpError(400, 'Readiness can only be shown for today or earlier.');
  let planned: string[] | undefined;
  if (isGiven(req.query.plannedMuscles)) {
    planned = text(req.query.plannedMuscles, 200).split(',').map((m) => m.trim()).filter(Boolean);
    const bad = planned.find((m) => !(RECOVERY_MUSCLES as readonly string[]).includes(m));
    if (bad) throw new HttpError(400, `Unknown muscle group "${bad.slice(0, 40)}".`);
  }
  const readiness = await computeReadiness(user, date, planned);
  const log = await RecoveryLogModel.findOne({ userId: user.id, date }).lean();
  // The person's own answers come back too, so a check-in can be edited on another device.
  res.json({ ...shapeReadiness(readiness, date, user.planTier === 'pro'), checkIn: log ? toCheckIn(log) : null });
});

/** Rest advice, build-up signs, muscle recovery estimates and history. Free gets the advice, the signs and the last 7 days. */
export const getRecoveryOverview = route(async (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json(await recoveryOverview(req.authUser!, req.authUser!.planTier === 'pro'));
});

export const getRecoveryHistory = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const today = await localToday(user.id);
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10);
  const logs = await RecoveryLogModel.find({ userId: user.id, date: { $gte: from, $lte: today } }).sort({ date: 1 }).lean();
  const days = logs.map((l) => {
    const c = toCheckIn(l);
    return { ...c, maxSoreness: Math.max(0, ...Object.values(c.soreness).map(Number)) };
  });
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
  res.json({
    from,
    to: today,
    days,
    averages: { fatigue: avg(days.map((d) => d.fatigue)), sleepHours: avg(days.flatMap((d) => (typeof d.sleepHours === 'number' ? [d.sleepHours] : []))) },
    note: 'Self-reported check-ins only. These are your own ratings, not a measurement of recovery.',
  });
});

/**
 * GET /training/weekly-review?week=current|last|YYYY-MM-DD[&explain=true]
 * The review itself is deterministic and free. Pro can ask for the same review reworded by the AI; the wording
 * may not contain a number that is not in the review (same guard as recommendations).
 */
export const getWeeklyReview = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const isPro = user.planTier === 'pro';
  const today = await localToday(user.id);
  const weekStart = resolveWeekStart(typeof req.query.week === 'string' ? req.query.week : undefined, today);
  if (!weekStart) throw new HttpError(400, 'week must be current, last, or a date within the last year (YYYY-MM-DD).');
  const result = await computeWeeklyReview(user, weekStart);
  const wantsExplanation = truthy(req.query.explain) && isPro && result.review.hasData;
  const explained = wantsExplanation ? await explainRecommendations(user.id, today, result.text, 'weekly_review') : { explanation: null, explanationSource: 'deterministic' as const };
  res.json({
    plan: isPro ? 'pro' : 'free',
    ...result,
    text: undefined,
    ...explained,
    proLocked: isPro ? [] : ['ai_explanation'],
  });
});

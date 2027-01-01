import { CARDIO_ACTIVITIES } from '../../types/cardio.ts';
import type { CardioGoals, CardioSession, CardioTrackingMethod, ValueSource } from '../../types/cardio.ts';
import { activityInfo, cardioAnalytics, cardioSummary, deriveMetrics, estimateCalories, isActivity, plausibilityError } from '../../utils/cardioMath.ts';
import { addDays, isValidTimezone, localDate } from '../../utils/tz.ts';
import type { AuthedRequest } from '../auth.ts';
import { CardioGoalModel, CardioSessionModel, toPlain } from '../models/index.ts';
import { rewardCardio } from '../services/rewards.ts';
import { seedTimezone, userTimezone } from '../services/notifications.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';

const METHODS: CardioTrackingMethod[] = ['manual', 'timer', 'gps', 'device'];
void CARDIO_ACTIVITIES;

export function cardioOut(doc: unknown): CardioSession {
  const p = toPlain<any>(doc);
  return {
    ...p,
    startedAt: new Date(p.startedAt).toISOString(),
    createdAt: new Date(p.createdAt).toISOString(),
  } as CardioSession;
}

const goalsOut = (doc: any): CardioGoals => ({
  ...(doc?.weeklyDistanceKm ? { weeklyDistanceKm: doc.weeklyDistanceKm } : {}),
  ...(doc?.weeklyMinutes ? { weeklyMinutes: doc.weeklyMinutes } : {}),
  ...(doc?.weeklySessions ? { weeklySessions: doc.weeklySessions } : {}),
});

/** What a session earned. Read from the XP ledger, so asking again about the same session gives the same answer. */
const rewardsFor = (d: any) => rewardCardio(d.userId, {
  id: String(d._id), title: activityInfo(d.activity).label, startedAt: new Date(d.startedAt), durationSec: d.durationSec, verified: d.verified,
  summary: `${activityInfo(d.activity).label}: ${d.distanceKm ? `${d.distanceKm} km in ` : ''}${Math.round(d.durationSec / 60)} min.`,
});

async function loadSummary(userId: string, tz: string) {
  const today = localDate(new Date(), tz);
  const [docs, goals] = await Promise.all([
    CardioSessionModel.find({ userId, date: { $gte: addDays(today, -160) } }).lean(),
    CardioGoalModel.findById(userId).lean(),
  ]);
  return cardioSummary(docs.map((d: any) => ({ date: d.date, durationSec: d.durationSec, distanceKm: d.distanceKm, calories: d.calories, activity: d.activity })), goalsOut(goals), today);
}

export const createCardio = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const b = req.body ?? {};
  if (!isActivity(b.activity)) throw new HttpError(400, 'Choose a cardio activity.');
  const activity = b.activity;
  const info = activityInfo(activity);
  const method = oneOf(b.method ?? 'manual', METHODS, 'tracking method');
  const durationSec = Math.round(numberInRange(b.durationSec, 60, 86_400, 'Duration (seconds)'));
  await seedTimezone(user.id, b.timezone);
  const tz = isValidTimezone(b.timezone) ? b.timezone : await userTimezone(user.id);

  const startedAt = b.startedAt ? new Date(b.startedAt) : new Date(Date.now() - durationSec * 1000);
  if (Number.isNaN(startedAt.getTime())) throw new HttpError(400, 'The start time is not valid.');
  const now = Date.now();
  if (startedAt.getTime() > now + 10 * 60_000) throw new HttpError(400, 'A session cannot start in the future.');
  if (startedAt.getTime() < now - 400 * 86_400_000) throw new HttpError(400, 'That date is too far in the past.');
  if (method !== 'manual' && startedAt.getTime() < now - 48 * 3_600_000) {
    throw new HttpError(400, 'Timed and GPS sessions cannot be backdated. Add it as a manual entry instead.');
  }

  let distanceKm: number | undefined;
  if (b.distanceKm !== undefined && b.distanceKm !== null && b.distanceKm !== '') {
    distanceKm = Math.round(numberInRange(b.distanceKm, 0, 500, 'Distance (km)') * 1000) / 1000;
    if (distanceKm <= 0) distanceKm = undefined;
  }
  const bad = plausibilityError(activity, durationSec, distanceKm);
  if (bad) throw new HttpError(400, bad);

  const optional = (v: unknown, min: number, max: number, label: string) =>
    v === undefined || v === null || v === '' ? undefined : numberInRange(v, min, max, label);
  const inclinePercent = info.usesIncline ? optional(b.inclinePercent, 0, 40, 'Incline (%)') : undefined;
  const elevationGainM = info.usesElevation ? optional(b.elevationGainM, 0, 20_000, 'Elevation gain (m)') : undefined;

  const entered = optional(b.calories, 0, 20_000, 'Calories');
  let calories = entered;
  let caloriesSource: ValueSource | undefined = entered !== undefined ? (method === 'device' ? 'recorded' : 'entered') : undefined;
  if (calories === undefined) {
    const est = estimateCalories(activity, durationSec, user.profile.weightKg, distanceKm);
    if (est !== undefined) {
      calories = est;
      caloriesSource = 'estimated';
    }
  }

  const date = localDate(startedAt, tz);
  const externalId = text(b.externalId, 120) || undefined;
  // Sent again after a lost reply: an imported session has an id of its own, and nobody starts the timer twice in the same millisecond.
  const same = externalId ? { externalId } : method !== 'manual' ? { activity, startedAt } : null;
  const dup = same && (await CardioSessionModel.findOne({ userId: user.id, ...same }));
  if (dup) return res.json({ session: cardioOut(dup), newBadges: [], rewards: await rewardsFor(dup), summary: await loadSummary(user.id, tz), duplicate: true });
  if ((await CardioSessionModel.countDocuments({ userId: user.id, date })) >= 20) {
    throw new HttpError(400, 'You have logged the maximum number of cardio sessions for that day.');
  }

  const doc = await CardioSessionModel.create({
    userId: user.id,
    activity,
    startedAt,
    date,
    durationSec,
    ...(b.pausedSec ? { pausedSec: Math.round(numberInRange(b.pausedSec, 0, 86_400, 'Paused time')) } : {}),
    ...(distanceKm !== undefined ? { distanceKm, distanceSource: (method === 'gps' || method === 'device' ? 'recorded' : 'entered') as ValueSource } : {}),
    ...deriveMetrics(durationSec, distanceKm),
    ...(inclinePercent !== undefined ? { inclinePercent } : {}),
    ...(elevationGainM !== undefined ? { elevationGainM } : {}),
    ...(calories !== undefined ? { calories, caloriesSource } : {}),
    durationSource: (method === 'manual' ? 'entered' : 'recorded') as ValueSource,
    method,
    verified: method !== 'manual',
    notes: text(b.notes, 1000),
    ...(externalId ? { externalId } : {}),
  });

  const rewards = await rewardsFor(doc);
  res.status(201).json({ session: cardioOut(doc), newBadges: rewards.badges, rewards, summary: await loadSummary(user.id, tz) });
});

export const listCardio = route(async (req: AuthedRequest, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const q: Record<string, unknown> = { userId: req.authUser!.id };
  if (typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before))) q.startedAt = { $lt: new Date(req.query.before) };
  const docs = await CardioSessionModel.find(q).sort({ startedAt: -1 }).limit(limit + 1);
  const page = docs.slice(0, limit).map(cardioOut);
  res.json({ sessions: page, nextBefore: docs.length > limit ? page[page.length - 1].startedAt : null });
});

export const deleteCardio = route(async (req: AuthedRequest, res) => {
  const r = await CardioSessionModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
  if (!r.deletedCount) throw new HttpError(404, 'That session could not be found.');
  res.json({ ok: true });
});

export const getCardioSummary = route(async (req: AuthedRequest, res) => {
  res.json(await loadSummary(req.authUser!.id, await userTimezone(req.authUser!.id)));
});

export const getCardioGoals = route(async (req: AuthedRequest, res) => {
  res.json({ goals: goalsOut(await CardioGoalModel.findById(req.authUser!.id).lean()) });
});

export const saveCardioGoals = route(async (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const set: Record<string, number> = {};
  const unset: Record<string, 1> = {};
  const field = (key: 'weeklyDistanceKm' | 'weeklyMinutes' | 'weeklySessions', min: number, max: number, label: string) => {
    if (b[key] === undefined) return;
    if (b[key] === null || b[key] === '' || Number(b[key]) === 0) unset[key] = 1;
    else set[key] = numberInRange(b[key], min, max, label);
  };
  field('weeklyDistanceKm', 0.5, 1000, 'Weekly distance (km)');
  field('weeklyMinutes', 10, 3000, 'Weekly minutes');
  field('weeklySessions', 1, 21, 'Weekly sessions');
  if (set.weeklySessions) set.weeklySessions = Math.round(set.weeklySessions);
  const update: Record<string, unknown> = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  const doc = Object.keys(update).length
    ? await CardioGoalModel.findOneAndUpdate({ _id: req.authUser!.id }, update, { upsert: true, returnDocument: 'after' }).lean()
    : await CardioGoalModel.findById(req.authUser!.id).lean();
  res.json({ goals: goalsOut(doc) });
});

export const getCardioAnalytics = route(async (req: AuthedRequest, res) => {
  const tz = await userTimezone(req.authUser!.id);
  const docs = await CardioSessionModel.find({ userId: req.authUser!.id }).sort({ startedAt: -1 }).limit(2000);
  res.json(cardioAnalytics(docs.map(cardioOut), localDate(new Date(), tz)));
});

import { MOBILITY_MAX_DAILY_MIN, MOBILITY_MAX_DAILY_SESSIONS, MOBILITY_MIN_CREDIT_SEC, MOBILITY_MIN_ELAPSED_RATIO, MOBILITY_ROUTINES, MOBILITY_ROUTINE_BY_ID, routineSeconds } from '../../data/mobility.ts';
import { summariseSteps } from '../../utils/stepSync.ts';
import { addDays, localDate } from '../../utils/tz.ts';
import { MobilitySessionModel, StepDayModel, UserProgressModel } from '../models/index.ts';
import { HttpError } from '../utils/http.ts';
import { syncXp } from './gamification.ts';
import { userTimezone } from './notifications.ts';

export const STEP_PLATFORM_SOURCES = ['healthkit', 'health_connect'] as const;
export const MAX_STEPS_PER_DAY = 100_000;
/** Most days one request may carry, and how far back history may reach. */
export const STEP_SYNC_DAYS = 31;
export const STEP_HISTORY_DAYS = 90;
export const DEFAULT_STEP_GOAL = 8000;
/** A started routine that is never finished is dropped after this long. */
const STALE_RUN_MS = 3 * 60 * 60_000;
const MAX_MANUAL_SEC = 3 * 3600;

const shape = (s: any) => ({
  id: String(s._id),
  routineId: s.routineId,
  source: s.source as 'timed' | 'manual',
  date: s.date,
  durationSec: s.durationSec,
  plannedSec: s.plannedSec,
  movesDone: s.movesDone,
  verified: Boolean(s.verified),
  finishedAt: s.finishedAt ? new Date(s.finishedAt).toISOString() : null,
});

export function catalogue() {
  return MOBILITY_ROUTINES.map((r) => ({ ...r, seconds: routineSeconds(r) }));
}

export async function startSession(userId: string, routineId: string) {
  const routine = MOBILITY_ROUTINE_BY_ID.get(routineId);
  if (!routine) throw new HttpError(400, 'Choose one of the listed routines.');
  const tz = await userTimezone(userId);
  const now = new Date();
  // Only one run at a time: a new start replaces an old unfinished one.
  await MobilitySessionModel.deleteMany({ userId, status: 'running' });
  const doc = await MobilitySessionModel.create({
    userId, routineId, source: 'timed', status: 'running', date: localDate(now, tz), startedAt: now, plannedSec: routineSeconds(routine),
    expiresAt: new Date(now.getTime() + STALE_RUN_MS),
  });
  return { id: String(doc._id), startedAt: now.toISOString(), plannedSec: doc.plannedSec };
}

/** The server clock decides what counts: time credited is never more than the time that really passed. */
export async function finishSession(userId: string, id: string, movesDone: unknown) {
  const doc: any = await MobilitySessionModel.findOne({ _id: id, userId, status: 'running' });
  if (!doc) throw new HttpError(404, 'That session is not running any more. Start it again.');
  const now = new Date();
  const elapsedSec = Math.floor((now.getTime() - new Date(doc.startedAt).getTime()) / 1000);
  const moves = Math.max(0, Math.min(40, Math.floor(Number(movesDone) || 0)));
  const credited = Math.min(elapsedSec, doc.plannedSec);
  const verified = elapsedSec >= doc.plannedSec * MOBILITY_MIN_ELAPSED_RATIO && credited >= MOBILITY_MIN_CREDIT_SEC;
  const tz = await userTimezone(userId);
  const today = localDate(now, tz);
  const doneToday = verified ? await MobilitySessionModel.countDocuments({ userId, source: 'timed', verified: true, status: 'done', date: today }) : 0;
  const minutesToday = verified
    ? ((await MobilitySessionModel.aggregate([{ $match: { userId, source: 'timed', verified: true, status: 'done', date: today } }, { $group: { _id: null, s: { $sum: '$durationSec' } } }]))[0]?.s ?? 0) / 60
    : 0;
  const capped = verified && (doneToday >= MOBILITY_MAX_DAILY_SESSIONS || minutesToday >= MOBILITY_MAX_DAILY_MIN);
  doc.status = 'done';
  doc.finishedAt = now;
  doc.durationSec = credited;
  doc.movesDone = moves;
  doc.verified = verified && !capped;
  doc.date = today;
  doc.expiresAt = undefined;
  await doc.save();
  const awards = doc.verified ? await syncXp(userId, tz) : [];
  return {
    session: shape(doc),
    counted: doc.verified,
    reason: doc.verified ? null : capped ? `Saved. Only ${MOBILITY_MAX_DAILY_SESSIONS} sessions a day count toward XP and challenges.` : 'Saved to your history. It counts toward XP and challenges once you complete at least 85% of the routine and 5 minutes.',
    xp: awards.reduce((n, a) => n + a.amount, 0),
  };
}

/** Typed in afterwards. Kept for the person's own history only; nothing proves it, so it never earns XP or counts in a challenge. */
export async function logManual(userId: string, input: { routineId?: unknown; minutes?: unknown; date?: unknown }) {
  const routineId = String(input.routineId ?? 'custom').slice(0, 40);
  const minutes = Number(input.minutes);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_MANUAL_SEC / 60) throw new HttpError(400, 'Enter between 1 and 180 minutes.');
  const tz = await userTimezone(userId);
  const today = localDate(new Date(), tz);
  const date = String(input.date ?? today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < addDays(today, -30)) throw new HttpError(400, 'Choose a date in the last 30 days.');
  const at = new Date();
  const doc = await MobilitySessionModel.create({ userId, routineId, source: 'manual', status: 'done', date, startedAt: at, finishedAt: at, plannedSec: Math.round(minutes * 60), durationSec: Math.round(minutes * 60), verified: false });
  return { session: shape(doc), counted: false, reason: 'Saved to your own history. Typed-in sessions are not verified, so they do not earn XP or count toward challenges.' };
}

export async function listSessions(userId: string) {
  const rows = await MobilitySessionModel.find({ userId, status: 'done' }).sort({ date: -1, finishedAt: -1 }).limit(60).lean();
  return { sessions: rows.map(shape) };
}

export async function stepStatus(userId: string) {
  const prog: any = await UserProgressModel.findById(userId).select('stepsConsentAt stepGoal').lean();
  const [days, latest] = await Promise.all([StepDayModel.countDocuments({ userId }), StepDayModel.findOne({ userId }).sort({ syncedAt: -1 }).select('source syncedAt').lean() as Promise<any>]);
  return {
    consent: Boolean(prog?.stepsConsentAt),
    consentAt: prog?.stepsConsentAt ? new Date(prog.stepsConsentAt).toISOString() : null,
    daysStored: days,
    goal: prog?.stepGoal ?? DEFAULT_STEP_GOAL,
    goalIsDefault: !prog?.stepGoal,
    source: (latest?.source ?? null) as 'healthkit' | 'health_connect' | null,
    lastSyncedAt: latest?.syncedAt ? new Date(latest.syncedAt).toISOString() : null,
    // The server cannot read a health platform. Only the phone app can, so this is true once any platform data has arrived.
    platformReaderAvailable: days > 0,
    note: 'Steps come from Apple Health or Health Connect on your phone, read with your permission. Typed-in steps are never accepted.',
  };
}

export async function setStepConsent(userId: string, on: boolean) {
  if (on) await UserProgressModel.updateOne({ _id: userId }, { $set: { stepsConsentAt: new Date() } }, { upsert: true });
  else {
    await UserProgressModel.updateOne({ _id: userId }, { $unset: { stepsConsentAt: 1 } });
    await StepDayModel.deleteMany({ userId });
  }
  return stepStatus(userId);
}

export async function setStepGoal(userId: string, goal: unknown) {
  const n = Math.round(Number(goal));
  if (!Number.isFinite(n) || n < 1000 || n > 50000) throw new HttpError(400, 'Choose a daily goal between 1,000 and 50,000 steps.');
  await UserProgressModel.updateOne({ _id: userId }, { $set: { stepGoal: n } }, { upsert: true });
  return stepStatus(userId);
}

/**
 * Accepts day totals only from a health platform source, only with consent, only for real recent days. A day is replaced by the
 * newest platform total (platforms revise totals as other devices sync), so re-sending the same history changes nothing and
 * never awards anything twice: XP keys are one per day.
 */
export async function syncSteps(userId: string, body: { source?: unknown; tz?: unknown; days?: unknown }) {
  const prog: any = await UserProgressModel.findById(userId).select('stepsConsentAt').lean();
  if (!prog?.stepsConsentAt) throw new HttpError(403, 'Allow step syncing first.');
  const source = String(body.source ?? '');
  if (!(STEP_PLATFORM_SOURCES as readonly string[]).includes(source)) throw new HttpError(400, 'Steps can only come from Apple Health or Health Connect.');
  if (!Array.isArray(body.days) || body.days.length === 0 || body.days.length > STEP_SYNC_DAYS) throw new HttpError(400, `Send 1 to ${STEP_SYNC_DAYS} days at a time.`);
  const deviceTz = typeof body.tz === 'string' && body.tz.length <= 64 ? body.tz : undefined;
  const tz = await userTimezone(userId);
  const today = localDate(new Date(), tz);
  // One day of slack each way for phones that have just crossed a time zone.
  const latest = addDays(today, 1);
  const from = addDays(today, -STEP_HISTORY_DAYS);
  const seen = new Set<string>();
  const ops: any[] = [];
  for (const d of body.days as any[]) {
    const date = String(d?.date ?? '');
    const steps = Math.floor(Number(d?.steps));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > latest || date < from) throw new HttpError(400, `Each day must be within the last ${STEP_HISTORY_DAYS} days and not in the future.`);
    if (!Number.isFinite(steps) || steps < 0 || steps > MAX_STEPS_PER_DAY) throw new HttpError(400, 'A day must be between 0 and 100,000 steps.');
    if (seen.has(date)) throw new HttpError(400, 'Each date may appear only once.');
    seen.add(date);
    ops.push({ updateOne: { filter: { userId, date }, update: { $set: { steps, source, tz: deviceTz, syncedAt: new Date() }, $setOnInsert: { _id: `step_${userId}_${date}` } }, upsert: true } });
  }
  await StepDayModel.bulkWrite(ops);
  const awards = await syncXp(userId, tz);
  const xp = awards.filter((a) => a.source === 'steps').reduce((n, a) => n + a.amount, 0);
  return { ...(await stepStatus(userId)), xp };
}

/** Everything the Steps card shows, from stored platform totals in the person's own calendar. Same maths the phone uses offline. */
export async function stepSummary(userId: string) {
  const status = await stepStatus(userId);
  if (!status.consent) return { ...status, summary: null, rewardsFrom: null };
  const tz = await userTimezone(userId);
  const today = localDate(new Date(), tz);
  const rows: any[] = await StepDayModel.find({ userId, date: { $gte: addDays(today, -STEP_HISTORY_DAYS) } }).select('date steps').lean();
  const days: Record<string, number> = {};
  for (const r of rows) days[r.date] = r.steps;
  return { ...status, summary: summariseSteps(days, status.goal, today), rewardsFrom: status.consentAt ? localDate(status.consentAt, tz) : null };
}

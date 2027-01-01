/**
 * Background work: reminders for people with a phone registered, win-back check-ins, deferred pushes,
 * push receipts and the weekly email digest. One in-process timer; every task is idempotent (dedupe keys and
 * atomic claims), so a second instance or a restart cannot double-send.
 * Turn it off with SCHEDULER=off (for example on a worker you do not want running jobs).
 */
import { localParts } from '../../utils/tz.ts';
import { WINBACK_COPY, winbackStage } from '../../utils/pushPolicy.ts';
import { ensureTimeBased } from '../controllers/notificationController.ts';
import { CardioSessionModel, PushDeviceModel, UserModel } from '../models/index.ts';
import { lastSessionAt, serializeUser } from '../repository.ts';
import { expireOld, finalizeDue, sendProgressNotes } from './duels.ts';
import { runChallengeNotices } from './challengeNotices.ts';
import { runWeeklyDigests } from './digest.ts';
import { getPreferences, notify } from './notifications.ts';
import { processReceipts, releaseDeferred } from './push.ts';
import { settleStale } from './rewards.ts';

const TICK_MS = 5 * 60_000;
let running = false;
let timer: ReturnType<typeof setInterval> | null = null;

/** People with at least one working device, oldest-checked first, bounded per pass. */
async function pushUserIds(limit: number): Promise<string[]> {
  const ids = await PushDeviceModel.distinct('userId', { disabledAt: { $exists: false } });
  return ids.slice(0, limit);
}

/** Last day this person did something training-related (workout, cardio, or opened the app), as their local YYYY-MM-DD. */
async function lastActivityDate(userId: string, tz: string, lastSeenAt?: Date): Promise<string | null> {
  const [w, c] = await Promise.all([lastSessionAt(userId), CardioSessionModel.findOne({ userId }).sort({ startedAt: -1 }).select('startedAt').lean()]);
  const times = [w ? Date.parse(w) : 0, c?.startedAt ? new Date(c.startedAt).getTime() : 0, lastSeenAt ? lastSeenAt.getTime() : 0].filter(Boolean);
  if (!times.length || !w && !c) return null; // someone who never trained is onboarding, not lapsed
  return localParts(Math.max(...times), tz).date;
}

/** Sends the gentle come-back message when due. One per lapse (dedupe key includes the last activity date). */
export async function runWinback(now = new Date(), limit = 500): Promise<number> {
  let sent = 0;
  for (const userId of await pushUserIds(limit)) {
    const user = await UserModel.findById(userId).select('lastSeenAt isSample').lean();
    if (!user || user.isSample) continue;
    const prefs = await getPreferences(userId);
    if (prefs.disabled.includes('winback')) continue;
    const last = await lastActivityDate(userId, prefs.timezone, user.lastSeenAt as Date | undefined);
    const stage = winbackStage(last, localParts(now, prefs.timezone).date, []);
    if (!stage) continue;
    const local = localParts(now, prefs.timezone);
    if (local.hour < 10 || local.hour >= 20) continue; // daytime only
    const n = await notify(userId, { category: 'winback', ...WINBACK_COPY[stage], link: { tab: 'workouts' }, dedupeKey: `winback:${stage}:${last}` });
    if (n) sent += 1;
  }
  return sent;
}

/** Creates the day's reminders for people with a phone, so they arrive without the app being opened. */
export async function runReminders(limit = 500): Promise<number> {
  let n = 0;
  for (const userId of await pushUserIds(limit)) {
    const doc = await UserModel.findById(userId);
    if (!doc || doc.isSample) continue;
    await ensureTimeBased(serializeUser(doc) as any);
    n += 1;
  }
  return n;
}

export async function runSchedulerOnce(now = new Date()): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      result[name] = await fn();
    } catch (err) {
      console.error(`[scheduler] ${name} failed:`, String((err as Error)?.message ?? err));
      result[name] = 'failed';
    }
  };
  await step('rewards', () => settleStale(now));
  await step('reminders', () => runReminders());
  await step('winback', () => runWinback(now));
  await step('deferredPushes', () => releaseDeferred(now));
  await step('receipts', () => processReceipts(now));
  await step('digests', () => runWeeklyDigests(now));
  await step('challengeNotices', () => runChallengeNotices(now));
  await step('friendChallenges', async () => ({ expired: await expireOld(now), finished: await finalizeDue(undefined, now), notes: await sendProgressNotes(now) }));
  return result;
}

export function startScheduler(): void {
  if (timer || (process.env.SCHEDULER ?? '').toLowerCase() === 'off') return;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await runSchedulerOnce();
    } finally {
      running = false;
    }
  };
  timer = setInterval(() => void tick(), TICK_MS);
  timer.unref?.();
  setTimeout(() => void tick(), 30_000).unref?.();
}

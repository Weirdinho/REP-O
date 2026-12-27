/**
 * Weekly email digest. Opt-in (notification preference weeklyDigest). Sent Monday from 08:00 in the person's own
 * time zone, covering the previous Monday to Sunday. Each week is claimed atomically before sending, so a week
 * is never emailed twice, even with two servers or a restart.
 */
import crypto from 'node:crypto';
import { addDays, localParts, weekStartYmd, weekdayAbbr, WEEKDAY_ABBR } from '../../utils/tz.ts';
import { buildWeeklyDigest, hasDigestContent } from '../../utils/weeklyDigest.ts';
import type { WeekStats } from '../../utils/weeklyDigest.ts';
import { config } from '../config.ts';
import { CardioSessionModel, NotificationPrefModel, UserModel, WorkoutPlanModel } from '../models/index.ts';
import { listUserSessions } from '../repository.ts';
import { isEmailConfigured, sendEmail } from './email.ts';

export const DIGEST_SEND_HOUR = 8;

export async function unsubscribeToken(userId: string): Promise<string> {
  const doc = await NotificationPrefModel.findById(userId).select('unsubscribeToken').lean();
  if (doc?.unsubscribeToken) return doc.unsubscribeToken;
  const token = crypto.randomBytes(24).toString('base64url');
  // $setOnInsert-like: only set if still empty, then read back whichever won.
  await NotificationPrefModel.updateOne({ _id: userId, unsubscribeToken: { $exists: false } }, { $set: { unsubscribeToken: token } }, { upsert: true }).catch(() => undefined);
  return (await NotificationPrefModel.findById(userId).select('unsubscribeToken').lean())?.unsubscribeToken ?? token;
}

export const unsubscribeUrl = (token: string) => `${config.appUrl.replace(/\/+$/, '')}/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`;

/** Turns the weekly digest off for the owner of this token. Returns whether a person was found. */
export async function unsubscribeByToken(token: unknown): Promise<boolean> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 80) return false;
  const r = await NotificationPrefModel.updateOne({ unsubscribeToken: token }, { $set: { weeklyDigest: false } });
  return r.matchedCount > 0;
}

export async function gatherWeek(userId: string, tz: string, weekStart: string, name: string): Promise<WeekStats> {
  const weekEnd = addDays(weekStart, 6);
  // Window padded by a day each side, then filtered by the person's local date, so time zones cannot shift a session across weeks.
  const since = new Date(Date.parse(`${weekStart}T00:00:00Z`) - 86_400_000);
  const before = new Date(Date.parse(`${addDays(weekEnd, 1)}T00:00:00Z`) + 86_400_000);
  const [sessionsRaw, cardio, plans] = await Promise.all([
    listUserSessions(userId, { since, before, limit: 200 }),
    CardioSessionModel.find({ userId, date: { $gte: weekStart, $lte: weekEnd } }).select('date distanceKm').lean(),
    WorkoutPlanModel.find({ userId }).select('scheduledDays').lean(),
  ]);
  const sessions = sessionsRaw.filter((s) => { const d = localParts(s.completedAt, tz).date; return d >= weekStart && d <= weekEnd; });
  const days = new Set<string>([...sessions.map((s) => localParts(s.completedAt, tz).date), ...cardio.map((c) => c.date)]);
  const planned = new Set<string>();
  for (const p of plans) for (const d of p.scheduledDays ?? []) planned.add(d);
  return {
    name,
    weekStart,
    weekEnd,
    workouts: sessions.length,
    totalSets: sessions.reduce((a, s) => a + (s.totalSets || 0), 0),
    volumeKg: sessions.reduce((a, s) => a + (s.totalVolumeKg || 0), 0),
    cardioSessions: cardio.length,
    cardioKm: cardio.reduce((a, c) => a + (c.distanceKm || 0), 0),
    activeDays: days.size,
    prNames: [...new Set(sessions.flatMap((s) => (s.newPRs ?? []).map((p) => p.exerciseName)))],
    plannedDays: WEEKDAY_ABBR.slice(1).concat(WEEKDAY_ABBR[0]).filter((d) => planned.has(d)),
  };
}

export interface DigestRunResult { considered: number; sent: number; skippedNoActivity: number; failed: number }

/**
 * One pass over people who opted in. `send` is injectable for tests.
 */
export async function runWeeklyDigests(now = new Date(), send: typeof sendEmail = sendEmail, limit = 500): Promise<DigestRunResult> {
  const out: DigestRunResult = { considered: 0, sent: 0, skippedNoActivity: 0, failed: 0 };
  if (!isEmailConfigured() || !config.appUrl) return out; // an unsubscribe link is required, so no app URL means no digest
  const prefs = await NotificationPrefModel.find({ weeklyDigest: true }).select('timezone lastDigestWeek').limit(limit).lean();
  for (const pref of prefs) {
    const tz = pref.timezone || 'UTC';
    const local = localParts(now, tz);
    if (weekdayAbbr(local.date) !== 'Mon' || local.hour < DIGEST_SEND_HOUR) continue;
    const thisMonday = weekStartYmd(local.date);
    if (pref.lastDigestWeek === thisMonday) continue;
    out.considered += 1;
    // Claim the week. If another worker or an earlier run got it, matchedCount is 0 and we stop.
    const claim = await NotificationPrefModel.updateOne({ _id: pref._id, lastDigestWeek: { $ne: thisMonday } }, { $set: { lastDigestWeek: thisMonday } });
    if (!claim.matchedCount) continue;
    try {
      const user = await UserModel.findById(pref._id).select('name email emailVerified').lean();
      if (!user?.email || !user.emailVerified) continue;
      const stats = await gatherWeek(String(pref._id), tz, addDays(thisMonday, -7), String(user.name ?? '').split(' ')[0]);
      if (!hasDigestContent(stats)) { out.skippedNoActivity += 1; continue; }
      const token = await unsubscribeToken(String(pref._id));
      const { subject, body } = buildWeeklyDigest(stats, { unsubscribeUrl: unsubscribeUrl(token), appUrl: config.appUrl });
      await send(user.email, subject, body, { 'List-Unsubscribe': `<${unsubscribeUrl(token)}>` });
      out.sent += 1;
    } catch (err) {
      // Give the week back so the next pass retries, but only for six hours: a broken mail server must not be retried all day.
      if (local.hour < DIGEST_SEND_HOUR + 6) await NotificationPrefModel.updateOne({ _id: pref._id, lastDigestWeek: thisMonday }, pref.lastDigestWeek ? { $set: { lastDigestWeek: pref.lastDigestWeek } } : { $unset: { lastDigestWeek: 1 } });
      console.error('[digest] send failed:', String((err as Error)?.message ?? err));
      out.failed += 1;
    }
  }
  return out;
}

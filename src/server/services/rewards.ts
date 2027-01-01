/**
 * What a finished workout or cardio session brings: XP, badges, challenges, a level. The XP ledger and the badge collection are the truth
 * (one row per key, per person); this file runs the steps in order, reads back what they wrote for this session and keeps the answer.
 *
 * A workout is stored with `rewardsPending`. The mark is only removed together with writing its summary, so whatever goes wrong in between
 * (an error, a restart, a lost reply) the workout is found again: by the phone's retry, by opening Home, or by the scheduler.
 */
import { BADGE_BY_ID } from '../../data/badges.ts';
import type { BadgeCategory, EarnedBadge, RewardSummary } from '../../types/engagement.ts';
import { missedMinimums, rewardNote, type NoXpReason } from '../../utils/rewards.ts';
import { addDays, localDate } from '../../utils/tz.ts';
import { XP, levelInfo } from '../../utils/xp.ts';
import { UserBadgeModel, UserModel, WorkoutSessionModel, XpEventModel } from '../models/index.ts';
import { inTurn } from '../utils/inTurn.ts';
import { announceBadges, evaluateBadges, refreshChallengeProgress, weeklyTargetMilestone } from './engagement.ts';
import { announceLevel, ensureBackfilled, nearestBadges, syncXp, totalXp } from './gamification.ts';
import { notifyLeaderboardMove } from './leaderboard.ts';
import { notify, userTimezone } from './notifications.ts';

const PENDING: RewardSummary = { status: 'pending', xpGained: 0, items: [], xpTotal: 0, level: null, levelBefore: 0, levelAfter: 0, badges: [], challengesCompleted: [], note: null, next: null, celebrations: [] };
const TRAINING: BadgeCategory[] = ['consistency', 'strength', 'volume', 'muscle'], ENDURANCE: BadgeCategory[] = ['endurance', 'consistency'];
/** The ledger is read in this order on the finish screen. */
const ORDER = ['workout', 'cardio', 'pr', 'consistency', 'challenge', 'badge'];

interface Session { id: string; kind: 'workout' | 'cardio'; at: Date; noXp: (ctx: { date: string; today: string }) => NoXpReason; missed?: string[] }

/** Runs every step for one session and reads back what belongs to it. Every step can be repeated without paying twice. */
async function settle(userId: string, s: Session): Promise<RewardSummary> {
  const tz = await userTimezone(userId);
  await ensureBackfilled(userId, tz);
  const badgeKinds = s.kind === 'cardio' ? ENDURANCE : TRAINING;
  // Below the minimum: saved, explained, and nothing else. No award or badge is even looked at, so none can end up with this workout.
  if (s.missed?.length) {
    const xpTotal = await totalXp(userId), level = levelInfo(xpTotal);
    return { ...PENDING, status: 'done', xpTotal, level, levelBefore: level.level, levelAfter: level.level, missed: s.missed, note: s.missed.join(' '), next: (await nearestBadges(userId, tz, level.level, 1, badgeKinds))[0] ?? null };
  }
  const date = localDate(s.at, tz), now = localDate(new Date(), tz);
  // A phone's clock can be a few seconds past midnight when the server's is not.
  await syncXp(userId, tz, { today: date > now ? date : now });
  const { completedNow, completedIds } = await refreshChallengeProgress(userId, tz, s.id);
  // After the challenges, so one that was just completed can unlock its badge.
  const fresh = await evaluateBadges(userId, tz, { sessionId: s.id });

  const [events, owned, total] = await Promise.all([
    XpEventModel.find({ userId, sessionId: s.id }).lean(),
    UserBadgeModel.find({ userId, sessionId: s.id }).select('badgeId').lean(),
    totalXp(userId),
  ]);
  const items = events.map((e: any) => ({ source: e.source, label: e.label, amount: e.amount })).sort((a, b) => ORDER.indexOf(a.source) - ORDER.indexOf(b.source) || b.amount - a.amount);
  const xpGained = items.reduce((n, i) => n + i.amount, 0), level = levelInfo(total), levelBefore = levelInfo(Math.max(0, total - xpGained)).level;
  const badges: EarnedBadge[] = owned.flatMap((o: any) => { const d = BADGE_BY_ID.get(o.badgeId); return d ? [{ badgeId: d.id, name: d.name, description: d.description, icon: d.icon, rarity: d.rarity, xp: d.xp }] : []; });
  // Badges from an attempt that stopped before it could announce them.
  const silent = badges.filter((b) => !fresh.some((f) => f.badgeId === b.badgeId));
  if (silent.length) await announceBadges(userId, silent);
  if (level.level > levelBefore) await announceLevel(userId, level.level);
  const earnedHere = items.some((i) => i.source === s.kind);
  return {
    status: 'done', xpGained, items, xpTotal: total, level, levelBefore, levelAfter: level.level, badges,
    challengesCompleted: completedNow,
    note: earnedHere ? null : rewardNote(s.noXp({ date, today: now })),
    next: (await nearestBadges(userId, tz, level.level, 1, badgeKinds))[0] ?? null,
    celebrations: [...badges.map((b) => `badge:${b.badgeId}`), ...completedIds.map((id) => `challenge:${id}`), ...(level.level > levelBefore ? [`level:${level.level}`] : [])],
  };
}

/** Notifications and the leaderboard. They have keys of their own, and a problem here never touches the rewards. */
async function tell(userId: string, s: Session, info: { title: string; summary: string; prs: number; weeklyTarget?: number }): Promise<void> {
  try {
    const tz = await userTimezone(userId);
    await notify(userId, { category: 'workout_complete', title: s.kind === 'workout' ? 'Workout saved' : 'Cardio session saved', body: info.summary, link: { tab: s.kind === 'workout' ? 'progress' : 'cardio' }, dedupeKey: `done:${s.id}` });
    if (info.prs > 0) await notify(userId, { category: 'personal_record', title: info.prs === 1 ? 'New personal record' : `${info.prs} new personal records`, body: `Set in ${info.title}.`, link: { tab: 'progress' }, dedupeKey: `pr:${s.id}` });
    await weeklyTargetMilestone(userId, tz, info.weeklyTarget);
    await notifyLeaderboardMove(userId, tz);
  } catch (err) {
    console.error('notifications after a session failed:', String((err as Error)?.message ?? err));
  }
}

/** A short hiccup of the database should not make anyone wait for their XP. */
async function twice<T>(job: () => Promise<T>): Promise<T> {
  try { return await job(); } catch { await new Promise((r) => setTimeout(r, 200)); return job(); }
}

export interface WorkoutRewards {
  /** Null for a workout from before rewards were kept with it. */
  rewards: RewardSummary | null;
  /** True when this call worked them out; false when they were already stored. */
  fresh: boolean;
}

/** The rewards of a saved workout: worked out the first time, read back every time after that. Never throws. */
export function rewardWorkout(userId: string, sessionId: string): Promise<WorkoutRewards> {
  return inTurn(`rewards:${userId}`, async () => {
    try {
      const load = () => WorkoutSessionModel.findOne({ _id: sessionId, userId }).select('title kind completedAt durationSec totalSets newPRs rewards rewardsPending').lean<any>();
      const doc = await load();
      if (!doc?.rewardsPending) return { rewards: doc?.rewards ?? null, fresh: false };
      const session: Session = {
        id: sessionId, kind: 'workout', at: new Date(doc.completedAt), missed: missedMinimums(doc),
        noXp: ({ date, today }) => (date < addDays(today, -XP.windowDays) ? 'too_old' : 'already_today'),
      };
      const rewards = await twice(() => settle(userId, session));
      // Written together: the summary exists if and only if nothing is owed any more. Another copy of the server may have been first; then its answer stands.
      const r = await WorkoutSessionModel.updateOne({ _id: sessionId, userId, rewardsPending: true }, { $set: { rewards }, $unset: { rewardsPending: 1 } });
      const user = await UserModel.findById(userId).select('profile.daysPerWeek').lean<any>();
      await tell(userId, session, { title: doc.title, summary: `${doc.title}: ${doc.totalSets} sets, ${Math.round(doc.durationSec / 60)} min.`, prs: (doc.newPRs ?? []).filter((p: any) => !p.first).length, weeklyTarget: user?.profile?.daysPerWeek });
      return r.modifiedCount === 1 ? { rewards, fresh: true } : { rewards: (await load())?.rewards ?? rewards, fresh: false };
    } catch (err) {
      console.error(`rewards for ${sessionId} failed, will be tried again:`, String((err as Error)?.message ?? err));
      return { rewards: PENDING, fresh: false };
    }
  });
}

/** Works out whatever is still owed to this person. Cheap when nothing is: one indexed lookup. */
export async function settlePending(userId: string): Promise<number> {
  const owed = await WorkoutSessionModel.find({ userId, rewardsPending: true }).sort({ completedAt: 1 }).limit(50).select('_id').lean();
  let done = 0;
  for (const o of owed) if ((await rewardWorkout(userId, String(o._id))).rewards?.status === 'done') done += 1;
  return done;
}

/** The scheduler's pass: workouts whose rewards have been owed for a minute or more, for people who have not come back to ask. */
export async function settleStale(now = new Date(), limit = 200): Promise<number> {
  const owed = await WorkoutSessionModel.find({ rewardsPending: true, savedAt: { $lt: new Date(now.getTime() - 60_000) } }).sort({ savedAt: 1 }).limit(limit).select('_id userId').lean<any[]>();
  let done = 0;
  for (const o of owed) if ((await rewardWorkout(o.userId, String(o._id))).rewards?.status === 'done') done += 1;
  return done;
}

/** Cardio: the same steps. Nothing is stored with the session; XP that could not be written is paid when Home is opened. Never throws. */
export function rewardCardio(userId: string, c: { id: string; title: string; summary: string; startedAt: Date; durationSec: number; verified: boolean }): Promise<RewardSummary> {
  return inTurn(`rewards:${userId}`, async () => {
    const session: Session = { id: c.id, kind: 'cardio', at: c.startedAt, noXp: ({ date, today }) => (!c.verified ? 'manual_cardio' : c.durationSec < XP.cardioMinSec ? 'short_cardio' : date < addDays(today, -XP.windowDays) ? 'too_old' : 'cardio_today') };
    try {
      const rewards = await twice(() => settle(userId, session));
      await tell(userId, session, { title: c.title, summary: c.summary, prs: 0 });
      return rewards;
    } catch (err) {
      console.error(`rewards for ${c.id} failed:`, String((err as Error)?.message ?? err));
      return PENDING;
    }
  });
}

import { BADGES, BADGE_BY_ID } from '../../data/badges.ts';
import type { BadgeUnlock } from '../../types/engagement.ts';
import {
  badgeStats,
  challengeFraction,
  challengeProgress,
  challengeStatus,
  indexActivity,
  officialInstances,
  unlockedBadgeIds,
  type CardioLite,
  type SessionLite,
} from '../../utils/engagement.ts';
import { localDate, weekStartYmd } from '../../utils/tz.ts';
import {
  CardioSessionModel,
  ChallengeModel,
  ChallengeParticipantModel,
  UserBadgeModel,
  WorkoutSessionModel,
} from '../models/index.ts';
import { notifyLeaderboardMove } from './leaderboard.ts';
import { notify, userTimezone } from './notifications.ts';

export async function loadActivity(userId: string, sinceDate?: Date): Promise<{ sessions: SessionLite[]; cardio: CardioLite[] }> {
  const wq: Record<string, unknown> = { userId };
  const cq: Record<string, unknown> = { userId, verified: true };
  if (sinceDate) {
    wq.completedAt = { $gte: sinceDate };
    cq.startedAt = { $gte: sinceDate };
  }
  const [ws, cs] = await Promise.all([
    WorkoutSessionModel.find(wq).select('completedAt durationSec totalSets totalReps totalVolumeKg newPRs exercises.muscleGroup exercises.sets.completed exercises.sets.type exercises.sets.reps').lean(),
    CardioSessionModel.find(cq).select('startedAt date durationSec distanceKm verified').lean(),
  ]);
  return {
    sessions: ws.map((s: any) => ({
      completedAt: s.completedAt,
      durationSec: s.durationSec,
      totalSets: s.totalSets,
      totalReps: s.totalReps,
      totalVolumeKg: s.totalVolumeKg,
      prCount: s.newPRs?.length ?? 0,
      exercises: (s.exercises ?? []).map((e: any) => ({ muscleGroup: e.muscleGroup, sets: (e.sets ?? []).map((x: any) => ({ completed: x.completed, type: x.type, reps: x.reps })) })),
    })),
    cardio: cs.map((c: any) => ({ startedAt: c.startedAt, date: c.date, durationSec: c.durationSec, distanceKm: c.distanceKm, verified: c.verified })),
  };
}

/** Creates this week's and month's official challenges if they do not exist yet (idempotent). */
export async function ensureOfficialChallenges(today: string): Promise<void> {
  const ops = officialInstances(today).map((c) => ({
    updateOne: {
      filter: { slug: c.slug },
      update: { $setOnInsert: { ...c, kind: 'official', visibility: 'public', participantCount: 0, createdAt: new Date() } },
      upsert: true,
    },
  }));
  await ChallengeModel.bulkWrite(ops, { ordered: false }).catch((e: any) => {
    if (e?.code !== 11000 && !e?.writeErrors?.every?.((w: any) => w.code === 11000)) throw e;
  });
}

export async function evaluateBadges(userId: string, tz: string): Promise<BadgeUnlock[]> {
  const [{ sessions, cardio }, completed, owned] = await Promise.all([
    loadActivity(userId),
    ChallengeParticipantModel.countDocuments({ userId, completedAt: { $exists: true } }),
    UserBadgeModel.find({ userId }).select('badgeId').lean(),
  ]);
  const have = new Set(owned.map((o) => o.badgeId));
  const fresh = unlockedBadgeIds(badgeStats(sessions, cardio, completed, tz)).filter((id) => !have.has(id));
  const unlocked: BadgeUnlock[] = [];
  for (const badgeId of fresh) {
    try {
      await UserBadgeModel.create({ userId, badgeId });
    } catch (e: any) {
      if (e?.code === 11000) continue;
      throw e;
    }
    const def = BADGE_BY_ID.get(badgeId)!;
    unlocked.push({ badgeId, name: def.name });
    await notify(userId, { category: 'badge', title: `Badge unlocked: ${def.name}`, body: def.description, link: { tab: 'community', section: 'badges' }, dedupeKey: `badge:${badgeId}` });
  }
  return unlocked;
}

/** Recomputes progress for every active challenge the person joined and announces completion and the halfway mark. */
export async function refreshChallengeProgress(userId: string, tz: string): Promise<{ completedNow: string[] }> {
  const parts = await ChallengeParticipantModel.find({ userId }).sort({ joinedAt: -1 }).limit(200);
  if (!parts.length) return { completedNow: [] };
  const today = localDate(new Date(), tz);
  const challenges = new Map((await ChallengeModel.find({ _id: { $in: parts.map((p) => p.challengeId) } }).lean()).map((c: any) => [String(c._id), c]));
  const { sessions, cardio } = await loadActivity(userId);
  const idx = indexActivity(sessions, cardio, tz);
  const completedNow: string[] = [];
  for (const p of parts) {
    const c: any = challenges.get(p.challengeId);
    if (!c) continue;
    const status = challengeStatus(c, today);
    // Finished challenges keep their final value.
    if (status === 'ended') continue;
    if (status === 'upcoming') continue;
    const progress = challengeProgress(c, idx, p.joinedDate);
    const fraction = challengeFraction(progress, c.target);
    let changed = progress !== p.progress;
    p.progress = progress;
    if (!p.completedAt && progress >= c.target) {
      p.completedAt = new Date();
      changed = true;
      completedNow.push(c.name);
      await notify(userId, { category: 'challenge_complete', title: `Challenge complete: ${c.name}`, body: `You reached ${c.target} ${c.unit}.${c.points ? ` +${c.points} leaderboard points.` : ''}`, link: { tab: 'community', section: 'challenges', id: String(c._id) }, dedupeKey: `ch-done:${c._id}` });
    } else if (!p.completedAt && !p.halfNotified && fraction >= 0.5) {
      p.halfNotified = true;
      changed = true;
      await notify(userId, { category: 'challenge_update', title: `Halfway there: ${c.name}`, body: `${progress} of ${c.target} ${c.unit} done.`, link: { tab: 'community', section: 'challenges', id: String(c._id) }, dedupeKey: `ch-half:${c._id}` });
    }
    if (changed) await p.save();
  }
  return { completedNow };
}

/** Everything that follows a finished workout or cardio session. Never throws. */
export async function afterActivity(userId: string, kind: 'workout' | 'cardio', info: { title?: string; sessionId: string; prs?: number; summary?: string; weeklyTarget?: number }): Promise<BadgeUnlock[]> {
  try {
    const tz = await userTimezone(userId);
    await notify(userId, {
      category: 'workout_complete',
      title: kind === 'workout' ? 'Workout saved' : 'Cardio session saved',
      body: info.summary ?? info.title ?? '',
      link: { tab: kind === 'workout' ? 'progress' : 'cardio' },
      dedupeKey: `done:${info.sessionId}`,
    });
    if (info.prs && info.prs > 0) {
      await notify(userId, {
        category: 'personal_record',
        title: info.prs === 1 ? 'New personal record' : `${info.prs} new personal records`,
        body: info.title ? `Set in ${info.title}.` : '',
        link: { tab: 'progress' },
        dedupeKey: `pr:${info.sessionId}`,
      });
    }
    await refreshChallengeProgress(userId, tz);
    // Runs after challenge progress so a just-completed challenge can unlock its badge.
    const unlocked = await evaluateBadges(userId, tz);
    await weeklyTargetMilestone(userId, tz, info.weeklyTarget);
    await notifyLeaderboardMove(userId, tz);
    return unlocked;
  } catch (err: any) {
    console.error('afterActivity failed:', String(err?.message ?? err));
    return [];
  }
}

async function weeklyTargetMilestone(userId: string, tz: string, target?: number): Promise<void> {
  if (!target || target < 1) return;
  const today = localDate(new Date(), tz);
  const ws = weekStartYmd(today);
  const { sessions, cardio } = await loadActivity(userId, new Date(Date.now() - 8 * 86_400_000));
  const idx = indexActivity(sessions, cardio, tz);
  const days = [...idx.days].filter((d) => d >= ws && d <= today).length;
  if (days >= target) {
    await notify(userId, { category: 'milestone', title: 'Weekly goal reached', body: `You were active ${days} days this week, hitting your target of ${target}.`, link: { tab: 'progress' }, dedupeKey: `weekgoal:${ws}` });
  }
}

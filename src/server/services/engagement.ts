import { BADGES, BADGE_BY_ID } from '../../data/badges.ts';
import type { BadgeRarity, BadgeUnlock, RewardSummary } from '../../types/engagement.ts';
import {
  badgeStats,
  challengeFraction,
  challengeProgress,
  challengeStatus,
  indexActivity,
  officialInstances,
  unlockedBadgeIds,
  type ExtraBadgeInputs,
} from '../../utils/engagement.ts';
import { levelInfo } from '../../utils/xp.ts';
import { localDate, weekStartYmd } from '../../utils/tz.ts';
import { ChallengeModel, ChallengeParticipantModel, FriendModel, UserBadgeModel } from '../models/index.ts';
import { loadActivity, loadNutritionIndex } from './activity.ts';
import { addCelebration, announceLevel, awardXp, ensureBackfilled, syncXp, totalXp } from './gamification.ts';
import { notifyLeaderboardMove } from './leaderboard.ts';
import { notify, userTimezone } from './notifications.ts';

export { loadActivity };

/** Creates the day's, week's and month's official challenges (and next week's and month's) if they do not exist yet. Idempotent. */
export async function ensureOfficialChallenges(today: string): Promise<void> {
  const ops = officialInstances(today).map((c) => {
    const { slug, ...rest } = c;
    return {
      updateOne: {
        filter: { slug },
        update: {
          $setOnInsert: { ...rest, slug, kind: 'official', visibility: 'public', participantCount: 0, createdAt: new Date() },
        },
        upsert: true,
      },
    };
  });
  await ChallengeModel.bulkWrite(ops, { ordered: false }).catch((e: any) => {
    if (e?.code !== 11000 && !e?.writeErrors?.every?.((w: any) => w.code === 11000)) throw e;
  });
  // Challenges created before XP and difficulty existed get the same values their template defines today.
  const old = officialInstances(today).filter((c) => c.xp > 0);
  await ChallengeModel.bulkWrite(
    old.map((c) => ({ updateOne: { filter: { slug: c.slug, templateKey: { $exists: false } }, update: { $set: { xp: c.xp, period: c.period, difficulty: c.difficulty, tags: c.tags, templateKey: c.templateKey } } } })),
    { ordered: false },
  ).catch(() => undefined);
}

const RARITY_ORDER: BadgeRarity[] = ['legendary', 'epic', 'rare', 'uncommon', 'common'];

/** Everything outside workouts and cardio that badges measure, loaded once. */
async function extraInputs(userId: string, level: number): Promise<ExtraBadgeInputs> {
  const [nutrition, joined, friends, hosted, parts] = await Promise.all([
    loadNutritionIndex(userId),
    ChallengeParticipantModel.countDocuments({ userId }),
    FriendModel.countDocuments({ userId }),
    ChallengeModel.find({ createdBy: userId, kind: 'custom' }).select('participantCount').lean(),
    ChallengeParticipantModel.find({ userId }).select('challengeId').limit(300).lean(),
  ]);
  const others = parts.length ? await ChallengeModel.countDocuments({ _id: { $in: parts.map((p: any) => p.challengeId) }, kind: 'custom', createdBy: { $ne: userId } }) : 0;
  return {
    nutrition,
    challengesJoined: joined,
    socialChallenges: others,
    hostedGuests: hosted.reduce((m: number, c: any) => Math.max(m, (c.participantCount ?? 1) - 1), 0),
    friends,
    level,
  };
}

/**
 * Unlocks every badge whose measured stat has reached its target and pays each badge's XP once. Level badges depend on XP
 * and XP depends on badges, so it loops until nothing new unlocks (a few passes at most).
 * `quiet` skips celebrations and notifications (used for the first evaluation of an existing account).
 */
export async function evaluateBadges(userId: string, tz: string, opts: { quiet?: boolean } = {}): Promise<BadgeUnlock[]> {
  const unlocked: BadgeUnlock[] = [];
  const { sessions, cardio } = await loadActivity(userId);
  const completed = await ChallengeParticipantModel.countDocuments({ userId, completedAt: { $exists: true } });
  const have = new Set((await UserBadgeModel.find({ userId }).select('badgeId').lean()).map((o: any) => o.badgeId));
  const today = localDate(new Date(), tz);
  for (let pass = 0; pass < 4; pass++) {
    const level = levelInfo(await totalXp(userId)).level;
    const stats = badgeStats(sessions, cardio, completed, tz, await extraInputs(userId, level));
    const fresh = unlockedBadgeIds(stats).filter((id) => !have.has(id));
    // Limited-edition badges are only earned while their window is open; later evaluation can still credit days that fell inside it.
    if (!fresh.length) break;
    const batch: BadgeUnlock[] = [];
    for (const badgeId of fresh) {
      try {
        await UserBadgeModel.create({ userId, badgeId });
      } catch (e: any) {
        if (e?.code === 11000) {
          have.add(badgeId);
          continue;
        }
        throw e;
      }
      have.add(badgeId);
      const def = BADGE_BY_ID.get(badgeId)!;
      batch.push({ badgeId, name: def.name });
      await awardXp(userId, [{ key: `badge:${badgeId}`, source: 'badge', amount: def.xp, label: def.name, date: today }]);
    }
    unlocked.push(...batch);
    if (!opts.quiet && batch.length) await announceBadges(userId, batch);
  }
  return unlocked;
}

function nextInFamily(id: string): string | undefined {
  const d = BADGE_BY_ID.get(id);
  if (!d?.family) return undefined;
  const next = BADGES.find((b) => b.family === d.family && (b.tier ?? 0) === (d.tier ?? 0) + 1);
  return next ? `Next: ${next.name} (${next.requirement.toLowerCase()})` : `${d.familyName} complete`;
}

/** One celebration and one notification per badge, but never a flood: beyond three at once they are summarised. */
async function announceBadges(userId: string, batch: BadgeUnlock[]): Promise<void> {
  const defs = batch.map((b) => BADGE_BY_ID.get(b.badgeId)!).sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity));
  for (const def of defs.slice(0, 3)) {
    await addCelebration(userId, { id: `badge:${def.id}`, type: 'badge', title: def.name, message: def.description, xp: def.xp, badgeId: def.id, rarity: def.rarity, icon: def.icon, next: nextInFamily(def.id) });
  }
  if (defs.length <= 3) {
    for (const def of defs) await notify(userId, { category: 'badge', title: `Badge unlocked: ${def.name}`, body: def.description, link: { tab: 'community', section: 'badges' }, dedupeKey: `badge:${def.id}` });
  } else {
    await notify(userId, { category: 'badge', title: `${defs.length} new badges unlocked`, body: defs.slice(0, 3).map((d) => d.name).join(', ') + ' and more.', link: { tab: 'community', section: 'badges' }, dedupeKey: `badges:${defs.map((d) => d.id).sort().join(',').slice(0, 140)}` });
  }
}

/** Recomputes progress for every active challenge the person joined, pays completion XP once and announces completion. */
export async function refreshChallengeProgress(userId: string, tz: string): Promise<{ completedNow: string[]; xp: number }> {
  const parts = await ChallengeParticipantModel.find({ userId }).sort({ joinedAt: -1 }).limit(200);
  if (!parts.length) return { completedNow: [], xp: 0 };
  const today = localDate(new Date(), tz);
  const challenges = new Map((await ChallengeModel.find({ _id: { $in: parts.map((p) => p.challengeId) } }).lean()).map((c: any) => [String(c._id), c]));
  const [{ sessions, cardio }, nutrition] = await Promise.all([loadActivity(userId), loadNutritionIndex(userId)]);
  const idx = indexActivity(sessions, cardio, tz, nutrition);
  const completedNow: string[] = [];
  let xp = 0;
  for (const p of parts) {
    const c: any = challenges.get(p.challengeId);
    if (!c) continue;
    const status = challengeStatus(c, today);
    // Finished challenges keep their final value; upcoming ones have nothing to measure yet.
    if (status !== 'active') continue;
    const progress = challengeProgress(c, idx, p.joinedDate);
    const fraction = challengeFraction(progress, c.target);
    let changed = progress !== p.progress;
    p.progress = progress;
    const link = { tab: 'community' as const, section: 'challenges', id: String(c._id) };
    if (!p.completedAt && progress >= c.target) {
      p.completedAt = new Date();
      changed = true;
      completedNow.push(c.name);
      const paid = c.xp > 0 ? await awardXp(userId, [{ key: `challenge:${c._id}`, source: 'challenge', amount: c.xp, label: c.name, date: today }]) : [];
      const gained = paid.reduce((n, a) => n + a.amount, 0);
      xp += gained;
      await addCelebration(userId, { id: `challenge:${c._id}`, type: 'challenge', title: c.name, message: `You reached ${c.target} ${c.unit}.`, xp: gained, icon: c.period === 'event' ? 'sparkles' : 'target', next: c.rewardBadgeId ? 'Your limited-edition badge is on its way.' : undefined });
      await notify(userId, { category: 'challenge_complete', title: `Challenge complete: ${c.name}`, body: `You reached ${c.target} ${c.unit}.${gained ? ` +${gained} XP.` : ''}`, link, dedupeKey: `ch-done:${c._id}` });
    } else if (!p.completedAt && c.period !== 'day') {
      const left = c.target - progress;
      if (!p.oneAwayNotified && left > 0 && left <= 1 && fraction >= 0.5 && ['workouts', 'active_days', 'cardio_sessions', 'weeks_with_4_days', 'weeks_with_3_days', 'full_body_workouts'].includes(c.metric)) {
        p.oneAwayNotified = true;
        changed = true;
        const noun = c.metric === 'workouts' ? 'workout' : c.metric === 'active_days' ? 'active day' : c.metric === 'cardio_sessions' ? 'cardio session' : c.metric === 'full_body_workouts' ? 'full-body session' : 'week';
        await notify(userId, { category: 'challenge_update', title: `One ${noun} away: ${c.name}`, body: 'Finish it when you are ready. A rest day is fine too.', link, dedupeKey: `ch-one:${c._id}` });
      } else if (!p.halfNotified && fraction >= 0.5 && c.period !== 'event') {
        p.halfNotified = true;
        changed = true;
        await notify(userId, { category: 'challenge_update', title: `Halfway there: ${c.name}`, body: `${progress} of ${c.target} ${c.unit} done.`, link, dedupeKey: `ch-half:${c._id}` });
      }
    }
    if (changed) await p.save();
  }
  return { completedNow, xp };
}

/** Everything that follows a finished workout or cardio session. Never throws. */
export async function afterActivity(userId: string, kind: 'workout' | 'cardio', info: { title?: string; sessionId: string; prs?: number; summary?: string; weeklyTarget?: number }): Promise<RewardSummary> {
  const empty: RewardSummary = { xpGained: 0, levelBefore: 1, levelAfter: 1, badges: [], challengesCompleted: [] };
  try {
    const tz = await userTimezone(userId);
    await ensureBackfilled(userId, tz);
    const before = await totalXp(userId);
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
    await syncXp(userId, tz);
    const { completedNow } = await refreshChallengeProgress(userId, tz);
    // Runs after challenge progress so a just-completed challenge can unlock its badge.
    const badges = await evaluateBadges(userId, tz);
    const after = await totalXp(userId);
    const levelBefore = levelInfo(before).level;
    const levelAfter = levelInfo(after).level;
    if (levelAfter > levelBefore) await announceLevel(userId, levelAfter);
    await weeklyTargetMilestone(userId, tz, info.weeklyTarget);
    await notifyLeaderboardMove(userId, tz);
    return { xpGained: after - before, levelBefore, levelAfter, badges, challengesCompleted: completedNow };
  } catch (err: any) {
    console.error('afterActivity failed:', String(err?.message ?? err));
    return empty;
  }
}

/** After food is logged: nutrition challenges, the day's XP and any nutrition badges. Never throws. */
export async function afterNutritionLog(userId: string): Promise<void> {
  try {
    const tz = await userTimezone(userId);
    await ensureBackfilled(userId, tz);
    const before = levelInfo(await totalXp(userId)).level;
    await syncXp(userId, tz);
    await refreshChallengeProgress(userId, tz);
    await evaluateBadges(userId, tz);
    const after = levelInfo(await totalXp(userId)).level;
    if (after > before) await announceLevel(userId, after);
  } catch (err: any) {
    console.error('afterNutritionLog failed:', String(err?.message ?? err));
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

/**
 * XP, levels and celebrations. The ledger (XpEvent) is the single source of truth: every award has a unique key per person,
 * so replaying an activity, retrying a request or deleting and re-adding a session can never pay twice. XP is derived from
 * data the server already holds (saved workouts, verified cardio, the food log) and is capped by the rules in utils/xp.ts.
 */
import { BADGE_BY_ID, BADGES } from '../../data/badges.ts';
import type { BadgeCategory, BadgeRarity, Celebration, GamificationSummary, UpcomingReward, XpEventOut } from '../../types/engagement.ts';
import { badgeStats, challengeFraction } from '../../utils/engagement.ts';
import { levelInfo } from '../../utils/xp.ts';
import { XP } from '../../utils/xp.ts';
import { activityAwards, type XpAward } from '../../utils/xpAwards.ts';
import { addDays, localDate, weekStartYmd } from '../../utils/tz.ts';
import { ChallengeModel, ChallengeParticipantModel, FriendModel, UserBadgeModel, UserProgressModel, XpEventModel } from '../models/index.ts';
import { loadActivity, loadNutritionIndex } from './activity.ts';
import { notify } from './notifications.ts';

export async function totalXp(userId: string): Promise<number> {
  const r = await XpEventModel.aggregate([{ $match: { userId } }, { $group: { _id: null, xp: { $sum: '$amount' } } }]);
  return Math.max(0, r[0]?.xp ?? 0); // a total below zero is never shown or used for levels
}

/** Writes each award once. Returns only the awards that were new, so callers know what was really earned. */
export async function awardXp(userId: string, awards: XpAward[]): Promise<XpAward[]> {
  const valid = awards.filter((a) => a.amount > 0 && Number.isFinite(a.amount));
  if (!valid.length) return [];
  const now = new Date();
  try {
    const res = await XpEventModel.bulkWrite(
      valid.map((a) => ({
        updateOne: {
          filter: { userId, key: a.key },
          update: { $setOnInsert: { userId, key: a.key, source: a.source, amount: Math.round(a.amount), label: a.label.slice(0, 120), date: a.date, at: now, ...(a.sessionId ? { sessionId: a.sessionId } : {}) } },
          upsert: true,
        },
      })),
      { ordered: false },
    );
    const created = new Set(Object.keys(res.upsertedIds ?? {}).map(Number));
    return valid.filter((_, i) => created.has(i));
  } catch (e: any) {
    // A concurrent request created some of the same keys first: the unique index kept each to one award. Only the others are ours.
    const errors: any[] = [e?.writeErrors ?? []].flat();
    if (e?.code !== 11000 || errors.some((w) => w.code !== 11000)) throw e;
    const created = new Set(Object.keys(e.upsertedIds ?? e.result?.upsertedIds ?? {}).map(Number));
    return valid.filter((_, i) => created.has(i));
  }
}

/** Awards any XP that recent verified activity has earned and not yet been paid. Safe to call as often as you like. */
export async function syncXp(userId: string, tz: string, opts: { all?: boolean; today?: string } = {}): Promise<XpAward[]> {
  const today = opts.today ?? localDate(new Date(), tz);
  const days = opts.all ? null : XP.windowDays;
  // Load a little more than the window so a week's consistency bonus sees the whole week.
  const since = days === null ? undefined : new Date(Date.now() - (days + 8) * 86_400_000);
  const [{ sessions, cardio }, nutrition, ledger] = await Promise.all([
    loadActivity(userId, since),
    loadNutritionIndex(userId),
    XpEventModel.find({ userId, source: { $in: ['workout', 'pr', 'consistency'] }, sessionId: { $exists: true }, ...(days === null ? {} : { date: { $gte: addDays(today, -(days + 9)) } }) }).select('key source sessionId').lean(),
  ]);
  const paid = new Map(ledger.map((e: any) => [`${e.source}|${e.sessionId}`, e.key as string]));
  return awardXp(userId, activityAwards(sessions, cardio, nutrition, tz, today, days, paid));
}

// ---------- CELEBRATIONS ----------
export async function addCelebration(userId: string, c: Omit<Celebration, 'at'>): Promise<void> {
  await UserProgressModel.updateOne({ _id: userId }, { $setOnInsert: { announcedLevel: 1 } }, { upsert: true }).catch(() => undefined);
  await UserProgressModel.updateOne({ _id: userId, 'unseen.id': { $ne: c.id } }, { $push: { unseen: { $each: [{ ...c, at: new Date().toISOString() }], $slice: -20 } } });
}

export async function takeCelebrations(userId: string, ids?: string[]): Promise<void> {
  if (ids && ids.length) await UserProgressModel.updateOne({ _id: userId }, { $pull: { unseen: { id: { $in: ids } } } });
  else await UserProgressModel.updateOne({ _id: userId }, { $set: { unseen: [] } });
}

export async function unseenOf(userId: string): Promise<Celebration[]> {
  const p: any = await UserProgressModel.findById(userId).select('unseen').lean();
  return (p?.unseen ?? []) as Celebration[];
}

/** Announces a level up exactly once, however many evaluations notice it. */
export async function announceLevel(userId: string, level: number, quiet = false): Promise<boolean> {
  await UserProgressModel.updateOne({ _id: userId }, { $setOnInsert: { announcedLevel: 1 } }, { upsert: true }).catch(() => undefined);
  const r = await UserProgressModel.updateOne({ _id: userId, announcedLevel: { $lt: level } }, { $set: { announcedLevel: level } });
  if (r.modifiedCount !== 1 || quiet) return r.modifiedCount === 1;
  const info = levelInfo(await totalXp(userId));
  await addCelebration(userId, {
    id: `level:${level}`,
    type: 'level',
    title: `Level ${level}`,
    message: `You are now a ${info.title}. XP from real training keeps adding up.`,
    xp: 0,
    level,
    icon: 'level',
    next: info.maxed ? undefined : `${info.nextLevelXp - info.xp} XP to level ${level + 1}`,
  });
  await notify(userId, { category: 'level_up', title: `You reached level ${level}`, body: `${info.title}. ${info.maxed ? 'Top level!' : `${info.nextLevelXp - info.xp} XP to level ${level + 1}.`}`, link: { tab: 'community', section: 'badges' }, dedupeKey: `level:${level}` });
  return true;
}

/** One-time XP backfill from a person's existing verified history so nobody starts at zero. Silent: no celebrations. */
export async function ensureBackfilled(userId: string, tz: string): Promise<void> {
  await UserProgressModel.updateOne({ _id: userId }, { $setOnInsert: { announcedLevel: 1 } }, { upsert: true }).catch(() => undefined);
  const claim = await UserProgressModel.updateOne({ _id: userId, backfilledAt: { $exists: false } }, { $set: { backfilledAt: new Date() } });
  if (claim.modifiedCount !== 1) return;
  try {
    await backfill(userId, tz);
  } catch (err) {
    // Give the claim back, or this person's history would never be paid. Every award has a key, so doing it again pays nothing twice.
    await UserProgressModel.updateOne({ _id: userId }, { $unset: { backfilledAt: 1 } }).catch(() => undefined);
    throw err;
  }
}

async function backfill(userId: string, tz: string): Promise<void> {
  const today = localDate(new Date(), tz);
  await syncXp(userId, tz, { all: true });
  const done: any[] = await ChallengeParticipantModel.find({ userId, completedAt: { $exists: true } }).select('challengeId completedAt').lean();
  if (done.length) {
    const ch = new Map((await ChallengeModel.find({ _id: { $in: done.map((d) => d.challengeId) } }).select('name xp').lean()).map((c: any) => [String(c._id), c]));
    await awardXp(userId, done.flatMap((d) => {
      const c: any = ch.get(d.challengeId);
      return c?.xp > 0 ? [{ key: `challenge:${d.challengeId}`, source: 'challenge' as const, amount: c.xp, label: c.name, date: localDate(d.completedAt, tz) }] : [];
    }));
  }
  const owned: any[] = await UserBadgeModel.find({ userId }).select('badgeId unlockedAt').lean();
  await awardXp(userId, owned.flatMap((o) => {
    const def = BADGE_BY_ID.get(o.badgeId);
    return def ? [{ key: `badge:${def.id}`, source: 'badge' as const, amount: def.xp, label: def.name, date: localDate(o.unlockedAt, tz) }] : [];
  }));
  await UserProgressModel.updateOne({ _id: userId }, { $set: { announcedLevel: levelInfo(await totalXp(userId)).level } });
}

// ---------- SUMMARY ----------
/** The badges someone is closest to, by progress: only ones they have started and not earned. */
export async function nearestBadges(userId: string, tz: string, level: number, limit: number, categories?: BadgeCategory[]): Promise<UpcomingReward[]> {
  const [{ sessions, cardio }, nutrition, friends, owned] = await Promise.all([loadActivity(userId), loadNutritionIndex(userId), FriendModel.countDocuments({ userId }), UserBadgeModel.find({ userId }).select('badgeId').lean()]);
  const have = new Set(owned.map((o: any) => o.badgeId)), stats = badgeStats(sessions, cardio, 0, tz, { nutrition, level, friends });
  return BADGES.filter((b) => !have.has(b.id) && !b.limited && (stats[b.stat] ?? 0) > 0 && (!categories || categories.includes(b.category)))
    .map((b) => ({ b, n: stats[b.stat] ?? 0, f: Math.min(1, (stats[b.stat] ?? 0) / b.target) }))
    .filter((x) => x.f < 1)
    .sort((x, y) => y.f - x.f)
    .slice(0, limit)
    .map(({ b, n, f }) => ({ kind: 'badge', id: b.id, name: b.name, detail: b.requirement, fraction: f, xp: b.xp, progress: Math.floor(n), target: b.target, ...(b.stat.endsWith('Kg') ? { unit: 'kg' } : {}) }));
}

const out = (e: any): XpEventOut => ({ id: String(e._id), source: e.source, amount: e.amount, label: e.label, date: e.date, at: new Date(e.at).toISOString() });

export async function buildSummary(userId: string, tz: string): Promise<GamificationSummary> {
  await ensureBackfilled(userId, tz);
  const today = localDate(new Date(), tz);
  const weekStart = weekStartYmd(today);
  const [total, recent, week, todayRows, owned, joined] = await Promise.all([
    totalXp(userId),
    XpEventModel.find({ userId }).sort({ at: -1 }).limit(8).lean(),
    XpEventModel.aggregate([{ $match: { userId, date: { $gte: weekStart, $lte: addDays(weekStart, 6) }, source: { $nin: ['badge', 'adjustment'] } } }, { $group: { _id: null, xp: { $sum: '$amount' } } }]),
    XpEventModel.aggregate([{ $match: { userId, date: today, source: { $nin: ['badge', 'adjustment'] } } }, { $group: { _id: null, xp: { $sum: '$amount' } } }]),
    UserBadgeModel.find({ userId }).select('badgeId').lean(),
    ChallengeParticipantModel.find({ userId, completedAt: { $exists: false } }).limit(50).lean(),
  ]);
  const level = levelInfo(total);
  const have = new Set(owned.map((o: any) => o.badgeId));
  const upcoming: UpcomingReward[] = [];
  if (!level.maxed) upcoming.push({ kind: 'level', id: `level:${level.level + 1}`, name: `Level ${level.level + 1}`, detail: `${level.nextLevelXp - level.xp} XP to go`, fraction: level.fraction });

  upcoming.push(...(await nearestBadges(userId, tz, level.level, 2)));

  const chIds = joined.map((p: any) => p.challengeId);
  if (chIds.length) {
    const cs: any[] = await ChallengeModel.find({ _id: { $in: chIds }, endDate: { $gte: today }, startDate: { $lte: today } }).lean();
    const parts = new Map(joined.map((p: any) => [p.challengeId, p]));
    const best = cs.map((c) => ({ c, f: challengeFraction(parts.get(String(c._id))?.progress ?? 0, c.target) })).sort((a, b) => b.f - a.f)[0];
    if (best) upcoming.push({ kind: 'challenge', id: String(best.c._id), name: best.c.name, detail: `${parts.get(String(best.c._id))?.progress ?? 0} of ${best.c.target} ${best.c.unit}`, fraction: best.f, xp: best.c.xp || undefined });
  }
  return {
    level,
    weekXp: week[0]?.xp ?? 0,
    todayXp: todayRows[0]?.xp ?? 0,
    recent: recent.map(out),
    upcoming,
    badgesEarned: have.size,
    badgesTotal: BADGES.filter((b) => !b.limited || b.limited.end >= today || have.has(b.id)).length,
    celebrations: await unseenOf(userId),
  };
}

export const rarityRank: Record<BadgeRarity, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };

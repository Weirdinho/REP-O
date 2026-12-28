import { resolveAvatarId } from '../../data/avatars.ts';
import { SCORING_RULES, assignRanks, periodBounds, scorePeriod } from '../../utils/engagement.ts';
import type { LeaderboardBoard, LeaderboardCohort, LeaderboardPeriod, LeaderboardResponse, LeaderboardRow, LeaderboardScope } from '../../types/engagement.ts';
import { isQualifyingWorkout } from '../../utils/engagement.ts';
import { addDays, dayDiff, localDate } from '../../utils/tz.ts';
import {
  CardioSessionModel,
  ChallengeParticipantModel,
  FriendModel,
  LeaderboardProfileModel,
  NotificationPrefModel,
  UserModel,
  WorkoutSessionModel,
  XpEventModel,
} from '../models/index.ts';
import { notify } from './notifications.ts';

const MAX_CANDIDATES = 5000;
export const firstName = (name: string) => (name || 'Athlete').trim().split(/\s+/)[0].slice(0, 24) || 'Athlete';

interface Candidate {
  id: string;
  displayName: string;
  handle?: string;
  avatarUrl?: string;
  avatarId?: string;
  /** Self-declared experience level, used to group people fairly. */
  experience?: string;
}

async function candidates(userId: string, scope: LeaderboardScope): Promise<Candidate[]> {
  let ids: string[] | null = null;
  if (scope === 'friends') {
    ids = [userId, ...(await FriendModel.find({ userId }).select('friendId').lean()).map((f) => f.friendId)];
  }
  const profiles = await LeaderboardProfileModel.find({ optedIn: true, ...(ids ? { _id: { $in: ids } } : {}) }).limit(MAX_CANDIDATES).lean();
  if (!profiles.length) return [];
  const users = await UserModel.find({ _id: { $in: profiles.map((p) => p._id) } }).select('name profile.avatarUrl profile.avatarId profile.experience').lean();
  const byId = new Map(users.map((u: any) => [String(u._id), u]));
  return profiles.map((p: any) => {
    const u = byId.get(String(p._id));
    return {
      id: String(p._id),
      displayName: p.displayName || firstName(u?.name ?? ''),
      experience: u?.profile?.experience ?? 'Beginner',
      ...(p.handle ? { handle: p.handle } : {}),
      ...(p.showAvatar && u?.profile?.avatarUrl ? { avatarUrl: u.profile.avatarUrl as string } : {}),
      ...(p.showAvatar ? { avatarId: resolveAvatarId(u?.profile?.avatarId, String(p._id)) } : {}),
    };
  });
}

/**
 * The weekly/monthly XP board. XP comes only from the ledger, which is capped per day and keyed per activity, and badge
 * bonuses are left out, so volume of logging or one-off unlocks cannot buy a rank. People are grouped by their experience
 * level by default so a beginner is compared with beginners.
 */
async function buildXpLeaderboard(userId: string, tz: string, period: LeaderboardPeriod, scope: LeaderboardScope, cohort: LeaderboardCohort): Promise<LeaderboardResponse> {
  const today = localDate(new Date(), tz);
  const { start, end } = periodBounds(period, today);
  const myProfile = await LeaderboardProfileModel.findById(userId).lean();
  const optedIn = Boolean(myProfile?.optedIn);
  const me = await UserModel.findById(userId).select('profile.experience').lean();
  const myLevel = (me as any)?.profile?.experience ?? 'Beginner';
  const base: LeaderboardResponse = { period, scope, board: 'xp', cohort, cohortLabel: cohort === 'level' ? myLevel : 'Everyone', startDate: start, endDate: end, rows: [], me: null, totalRanked: 0, optedIn, scoring: XP_SCORING };
  let people = await candidates(userId, scope);
  if (cohort === 'level') people = people.filter((p) => (p.experience ?? 'Beginner') === myLevel);
  if (!people.length) return base;
  const ids = people.map((p) => p.id);
  const yesterday = addDays(today, -1);
  const rows: Array<{ _id: { u: string; d: string }; xp: number; training: number }> = await XpEventModel.aggregate([
    { $match: { userId: { $in: ids }, date: { $gte: start, $lte: end }, source: { $nin: ['badge', 'adjustment'] } } },
    { $group: { _id: { u: '$userId', d: '$date' }, xp: { $sum: '$amount' }, training: { $sum: { $cond: [{ $in: ['$source', ['workout', 'cardio']] }, 1, 0] } } } },
  ]);
  const total = new Map<string, number>();
  const prev = new Map<string, number>();
  const active = new Map<string, number>();
  for (const r of rows) {
    total.set(r._id.u, (total.get(r._id.u) ?? 0) + r.xp);
    if (r._id.d <= yesterday) prev.set(r._id.u, (prev.get(r._id.u) ?? 0) + r.xp);
    if (r.training > 0) active.set(r._id.u, (active.get(r._id.u) ?? 0) + 1);
  }
  const scored = people.map((p) => ({ ...p, points: total.get(p.id) ?? 0, prevPoints: prev.get(p.id) ?? 0, activeDays: active.get(p.id) ?? 0 }));
  const order = (a: { points: number; activeDays: number; displayName: string }, b: typeof a) => b.points - a.points || b.activeDays - a.activeDays || a.displayName.localeCompare(b.displayName);
  const ranked = assignRanks(scored.filter((s) => s.points > 0).sort(order));
  const prevRank = new Map(assignRanks(scored.filter((s) => s.prevPoints > 0).map((s) => ({ ...s, points: s.prevPoints })).sort(order)).map((r) => [r.id, r.rank]));
  const elapsed = Math.max(1, dayDiff(start, today < end ? today : end) + 1);
  const toRow = (s: (typeof scored)[number], rank: number): LeaderboardRow => {
    const before = prevRank.get(s.id);
    return {
      rank,
      movement: before ? before - rank : 0,
      displayName: s.displayName,
      ...(s.handle ? { handle: s.handle } : {}),
      ...(s.avatarUrl ? { avatarUrl: s.avatarUrl } : {}),
      ...(s.avatarId ? { avatarId: s.avatarId } : {}),
      points: s.points,
      activeDays: s.activeDays,
      consistency: Math.round((s.activeDays / elapsed) * 100) / 100,
      isMe: s.id === userId,
    };
  };
  const top = ranked.slice(0, 50).map((r) => toRow(r, r.rank));
  let mine: LeaderboardRow | null = null;
  if (optedIn) {
    const r = ranked.find((x) => x.id === userId);
    const self = scored.find((x) => x.id === userId);
    mine = r ? toRow(r, r.rank) : self ? toRow(self, ranked.length + 1) : null;
  }
  return { ...base, rows: top, me: mine, totalRanked: ranked.length };
}

export const XP_SCORING = [
  'Ranked by the XP you earn in the period from workouts, cardio, personal records, weekly consistency, challenges and food logging.',
  'XP is awarded once per day for each kind of activity, so a second workout on the same day or repeating an entry earns nothing more.',
  'Badge bonuses are not ranked, and the board groups people by experience level so beginners are compared with beginners.',
];

export async function buildLeaderboard(userId: string, tz: string, period: LeaderboardPeriod, scope: LeaderboardScope, board: LeaderboardBoard = 'consistency', cohort: LeaderboardCohort = 'level'): Promise<LeaderboardResponse> {
  if (board === 'xp') return buildXpLeaderboard(userId, tz, period, scope, cohort);
  const today = localDate(new Date(), tz);
  const { start, end } = periodBounds(period, today);
  const myProfile = await LeaderboardProfileModel.findById(userId).lean();
  const optedIn = Boolean(myProfile?.optedIn);
  const base: LeaderboardResponse = { period, scope, board: 'consistency', startDate: start, endDate: end, rows: [], me: null, totalRanked: 0, optedIn, scoring: SCORING_RULES };
  const people = await candidates(userId, scope);
  if (!people.length) return base;

  const ids = people.map((p) => p.id);
  const lo = new Date(`${addDays(start, -1)}T00:00:00Z`);
  const hi = new Date(`${addDays(end, 2)}T00:00:00Z`);
  const [sessions, cardio, completions, prefs] = await Promise.all([
    WorkoutSessionModel.find({ userId: { $in: ids }, completedAt: { $gte: lo, $lt: hi } }).select('userId completedAt durationSec totalSets').lean(),
    CardioSessionModel.find({ userId: { $in: ids }, verified: true, date: { $gte: start, $lte: end } }).select('userId date').lean(),
    ChallengeParticipantModel.find({ userId: { $in: ids }, completedAt: { $gte: lo, $lt: hi } }).select('userId completedAt').lean(),
    NotificationPrefModel.find({ _id: { $in: ids } }).select('timezone').lean(),
  ]);
  const tzOf = new Map(prefs.map((p: any) => [String(p._id), p.timezone as string]));
  const days = new Map<string, Set<string>>();
  const done = new Map<string, string[]>();
  const add = (id: string, d: string) => (days.get(id) ?? days.set(id, new Set()).get(id)!).add(d);
  for (const s of sessions as any[]) if (isQualifyingWorkout(s)) add(String(s.userId), localDate(s.completedAt, tzOf.get(String(s.userId)) ?? 'UTC'));
  for (const c of cardio as any[]) add(String(c.userId), c.date);
  for (const c of completions as any[]) {
    const id = String(c.userId);
    (done.get(id) ?? done.set(id, []).get(id)!).push(localDate(c.completedAt, tzOf.get(id) ?? 'UTC'));
  }

  const yesterday = addDays(today, -1);
  const scored = people.map((p) => {
    const d = days.get(p.id) ?? new Set<string>();
    const comps = done.get(p.id) ?? [];
    const now = scorePeriod(d, comps.filter((x) => x >= start && x <= end).length, start, end);
    const before = scorePeriod(d, comps.filter((x) => x >= start && x <= yesterday).length, start, end, yesterday);
    return { ...p, ...now, prevPoints: before.points };
  });
  const order = (a: { points: number; activeDays: number; displayName: string }, b: typeof a) => b.points - a.points || b.activeDays - a.activeDays || a.displayName.localeCompare(b.displayName);
  const active = scored.filter((s) => s.points > 0).sort(order);
  const ranked = assignRanks(active);
  const prevRanked = new Map(assignRanks(scored.filter((s) => s.prevPoints > 0).map((s) => ({ ...s, points: s.prevPoints })).sort((a, b) => b.points - a.points || a.displayName.localeCompare(b.displayName))).map((r) => [r.id, r.rank]));
  const elapsed = Math.max(1, dayDiff(start, today < end ? today : end) + 1);

  const toRow = (s: (typeof ranked)[number] | (typeof scored)[number], rank: number): LeaderboardRow => {
    const prev = prevRanked.get(s.id);
    return {
      rank,
      movement: prev ? prev - rank : 0,
      displayName: s.displayName,
      ...(s.handle ? { handle: s.handle } : {}),
      ...(s.avatarUrl ? { avatarUrl: s.avatarUrl } : {}),
      ...(s.avatarId ? { avatarId: s.avatarId } : {}),
      points: s.points,
      activeDays: s.activeDays,
      consistency: Math.round((s.activeDays / elapsed) * 100) / 100,
      isMe: s.id === userId,
    };
  };
  const rows = ranked.slice(0, 50).map((r) => toRow(r, r.rank));
  let me: LeaderboardRow | null = null;
  if (optedIn) {
    const mine = ranked.find((r) => r.id === userId);
    const self = scored.find((s) => s.id === userId);
    me = mine ? toRow(mine, mine.rank) : self ? toRow(self, ranked.length + 1) : null;
  }
  return { ...base, rows, me, totalRanked: ranked.length };
}

/** Announces entering the top 3 or top 10 of the weekly community board once per week and tier. */
export async function notifyLeaderboardMove(userId: string, tz: string): Promise<void> {
  const profile = await LeaderboardProfileModel.findById(userId).lean();
  if (!profile?.optedIn) return;
  const board = await buildLeaderboard(userId, tz, 'week', 'community');
  if (!board.me || board.me.points === 0 || board.totalRanked < 5) return; // a board of a few people says little
  const tier = board.me.rank <= 3 ? 3 : board.me.rank <= 10 ? 10 : null;
  if (!tier) return;
  const key = board.startDate;
  const best = (profile.notified as Record<string, number> | undefined)?.[key];
  if (best !== undefined && best <= tier) return;
  await LeaderboardProfileModel.updateOne({ _id: userId }, { $set: { [`notified.${key}`]: tier } });
  await notify(userId, { category: 'leaderboard', title: tier === 3 ? 'You are in the weekly top 3' : 'You are in the weekly top 10', body: `Rank ${board.me.rank} of ${board.totalRanked} with ${board.me.points} points this week.`, link: { tab: 'community', section: 'leaderboard' }, dedupeKey: `lb:${key}:${tier}` });
}

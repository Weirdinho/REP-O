import { resolveAvatarId } from '../../data/avatars.ts';
import crypto from 'node:crypto';
import { BADGES, BADGE_BY_ID } from '../../data/badges.ts';
import type { BadgeFamilyProgress, BadgeStatus, Challenge, ChallengeMetric, ChallengeParticipantRow, FriendRow, LeaderboardBoard, LeaderboardCohort, LeaderboardPeriod, LeaderboardProfile, LeaderboardScope, RecommendedChallenge } from '../../types/engagement.ts';
import { badgeStats, challengeFraction, challengeStatus, assignRanks, indexActivity } from '../../utils/engagement.ts';
import { recommend, type RecCandidate, type RecContext } from '../../utils/recommend.ts';
import { levelInfo } from '../../utils/xp.ts';
import { addDays, dayDiff, localDate, localParts } from '../../utils/tz.ts';
import type { AuthedRequest } from '../auth.ts';
import { ChallengeModel, ChallengeParticipantModel, FriendModel, LeaderboardProfileModel, NutritionGoalModel, UserBadgeModel, UserModel, XpEventModel, newId } from '../models/index.ts';
import { MUSCLE_GROUPS } from '../models/shared.ts';
import { evaluateBadges, ensureOfficialChallenges, loadActivity, refreshChallengeProgress } from '../services/engagement.ts';
import { loadNutritionIndex, loadStepDays } from '../services/activity.ts';
import { announceLevel, buildSummary, ensureBackfilled, syncXp, takeCelebrations, totalXp, unseenOf } from '../services/gamification.ts';
import { buildLeaderboard, firstName } from '../services/leaderboard.ts';
import { notify, userTimezone } from '../services/notifications.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';

const METRIC_INFO: Record<ChallengeMetric, { unit: string; max: number; category: Challenge['category'] }> = {
  workouts: { unit: 'workouts', max: 200, category: 'workouts' },
  active_days: { unit: 'days', max: 92, category: 'consistency' },
  streak_days: { unit: 'days', max: 92, category: 'consistency' },
  weeks_with_4_days: { unit: 'weeks', max: 13, category: 'consistency' },
  cardio_sessions: { unit: 'sessions', max: 200, category: 'cardio' },
  cardio_distance_km: { unit: 'km', max: 2000, category: 'cardio' },
  cardio_minutes: { unit: 'min', max: 20000, category: 'cardio' },
  total_reps: { unit: 'reps', max: 50000, category: 'strength' },
  muscle_sets: { unit: 'sets', max: 1000, category: 'muscle' },
  volume_kg: { unit: 'kg', max: 2_000_000, category: 'volume' },
  pr_count: { unit: 'PRs', max: 200, category: 'strength' },
  weight_increases: { unit: 'exercises', max: 50, category: 'strength' },
  weeks_with_3_days: { unit: 'weeks', max: 13, category: 'consistency' },
  nutrition_days: { unit: 'days', max: 92, category: 'nutrition' },
  protein_days: { unit: 'days', max: 92, category: 'nutrition' },
  full_body_workouts: { unit: 'sessions', max: 100, category: 'workouts' },
  working_sets: { unit: 'sets', max: 2000, category: 'strength' },
  distinct_exercises: { unit: 'exercises', max: 50, category: 'workouts' },
  mobility_sessions: { unit: 'sessions', max: 100, category: 'mobility' },
  mobility_minutes: { unit: 'min', max: 3000, category: 'mobility' },
  mobility_days: { unit: 'days', max: 92, category: 'mobility' },
  mobility_streak_days: { unit: 'days', max: 92, category: 'mobility' },
  steps_total: { unit: 'steps', max: 3_000_000, category: 'steps' },
  steps_best_day: { unit: 'steps', max: 100_000, category: 'steps' },
  steps_goal_days: { unit: 'days', max: 92, category: 'steps' },
  steps_goal_streak: { unit: 'days', max: 92, category: 'steps' },
};
/** Metrics people can pick when hosting their own challenge. The rest exist for official challenges. */
const CUSTOM_METRICS: ChallengeMetric[] = ['workouts', 'active_days', 'streak_days', 'weeks_with_4_days', 'cardio_sessions', 'cardio_distance_km', 'cardio_minutes', 'total_reps', 'muscle_sets'];

/** Most challenges one person can be working on at once, so nobody is buried. Daily ones are counted separately. */
const MAX_ACTIVE_JOINED = 6;
const MAX_ACTIVE_DAILY = 3;

let ensuredFor = '';
async function ensureOfficial(today: string) {
  if (ensuredFor === today) return;
  await ensureOfficialChallenges(today);
  ensuredFor = today;
}

function daysLeftOf(c: { startDate: string; endDate: string }, today: string): number | null {
  if (today < c.startDate) return null;
  return today > c.endDate ? 0 : dayDiff(today, c.endDate) + 1;
}

function challengeOut(c: any, userId: string, today: string, part?: any, communityTotal?: number): Challenge {
  const mine = String(c.createdBy ?? '') === userId;
  return {
    id: String(c._id),
    name: c.name,
    description: c.description,
    category: c.category,
    metric: c.metric,
    unit: c.unit,
    target: c.target,
    ...(c.muscleGroup ? { muscleGroup: c.muscleGroup } : {}),
    startDate: c.startDate,
    endDate: c.endDate,
    kind: c.kind,
    visibility: c.visibility,
    ...(mine && c.inviteCode ? { inviteCode: c.inviteCode } : {}),
    points: c.points,
    xp: c.xp ?? 0,
    period: c.period ?? 'custom',
    difficulty: c.difficulty ?? 'intermediate',
    daysLeft: daysLeftOf(c, today),
    tags: c.tags ?? [],
    ...(communityTotal !== undefined ? { communityTotal } : {}),
    ...(c.rewardBadgeId && BADGE_BY_ID.get(c.rewardBadgeId) ? { rewardBadgeName: BADGE_BY_ID.get(c.rewardBadgeId)!.name } : {}),
    participantCount: c.participantCount,
    status: challengeStatus(c, today),
    createdByMe: mine,
    ...(part
      ? {
          me: {
            joinedAt: new Date(part.joinedAt).toISOString(),
            progress: part.progress,
            fraction: challengeFraction(part.progress, c.target),
            completed: Boolean(part.completedAt),
            ...(part.completedAt ? { completedAt: new Date(part.completedAt).toISOString() } : {}),
          },
        }
      : {}),
  };
}

const canSee = (c: any, userId: string, joined: boolean) =>
  c.visibility === 'public' || String(c.createdBy) === userId || joined || (c.invitedUserIds ?? []).includes(userId);

export const listChallenges = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const tz = await userTimezone(user.id);
  const today = localDate(new Date(), tz);
  await ensureOfficial(today);
  await refreshChallengeProgress(user.id, tz);
  const parts = await ChallengeParticipantModel.find({ userId: user.id }).sort({ joinedAt: -1 }).limit(300).lean();
  const joined = new Map(parts.map((p) => [p.challengeId, p]));
  const status = String(req.query.status ?? 'active');
  const recent = addDays(today, -60);
  const docs = await ChallengeModel.find({
    $or: [
      { visibility: 'public', endDate: { $gte: recent } },
      { createdBy: user.id },
      { _id: { $in: [...joined.keys()] } },
      { invitedUserIds: user.id },
    ],
  }).sort({ endDate: 1, createdAt: -1 }).limit(200).lean();
  const hasGoal = Boolean(await NutritionGoalModel.exists({ _id: user.id }));
  // Step challenges stay hidden until the person has allowed it AND real platform step data exists.
  const stepsOn = (await loadStepDays(user.id)).days.length > 0;
  const out = docs
    .filter((c) => canSee(c, user.id, joined.has(String(c._id))))
    // Protein challenges cannot be measured without targets, so they only appear once the person has set them.
    .filter((c: any) => hasGoal || joined.has(String(c._id)) || !(c.tags ?? []).includes('needs-nutrition-goal'))
    .filter((c: any) => stepsOn || joined.has(String(c._id)) || !(c.tags ?? []).includes('needs-steps'))
    .map((c) => challengeOut(c, user.id, today, joined.get(String(c._id))))
    .filter((c) => (status === 'mine' ? Boolean(c.me) || c.createdByMe : c.status === status));
  res.json({ challenges: out });
});

export const getChallenge = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const c: any = await ChallengeModel.findById(String(req.params.id)).lean();
  const mine = c ? await ChallengeParticipantModel.findOne({ challengeId: String(c._id), userId: user.id }).lean() : null;
  if (!c || !canSee(c, user.id, Boolean(mine))) throw new HttpError(404, 'That challenge could not be found.');
  const tz = await userTimezone(user.id);
  if (mine) await refreshChallengeProgress(user.id, tz);
  const fresh = mine ? await ChallengeParticipantModel.findOne({ challengeId: String(c._id), userId: user.id }).lean() : null;
  const top = await ChallengeParticipantModel.find({ challengeId: String(c._id) }).sort({ progress: -1, completedAt: 1, joinedAt: 1 }).limit(25).lean();
  const ids = top.map((p) => p.userId);
  const [profiles, users] = await Promise.all([
    LeaderboardProfileModel.find({ _id: { $in: ids }, optedIn: true }).lean(),
    UserModel.find({ _id: { $in: ids } }).select('name profile.avatarUrl profile.avatarId').lean(),
  ]);
  const prof = new Map(profiles.map((p: any) => [String(p._id), p]));
  const usr = new Map(users.map((u: any) => [String(u._id), u]));
  const ranked = assignRanks(top.map((p) => ({ ...p, points: p.progress })));
  const participants: ChallengeParticipantRow[] = ranked.map((p) => {
    const pr: any = prof.get(p.userId);
    const isMe = p.userId === user.id;
    const u: any = usr.get(p.userId);
    return {
      rank: p.rank,
      displayName: pr ? pr.displayName || firstName(u?.name ?? '') : isMe ? firstName(u?.name ?? 'You') : 'Member',
      ...(pr?.showAvatar && u?.profile?.avatarUrl ? { avatarUrl: u.profile.avatarUrl } : {}),
      ...(pr?.showAvatar || isMe ? { avatarId: resolveAvatarId(u?.profile?.avatarId, p.userId) } : {}),
      progress: p.progress,
      fraction: challengeFraction(p.progress, c.target),
      completed: Boolean(p.completedAt),
      isMe,
    };
  });
  let communityTotal: number | undefined;
  if ((c.tags ?? []).includes('community')) {
    const agg = await ChallengeParticipantModel.aggregate([{ $match: { challengeId: String(c._id) } }, { $group: { _id: null, total: { $sum: '$progress' } } }]);
    communityTotal = agg[0]?.total ?? 0;
  }
  res.json({ challenge: challengeOut(c, user.id, localDate(new Date(), tz), fresh, communityTotal), participants });
});

/** Keeps the list of things a person is chasing short enough to stay motivating. */
async function assertRoomToJoin(userId: string, c: any, today: string): Promise<void> {
  const mine = await ChallengeParticipantModel.find({ userId, completedAt: { $exists: false } }).select('challengeId').limit(200).lean();
  if (!mine.length) return;
  const open = await ChallengeModel.find({ _id: { $in: mine.map((m: any) => m.challengeId) }, endDate: { $gte: today } }).select('period').lean();
  const daily = open.filter((o: any) => o.period === 'day').length;
  const rest = open.length - daily;
  if (c.period === 'day' && daily >= MAX_ACTIVE_DAILY) throw new HttpError(400, `You already have ${MAX_ACTIVE_DAILY} daily challenges going. Finish one first.`);
  if (c.period !== 'day' && rest >= MAX_ACTIVE_JOINED) throw new HttpError(400, `You are already working on ${MAX_ACTIVE_JOINED} challenges. Finish or leave one before joining another, so each one gets your attention.`);
}

async function joinChallenge(req: AuthedRequest, c: any, inviteCode?: string) {
  const user = req.authUser!;
  const tz = await userTimezone(user.id);
  const today = localDate(new Date(), tz);
  if (challengeStatus(c, today) === 'ended') throw new HttpError(400, 'That challenge has already ended.');
  const id = String(c._id);
  if (c.visibility === 'private' && String(c.createdBy) !== user.id && !(c.invitedUserIds ?? []).includes(user.id) && (!inviteCode || inviteCode !== c.inviteCode)) {
    throw new HttpError(403, 'This challenge is private. Ask the host for the invite code.');
  }
  await assertRoomToJoin(user.id, c, today);
  try {
    await ChallengeParticipantModel.create({ challengeId: id, userId: user.id, joinedDate: today });
  } catch (e: any) {
    if (e?.code === 11000) throw new HttpError(409, 'You have already joined this challenge.');
    throw e;
  }
  await ChallengeModel.updateOne({ _id: id }, { $inc: { participantCount: 1 } });
  await refreshChallengeProgress(user.id, tz);
  const fresh: any = await ChallengeModel.findById(id).lean();
  const part = await ChallengeParticipantModel.findOne({ challengeId: id, userId: user.id }).lean();
  return challengeOut(fresh, user.id, today, part);
}

export const join = route(async (req: AuthedRequest, res) => {
  const c: any = await ChallengeModel.findById(String(req.params.id)).lean();
  if (!c) throw new HttpError(404, 'That challenge could not be found.');
  res.status(201).json({ challenge: await joinChallenge(req, c, text(req.body?.inviteCode, 12).toUpperCase()) });
});

export const joinByCode = route(async (req: AuthedRequest, res) => {
  const code = text(req.body?.code, 12).toUpperCase();
  const c: any = code ? await ChallengeModel.findOne({ inviteCode: code }).lean() : null;
  if (!c) throw new HttpError(404, 'No challenge uses that invite code.');
  res.status(201).json({ challenge: await joinChallenge(req, c, code) });
});

export const leave = route(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const part = await ChallengeParticipantModel.findOne({ challengeId: id, userId: req.authUser!.id });
  if (!part) throw new HttpError(404, 'You have not joined this challenge.');
  if (part.completedAt) throw new HttpError(400, 'A completed challenge stays on your record.');
  await part.deleteOne();
  await ChallengeModel.updateOne({ _id: id, participantCount: { $gt: 0 } }, { $inc: { participantCount: -1 } });
  res.json({ ok: true });
});

export const createChallenge = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const b = req.body ?? {};
  const name = text(b.name, 60);
  if (name.length < 3) throw new HttpError(400, 'Give the challenge a name of at least 3 characters.');
  const metric = oneOf(b.metric, CUSTOM_METRICS, 'metric');
  const info = METRIC_INFO[metric];
  const target = numberInRange(b.target, 1, info.max, 'Target');
  const muscleGroup = metric === 'muscle_sets' ? oneOf(b.muscleGroup, MUSCLE_GROUPS, 'muscle group') : undefined;
  const tz = await userTimezone(user.id);
  const today = localDate(new Date(), tz);
  const startDate = String(b.startDate ?? today);
  const endDate = String(b.endDate ?? '');
  const okDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  if (!okDate(startDate) || !okDate(endDate)) throw new HttpError(400, 'Choose valid start and end dates.');
  if (startDate < today) throw new HttpError(400, 'A challenge cannot start in the past.');
  if (endDate < startDate) throw new HttpError(400, 'The end date must be on or after the start date.');
  if (startDate > addDays(today, 60)) throw new HttpError(400, 'Start the challenge within the next 60 days.');
  if ((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 > 92) throw new HttpError(400, 'A challenge can run for at most 92 days.');
  if ((await ChallengeModel.countDocuments({ createdBy: user.id, endDate: { $gte: today } })) >= 10) throw new HttpError(400, 'You can host up to 10 open challenges at a time.');
  const visibility = oneOf(b.visibility ?? 'public', ['public', 'private'] as const, 'visibility');
  const doc = await ChallengeModel.create({
    name,
    description: text(b.description, 300),
    category: info.category,
    metric,
    unit: info.unit,
    target,
    ...(muscleGroup ? { muscleGroup } : {}),
    startDate,
    endDate,
    kind: 'custom',
    visibility,
    ...(visibility === 'private' ? { inviteCode: crypto.randomBytes(5).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x').slice(0, 8).toUpperCase() } : {}),
    createdBy: user.id,
    points: 10,
  });
  const challenge = await joinChallenge(req, doc.toObject(), doc.inviteCode ?? undefined);
  res.status(201).json({ challenge });
});

export const inviteFriend = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const id = String(req.params.id);
  const part = await ChallengeParticipantModel.exists({ challengeId: id, userId: user.id });
  const c: any = await ChallengeModel.findById(id).lean();
  if (!c || !part) throw new HttpError(404, 'Join the challenge before inviting friends.');
  const handle = text(req.body?.handle, 20).toLowerCase();
  const target: any = await LeaderboardProfileModel.findOne({ handle, optedIn: true }).lean();
  if (!target || String(target._id) === user.id) throw new HttpError(404, 'No friend found with that handle.');
  if (!(await FriendModel.exists({ userId: user.id, friendId: String(target._id) }))) throw new HttpError(400, 'Add them as a friend first.');
  if (challengeStatus(c, localDate(new Date(), await userTimezone(user.id))) === 'ended') throw new HttpError(400, 'That challenge has ended.');
  await ChallengeModel.updateOne({ _id: id }, { $addToSet: { invitedUserIds: String(target._id) } });
  const mine: any = await LeaderboardProfileModel.findById(user.id).lean();
  await notify(String(target._id), { category: 'challenge_invite', title: `${mine?.displayName || firstName(user.name)} invited you to a challenge`, body: c.name, link: { tab: 'community', section: 'challenges', id }, dedupeKey: `invite:${id}:${user.id}` });
  res.json({ ok: true });
});

// ---------- BADGES ----------
async function badgeStatuses(userId: string, tz: string) {
  const owned = await UserBadgeModel.find({ userId }).lean();
  const [{ sessions, cardio }, completed, nutrition, level, friends, parts] = await Promise.all([
    loadActivity(userId),
    ChallengeParticipantModel.countDocuments({ userId, completedAt: { $exists: true } }),
    loadNutritionIndex(userId),
    totalXp(userId).then((x) => levelInfo(x).level),
    FriendModel.countDocuments({ userId }),
    ChallengeParticipantModel.find({ userId }).select('challengeId').limit(300).lean(),
  ]);
  const hosted: any[] = await ChallengeModel.find({ createdBy: userId, kind: 'custom' }).select('participantCount').lean();
  const social = parts.length ? await ChallengeModel.countDocuments({ _id: { $in: parts.map((p: any) => p.challengeId) }, kind: 'custom', createdBy: { $ne: userId } }) : 0;
  const stats = badgeStats(sessions, cardio, completed, tz, {
    nutrition,
    level,
    friends,
    challengesJoined: parts.length,
    socialChallenges: social,
    hostedGuests: hosted.reduce((m, c) => Math.max(m, (c.participantCount ?? 1) - 1), 0),
  });
  const today = localDate(new Date(), tz);
  const at = new Map(owned.map((o) => [o.badgeId, o.unlockedAt]));
  const badges: BadgeStatus[] = BADGES.map((definition) => ({
    definition,
    unlocked: at.has(definition.id),
    ...(at.has(definition.id) ? { unlockedAt: new Date(at.get(definition.id)!).toISOString() } : {}),
    progress: Math.min(definition.target, stats[definition.stat] ?? 0),
    ...(definition.limited && definition.limited.end < today && !at.has(definition.id) ? { missed: true } : {}),
  }));
  return { badges, stats };
}

function familyProgress(badges: BadgeStatus[]): BadgeFamilyProgress[] {
  const fams = new Map<string, BadgeStatus[]>();
  for (const b of badges) if (b.definition.family) (fams.get(b.definition.family) ?? fams.set(b.definition.family, []).get(b.definition.family)!).push(b);
  return [...fams.entries()].map(([family, list]) => {
    const tiers = [...list].sort((a, b) => (a.definition.tier ?? 0) - (b.definition.tier ?? 0));
    const next = tiers.find((t) => !t.unlocked);
    return {
      family,
      familyName: tiers[0].definition.familyName ?? family,
      category: tiers[0].definition.category,
      tiers: tiers.length,
      earnedTiers: tiers.filter((t) => t.unlocked).length,
      next: next ? { id: next.definition.id, name: next.definition.name, tier: next.definition.tier ?? 1, progress: next.progress, target: next.definition.target } : null,
    };
  });
}

export const getBadges = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const tz = await userTimezone(user.id);
  await ensureBackfilled(user.id, tz);
  await evaluateBadges(user.id, tz, { quiet: false });
  const { badges } = await badgeStatuses(user.id, tz);
  // Limited badges whose window closed unearned stay visible as "missed" but do not count toward the total.
  const countable = badges.filter((b) => !b.missed);
  res.json({ badges, families: familyProgress(badges), unlockedCount: badges.filter((b) => b.unlocked).length, total: countable.length });
});

export const getMyBadges = route(async (req: AuthedRequest, res) => {
  const owned = await UserBadgeModel.find({ userId: req.authUser!.id }).sort({ unlockedAt: -1 }).lean();
  const defs = new Map(BADGES.map((b) => [b.id, b]));
  res.json({ badges: owned.filter((o) => defs.has(o.badgeId)).map((o) => ({ definition: defs.get(o.badgeId)!, unlocked: true, unlockedAt: new Date(o.unlockedAt).toISOString(), progress: defs.get(o.badgeId)!.target })) });
});

// ---------- XP, LEVELS, RECOMMENDATIONS ----------
export const getGamification = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const tz = await userTimezone(user.id);
  // Pay anything recent activity has earned that a save-time hook might have missed (an offline-synced session, say).
  await ensureBackfilled(user.id, tz);
  const before = levelInfo(await totalXp(user.id)).level;
  await syncXp(user.id, tz);
  const after = levelInfo(await totalXp(user.id)).level;
  if (after > before) await announceLevel(user.id, after);
  res.json(await buildSummary(user.id, tz));
});

export const getXpHistory = route(async (req: AuthedRequest, res) => {
  const limit = Math.min(60, Math.max(1, Math.floor(Number(req.query.limit)) || 30));
  const q: Record<string, unknown> = { userId: req.authUser!.id };
  if (typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before))) q.at = { $lt: new Date(req.query.before) };
  const rows: any[] = await XpEventModel.find(q).sort({ at: -1 }).limit(limit + 1).lean();
  const page = rows.slice(0, limit).map((e) => ({ id: String(e._id), source: e.source, amount: e.amount, label: e.label, date: e.date, at: new Date(e.at).toISOString() }));
  res.json({ events: page, nextBefore: rows.length > limit ? page[page.length - 1].at : null });
});

export const listCelebrations = route(async (req: AuthedRequest, res) => {
  res.json({ celebrations: await unseenOf(req.authUser!.id) });
});

export const acknowledgeCelebrations = route(async (req: AuthedRequest, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === 'string').slice(0, 20) : undefined;
  await takeCelebrations(req.authUser!.id, ids);
  res.json({ ok: true });
});

export const getRecommended = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const tz = await userTimezone(user.id);
  const today = localDate(new Date(), tz);
  await ensureOfficial(today);
  const [{ sessions, cardio }, nutrition, goal, parts] = await Promise.all([
    loadActivity(user.id),
    loadNutritionIndex(user.id),
    NutritionGoalModel.exists({ _id: user.id }),
    ChallengeParticipantModel.find({ userId: user.id }).select('challengeId').lean(),
  ]);
  const idx = indexActivity(sessions, cardio, tz, nutrition);
  const weeks4 = addDays(today, -27);
  const last = [...idx.days].sort().pop() ?? null;
  const ctx: RecContext = {
    experience: user.profile.experience,
    goal: user.profile.goal,
    totalWorkouts: idx.workouts.length,
    avgWeekly: idx.workouts.filter((w) => w.date >= weeks4).length / 4,
    daysSinceActive: last ? dayDiff(last, today) : null,
    hasNutritionGoal: Boolean(goal),
    hasSteps: (nutrition.steps ?? []).length > 0,
    recentLoggedDays: [...nutrition.logged].filter((d) => d >= addDays(today, -13)).length,
  };
  const joined = new Set(parts.map((p: any) => p.challengeId));
  const docs: any[] = await ChallengeModel.find({ visibility: 'public', kind: 'official', endDate: { $gte: today }, startDate: { $lte: addDays(today, 14) } }).limit(120).lean();
  const candidates: RecCandidate[] = docs
    .filter((c) => !joined.has(String(c._id)))
    .map((c) => ({ id: String(c._id), name: c.name, period: c.period ?? 'custom', difficulty: c.difficulty ?? 'intermediate', category: c.category, metric: c.metric, target: c.target, tags: c.tags ?? [], startDate: c.startDate, endDate: c.endDate }));
  const picks = recommend(candidates, ctx, 3);
  const byId = new Map(docs.map((c) => [String(c._id), c]));
  const recommended: RecommendedChallenge[] = picks.map((p) => ({ challenge: challengeOut(byId.get(p.id), user.id, today), reason: p.reason }));
  res.json({ recommended });
});

// ---------- LEADERBOARD ----------
export const getLeaderboard = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const period = oneOf(req.query.period ?? 'week', ['week', 'month'] as const, 'period') as LeaderboardPeriod;
  const scope = oneOf(req.query.scope ?? 'community', ['community', 'friends'] as const, 'scope') as LeaderboardScope;
  const board = oneOf(req.query.board ?? 'xp', ['xp', 'consistency'] as const, 'board') as LeaderboardBoard;
  const cohort = oneOf(req.query.cohort ?? 'level', ['level', 'all'] as const, 'cohort') as LeaderboardCohort;
  res.json(await buildLeaderboard(user.id, await userTimezone(user.id), period, scope, board, cohort));
});

const profileOut = (doc: any, name: string): LeaderboardProfile => ({
  optedIn: Boolean(doc?.optedIn),
  displayName: doc?.displayName || firstName(name),
  ...(doc?.handle ? { handle: doc.handle } : {}),
  showAvatar: Boolean(doc?.showAvatar),
});

export const getLeaderboardProfile = route(async (req: AuthedRequest, res) => {
  res.json({ profile: profileOut(await LeaderboardProfileModel.findById(req.authUser!.id).lean(), req.authUser!.name) });
});

export const saveLeaderboardProfile = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const b = req.body ?? {};
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  if (b.optedIn !== undefined) set.optedIn = Boolean(b.optedIn);
  if (b.showAvatar !== undefined) set.showAvatar = Boolean(b.showAvatar);
  if (b.displayName !== undefined) {
    const n = text(b.displayName, 24).replace(/\s+/g, ' ');
    if (n && (n.length < 2 || /@|:\/\/|www\./i.test(n))) throw new HttpError(400, 'Choose a display name of 2 to 24 characters without email addresses or links.');
    set.displayName = n;
  }
  if (b.handle !== undefined) {
    const h = text(b.handle, 20).toLowerCase();
    if (!h) unset.handle = 1;
    else if (!/^[a-z0-9_]{3,20}$/.test(h)) throw new HttpError(400, 'A handle is 3 to 20 characters: letters, numbers and underscores.');
    else set.handle = h;
  }
  const update: Record<string, unknown> = {};
  if (Object.keys(set).length) update.$set = set;
  if (Object.keys(unset).length) update.$unset = unset;
  try {
    if (Object.keys(update).length) await LeaderboardProfileModel.updateOne({ _id: user.id }, update, { upsert: true });
  } catch (e: any) {
    if (e?.code === 11000) throw new HttpError(409, 'That handle is taken. Try another.');
    throw e;
  }
  res.json({ profile: profileOut(await LeaderboardProfileModel.findById(user.id).lean(), user.name) });
});

export const listFriends = route(async (req: AuthedRequest, res) => {
  const rel = await FriendModel.find({ userId: req.authUser!.id }).sort({ createdAt: -1 }).lean();
  const profiles = await LeaderboardProfileModel.find({ _id: { $in: rel.map((r) => r.friendId) }, optedIn: true, handle: { $exists: true } }).lean();
  const users = new Map((await UserModel.find({ _id: { $in: profiles.map((p) => p._id) } }).select('name profile.avatarUrl profile.avatarId').lean()).map((u: any) => [String(u._id), u]));
  const friends: FriendRow[] = profiles.map((p: any) => ({
    handle: p.handle,
    displayName: p.displayName || firstName(users.get(String(p._id))?.name ?? ''),
    ...(p.showAvatar && users.get(String(p._id))?.profile?.avatarUrl ? { avatarUrl: users.get(String(p._id)).profile.avatarUrl } : {}),
    ...(p.showAvatar ? { avatarId: resolveAvatarId(users.get(String(p._id))?.profile?.avatarId, String(p._id)) } : {}),
  }));
  res.json({ friends });
});

export const addFriend = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const handle = text(req.body?.handle, 20).toLowerCase().replace(/^@/, '');
  const target: any = handle ? await LeaderboardProfileModel.findOne({ handle, optedIn: true }).lean() : null;
  if (!target) throw new HttpError(404, 'No public profile uses that handle. People appear only after they opt in to the leaderboard.');
  if (String(target._id) === user.id) throw new HttpError(400, 'That is your own handle.');
  if ((await FriendModel.countDocuments({ userId: user.id })) >= 100) throw new HttpError(400, 'You can follow up to 100 friends.');
  await FriendModel.updateOne({ userId: user.id, friendId: String(target._id) }, { $setOnInsert: { _id: newId('fr'), createdAt: new Date() } }, { upsert: true });
  res.status(201).json({ ok: true });
});

export const removeFriend = route(async (req: AuthedRequest, res) => {
  const target: any = await LeaderboardProfileModel.findOne({ handle: text(req.params.handle, 20).toLowerCase() }).lean();
  if (target) await FriendModel.deleteOne({ userId: req.authUser!.id, friendId: String(target._id) });
  res.json({ ok: true });
});

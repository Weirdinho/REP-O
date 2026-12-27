import { resolveAvatarId } from '../../data/avatars.ts';
import crypto from 'node:crypto';
import { BADGES } from '../../data/badges.ts';
import type { BadgeStatus, Challenge, ChallengeMetric, ChallengeParticipantRow, FriendRow, LeaderboardPeriod, LeaderboardProfile, LeaderboardScope } from '../../types/engagement.ts';
import { badgeStats, challengeFraction, challengeStatus, indexActivity, assignRanks } from '../../utils/engagement.ts';
import { addDays, localDate } from '../../utils/tz.ts';
import type { AuthedRequest } from '../auth.ts';
import { ChallengeModel, ChallengeParticipantModel, FriendModel, LeaderboardProfileModel, UserBadgeModel, UserModel, newId } from '../models/index.ts';
import { MUSCLE_GROUPS } from '../models/shared.ts';
import { evaluateBadges, ensureOfficialChallenges, loadActivity, refreshChallengeProgress } from '../services/engagement.ts';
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
};

let ensuredFor = '';
async function ensureOfficial(today: string) {
  if (ensuredFor === today) return;
  await ensureOfficialChallenges(today);
  ensuredFor = today;
}

function challengeOut(c: any, userId: string, today: string, part?: any): Challenge {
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
  const out = docs
    .filter((c) => canSee(c, user.id, joined.has(String(c._id))))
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
  res.json({ challenge: challengeOut(c, user.id, localDate(new Date(), tz), fresh), participants });
});

async function joinChallenge(req: AuthedRequest, c: any, inviteCode?: string) {
  const user = req.authUser!;
  const tz = await userTimezone(user.id);
  const today = localDate(new Date(), tz);
  if (challengeStatus(c, today) === 'ended') throw new HttpError(400, 'That challenge has already ended.');
  const id = String(c._id);
  if (c.visibility === 'private' && String(c.createdBy) !== user.id && !(c.invitedUserIds ?? []).includes(user.id) && (!inviteCode || inviteCode !== c.inviteCode)) {
    throw new HttpError(403, 'This challenge is private. Ask the host for the invite code.');
  }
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
  const metric = oneOf(b.metric, Object.keys(METRIC_INFO) as ChallengeMetric[], 'metric');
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
export const getBadges = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const tz = await userTimezone(user.id);
  await evaluateBadges(user.id, tz);
  const [owned, { sessions, cardio }, completed] = await Promise.all([
    UserBadgeModel.find({ userId: user.id }).lean(),
    loadActivity(user.id),
    ChallengeParticipantModel.countDocuments({ userId: user.id, completedAt: { $exists: true } }),
  ]);
  const stats = badgeStats(sessions, cardio, completed, tz);
  void indexActivity;
  const at = new Map(owned.map((o) => [o.badgeId, o.unlockedAt]));
  const badges: BadgeStatus[] = BADGES.map((definition) => ({
    definition,
    unlocked: at.has(definition.id),
    ...(at.has(definition.id) ? { unlockedAt: new Date(at.get(definition.id)!).toISOString() } : {}),
    progress: Math.min(definition.target, stats[definition.stat]),
  }));
  res.json({ badges, unlockedCount: badges.filter((b) => b.unlocked).length, total: badges.length });
});

export const getMyBadges = route(async (req: AuthedRequest, res) => {
  const owned = await UserBadgeModel.find({ userId: req.authUser!.id }).sort({ unlockedAt: -1 }).lean();
  const defs = new Map(BADGES.map((b) => [b.id, b]));
  res.json({ badges: owned.filter((o) => defs.has(o.badgeId)).map((o) => ({ definition: defs.get(o.badgeId)!, unlocked: true, unlockedAt: new Date(o.unlockedAt).toISOString(), progress: defs.get(o.badgeId)!.target })) });
});

// ---------- LEADERBOARD ----------
export const getLeaderboard = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const period = oneOf(req.query.period ?? 'week', ['week', 'month'] as const, 'period') as LeaderboardPeriod;
  const scope = oneOf(req.query.scope ?? 'community', ['community', 'friends'] as const, 'scope') as LeaderboardScope;
  res.json(await buildLeaderboard(user.id, await userTimezone(user.id), period, scope));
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

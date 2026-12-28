import { DUEL_FORMAT_BY_ID, DUEL_INVITE_DAYS, DUEL_MAX_ACTIVE, DUEL_MAX_DAYS, DUEL_MAX_PENDING_SENT, DUEL_MIN_DAYS, DUEL_XP, type DuelFormat } from '../../data/duelFormats.ts';
import type { DuelOut, DuelPerson, DuelScoreOut, DuelsResponse } from '../../types/engagement.ts';
import { BASELINE_DAYS, decideWinner, eligibility, remainingDays, scoreDuel, windowEnd, type DuelBaseline, type DuelWindow } from '../../utils/duel.ts';
import { isQualifyingWorkout } from '../../utils/engagement.ts';
import { addDays, localDate } from '../../utils/tz.ts';
import { DuelModel, FriendModel, LeaderboardProfileModel, UserModel, XpEventModel, newId } from '../models/index.ts';
import { resolveAvatarId } from '../../data/avatars.ts';
import { HttpError } from '../utils/http.ts';
import { loadActivity } from './activity.ts';
import { awardXp } from './gamification.ts';
import { notify, userTimezone } from './notifications.ts';

const pairKey = (a: string, b: string) => [a, b].sort().join('|');
const firstName = (n: string) => n.trim().split(/\s+/)[0] || 'Friend';

async function person(userId: string, forFriend: boolean): Promise<DuelPerson & { id: string }> {
  const [profile, user] = await Promise.all([LeaderboardProfileModel.findById(userId).lean() as Promise<any>, UserModel.findById(userId).select('name profile.avatarUrl profile.avatarId').lean() as Promise<any>]);
  const showAvatar = !forFriend || profile?.showAvatar;
  return {
    id: userId,
    displayName: profile?.displayName || firstName(user?.name ?? ''),
    ...(profile?.handle ? { handle: profile.handle } : {}),
    ...(showAvatar && user?.profile?.avatarUrl ? { avatarUrl: user.profile.avatarUrl } : {}),
    ...(showAvatar ? { avatarId: resolveAvatarId(user?.profile?.avatarId, userId) } : {}),
  };
}

/** What each person is measured against, from their own saved workouts and profile. */
export async function baselineFor(userId: string, startedAt: Date, tz: string): Promise<DuelBaseline> {
  const user: any = await UserModel.findById(userId).select('profile.experience profile.daysPerWeek').lean();
  const since = new Date(startedAt.getTime() - 56 * 86_400_000);
  const { sessions } = await loadActivity(userId, since);
  const base28 = new Date(startedAt.getTime() - BASELINE_DAYS * 86_400_000);
  const good = sessions.filter((s) => isQualifyingWorkout(s) && new Date(s.completedAt) < startedAt);
  const last28 = good.filter((s) => new Date(s.completedAt) >= base28);
  const volume = last28.reduce((n, s) => n + (s.totalVolumeKg || 0), 0);
  void tz;
  return {
    volumePerDay: volume / BASELINE_DAYS,
    baselineWorkouts: last28.length,
    plannedPerWeek: Math.min(7, Math.max(1, Number(user?.profile?.daysPerWeek) || 3)),
    experience: String(user?.profile?.experience ?? 'Beginner'),
    recentWorkouts: good.length,
  };
}

export async function createDuel(userId: string, input: { handle: unknown; format: unknown; days: unknown }): Promise<DuelOut> {
  const handle = typeof input.handle === 'string' ? input.handle.trim().toLowerCase().replace(/^@/, '').slice(0, 20) : '';
  const format = String(input.format) as DuelFormat;
  if (!DUEL_FORMAT_BY_ID.has(format)) throw new HttpError(400, 'Choose one of the challenge formats.');
  const days = Math.floor(Number(input.days));
  if (!Number.isFinite(days) || days < DUEL_MIN_DAYS || days > DUEL_MAX_DAYS) throw new HttpError(400, `A friend challenge lasts ${DUEL_MIN_DAYS} to ${DUEL_MAX_DAYS} days.`);
  const target: any = handle ? await LeaderboardProfileModel.findOne({ handle, optedIn: true }).lean() : null;
  if (!target) throw new HttpError(404, 'No friend uses that handle. Friends appear only after they opt in to the leaderboard.');
  const opponentId = String(target._id);
  if (opponentId === userId) throw new HttpError(400, 'You cannot challenge yourself.');
  if (!(await FriendModel.exists({ userId, friendId: opponentId }))) throw new HttpError(403, 'You can only challenge people in your friends list. Add them first.');
  const [mineSent, myOpen, theirOpen, declined] = await Promise.all([
    DuelModel.countDocuments({ challengerId: userId, status: 'pending' }),
    DuelModel.countDocuments({ $or: [{ challengerId: userId }, { opponentId: userId }], status: 'active' }),
    DuelModel.countDocuments({ $or: [{ challengerId: opponentId }, { opponentId }], status: 'active' }),
    DuelModel.countDocuments({ challengerId: userId, opponentId, status: 'declined', createdAt: { $gte: new Date(Date.now() - 30 * 86_400_000) } }),
  ]);
  if (mineSent >= DUEL_MAX_PENDING_SENT) throw new HttpError(429, `You already have ${DUEL_MAX_PENDING_SENT} invitations waiting for an answer.`);
  if (myOpen >= DUEL_MAX_ACTIVE) throw new HttpError(400, `You can run ${DUEL_MAX_ACTIVE} friend challenges at a time. Finish one first.`);
  if (theirOpen >= DUEL_MAX_ACTIVE) throw new HttpError(400, 'Your friend is busy with other challenges right now.');
  if (declined >= 2) throw new HttpError(429, 'This friend has declined your recent invitations. Give it a few weeks before asking again.');
  const now = new Date();
  const tz = await userTimezone(userId);
  const mine = await baselineFor(userId, now, tz);
  const ok = eligibility(format, mine);
  if (!ok.ok) throw new HttpError(400, ok.reason);
  let doc: any;
  try {
    doc = await DuelModel.create({ challengerId: userId, opponentId, pairKey: pairKey(userId, opponentId), format, days, status: 'pending', expiresAt: new Date(now.getTime() + DUEL_INVITE_DAYS * 86_400_000) });
  } catch (e: any) {
    if (e?.code === 11000) throw new HttpError(409, 'You and this friend already have an open challenge. Finish or cancel it first.');
    throw e;
  }
  const me = await person(userId, false);
  await notify(opponentId, { category: 'challenge_invite', title: `${me.displayName} challenged you`, body: `${DUEL_FORMAT_BY_ID.get(format)!.name} for ${days} days. Open it to see the rules and accept or decline.`, link: { tab: 'community', section: 'challenges', id: `duel-${doc._id}` }, dedupeKey: `duel:invite:${doc._id}` });
  return (await presentOne(doc, userId))!;
}

async function assertParty(id: string, userId: string): Promise<any> {
  const d: any = await DuelModel.findById(id).lean();
  if (!d || (d.challengerId !== userId && d.opponentId !== userId)) throw new HttpError(404, 'That friend challenge was not found.');
  return d;
}

export async function respond(id: string, userId: string, action: 'accept' | 'decline' | 'cancel'): Promise<DuelOut> {
  const d = await assertParty(id, userId);
  if (d.status !== 'pending') throw new HttpError(409, `This challenge is already ${d.status}.`);
  const other = d.challengerId === userId ? d.opponentId : d.challengerId;
  if (action === 'cancel') {
    if (d.challengerId !== userId) throw new HttpError(403, 'Only the person who sent it can cancel an invitation.');
    await DuelModel.updateOne({ _id: id, status: 'pending' }, { $set: { status: 'cancelled', finalizedAt: new Date() } });
    return (await presentOne(await DuelModel.findById(id).lean(), userId))!;
  }
  if (d.opponentId !== userId) throw new HttpError(403, 'Only the person who was challenged can answer it.');
  const me = await person(userId, false);
  if (action === 'decline') {
    await DuelModel.updateOne({ _id: id, status: 'pending' }, { $set: { status: 'declined', finalizedAt: new Date() } });
    await notify(other, { category: 'challenge_update', title: `${me.displayName} declined`, body: 'No problem. You can challenge someone else or try a different format later.', link: { tab: 'community', section: 'challenges', id: 'duel-list' }, dedupeKey: `duel:declined:${id}` });
    return (await presentOne(await DuelModel.findById(id).lean(), userId))!;
  }
  if (new Date(d.expiresAt) < new Date()) {
    await DuelModel.updateOne({ _id: id, status: 'pending' }, { $set: { status: 'expired', finalizedAt: new Date() } });
    throw new HttpError(410, 'This invitation has expired.');
  }
  const [theirOpen, myOpen] = await Promise.all([DuelModel.countDocuments({ $or: [{ challengerId: other }, { opponentId: other }], status: 'active' }), DuelModel.countDocuments({ $or: [{ challengerId: userId }, { opponentId: userId }], status: 'active' })]);
  if (myOpen >= DUEL_MAX_ACTIVE) throw new HttpError(400, `You can run ${DUEL_MAX_ACTIVE} friend challenges at a time.`);
  if (theirOpen >= DUEL_MAX_ACTIVE) throw new HttpError(400, 'Your friend is already in several challenges. Ask them to try again later.');
  const startedAt = new Date();
  const [tzMe, tzThem] = await Promise.all([userTimezone(userId), userTimezone(other)]);
  const [mine, theirs] = await Promise.all([baselineFor(userId, startedAt, tzMe), baselineFor(other, startedAt, tzThem)]);
  const ok = eligibility(d.format, mine, theirs);
  if (!ok.ok) throw new HttpError(400, ok.reason);
  // The calendar starts on the day it is accepted, on each person's own clock, so nobody is ahead on day one.
  const startMe = localDate(startedAt, tzMe);
  const startThem = localDate(startedAt, tzThem);
  const startDate = startMe < startThem ? startMe : startThem;
  const claimed = await DuelModel.findOneAndUpdate(
    { _id: id, status: 'pending' },
    { $set: { status: 'active', startedAt, startDate, endDate: windowEnd(startDate, d.days), baselines: { [userId]: { ...mine, tz: tzMe }, [other]: { ...theirs, tz: tzThem } } } },
    { new: true },
  ).lean();
  if (!claimed) throw new HttpError(409, 'This challenge was just answered.');
  await notify(other, { category: 'challenge_update', title: `${me.displayName} accepted`, body: `${DUEL_FORMAT_BY_ID.get(d.format as DuelFormat)!.name} starts now and runs ${d.days} days. Your workouts from now on count.`, link: { tab: 'community', section: 'challenges', id: `duel-${id}` }, dedupeKey: `duel:accepted:${id}` });
  return (await presentOne(claimed, userId))!;
}

function windowFor(d: any, userId: string): DuelWindow & { base: DuelBaseline } {
  const b = d.baselines?.[userId];
  return { startDate: d.startDate, endDate: d.endDate, startedAt: new Date(d.startedAt), tz: b?.tz ?? 'UTC', base: b };
}

async function scoresFor(d: any, userId: string): Promise<DuelScoreOut> {
  const w = windowFor(d, userId);
  if (!w.base) return { score: 0, detail: '', sessions: 0 };
  const { sessions } = await loadActivity(userId, new Date(addDays(w.startDate, -1)));
  const s = scoreDuel(d.format, sessions, w, w.base, d.days);
  return { score: s.score, detail: s.detail, sessions: s.sessions };
}

async function presentOne(d: any, viewerId: string): Promise<DuelOut | null> {
  if (!d) return null;
  const role = d.challengerId === viewerId ? 'challenger' : 'opponent';
  const otherId = role === 'challenger' ? d.opponentId : d.challengerId;
  const [meP, otherP] = await Promise.all([person(viewerId, false), person(otherId, true)]);
  const { id: _a, ...me } = meP;
  const { id: _b, ...opponent } = otherP;
  const out: DuelOut = { id: String(d._id), format: d.format, days: d.days, status: d.status, role, me, opponent, createdAt: new Date(d.createdAt).toISOString(), expiresAt: new Date(d.expiresAt).toISOString() };
  if (d.startDate) { out.startDate = d.startDate; out.endDate = d.endDate; }
  if (d.status === 'active') {
    const tz = d.baselines?.[viewerId]?.tz ?? 'UTC';
    out.daysLeft = remainingDays(d.endDate, localDate(new Date(), tz));
    const [mine, theirs] = await Promise.all([scoresFor(d, viewerId), scoresFor(d, otherId)]);
    out.live = { me: mine, opponent: theirs, leader: Math.abs(mine.score - theirs.score) < 0.5 ? 'tied' : mine.score > theirs.score ? 'me' : 'opponent' };
  }
  if (d.status === 'completed' && d.result) {
    const r = d.result;
    out.result = { winner: r.winnerId ? (r.winnerId === viewerId ? 'me' : 'opponent') : null, reason: r.reason, me: r.scores[viewerId], opponent: r.scores[otherId], xp: r.xp?.[viewerId] ?? 0 };
  }
  return out;
}

/** Finishes any active challenge whose last day has passed for both people. Safe to call often; each is closed once. */
export async function finalizeDue(userId?: string, now = new Date()): Promise<number> {
  const q: Record<string, unknown> = { status: 'active', endDate: { $lte: addDays(now.toISOString().slice(0, 10), 1) } };
  if (userId) q.$or = [{ challengerId: userId }, { opponentId: userId }];
  const candidates: any[] = await DuelModel.find(q).limit(200).lean();
  let n = 0;
  for (const d of candidates) {
    const over = [d.challengerId, d.opponentId].every((u) => localDate(now, d.baselines?.[u]?.tz ?? 'UTC') > d.endDate);
    if (!over) continue;
    const claim = await DuelModel.findOneAndUpdate({ _id: d._id, status: 'active' }, { $set: { status: 'completed', finalizedAt: now } }).lean();
    if (!claim) continue; // someone else closed it
    const [a, b] = await Promise.all([scoresFor(d, d.challengerId), scoresFor(d, d.opponentId)]);
    const verdict = decideWinner({ id: d.challengerId, score: { ...a, workoutDays: 0 } }, { id: d.opponentId, score: { ...b, workoutDays: 0 } });
    const xp: Record<string, number> = {};
    for (const [uid, sc] of [[d.challengerId, a], [d.opponentId, b]] as const) {
      // Finishing pays only for real training inside the challenge, and at most twice a week, so two accounts cannot loop it for XP.
      if (sc.sessions >= 2) {
        const recent = await XpEventModel.countDocuments({ userId: uid, source: 'duel', at: { $gte: new Date(now.getTime() - 7 * 86_400_000) } });
        if (recent < 2) {
          const paid = await awardXp(uid, [{ key: `duel:${d._id}`, source: 'duel', amount: DUEL_XP, label: 'Friend challenge', date: localDate(now, d.baselines?.[uid]?.tz ?? 'UTC') }]);
          if (paid.length) xp[uid] = DUEL_XP;
        }
      }
    }
    await DuelModel.updateOne({ _id: d._id }, { $set: { result: { winnerId: verdict.winnerId, reason: verdict.reason, scores: { [d.challengerId]: a, [d.opponentId]: b }, xp } } });
    for (const uid of [d.challengerId, d.opponentId]) {
      const other = uid === d.challengerId ? d.opponentId : d.challengerId;
      const op = await person(other, true);
      const mine = uid === d.challengerId ? a : b;
      const theirs = uid === d.challengerId ? b : a;
      const headline = verdict.reason === 'win' ? (verdict.winnerId === uid ? `You beat ${op.displayName}` : `${op.displayName} took this one`) : verdict.reason === 'draw' ? `A draw with ${op.displayName}` : 'Friend challenge ended';
      await notify(uid, { category: 'challenge_complete', title: headline, body: `You: ${mine.detail || mine.score}. ${op.displayName}: ${theirs.detail || theirs.score}.${xp[uid] ? ` +${xp[uid]} XP for finishing.` : ''}`, link: { tab: 'community', section: 'challenges', id: `duel-${d._id}` }, dedupeKey: `duel:done:${d._id}:${uid}` });
    }
    n++;
  }
  return n;
}

export async function expireOld(now = new Date()): Promise<number> {
  const r = await DuelModel.updateMany({ status: 'pending', expiresAt: { $lt: now } }, { $set: { status: 'expired', finalizedAt: now } });
  return r.modifiedCount;
}

/** Midway and last-day nudges, once each. Quiet by design: two notes per challenge at most, plus the invite and the result. */
export async function sendProgressNotes(now = new Date()): Promise<number> {
  const rows: any[] = await DuelModel.find({ status: 'active' }).limit(500).lean();
  let n = 0;
  for (const d of rows) {
    for (const uid of [d.challengerId, d.opponentId]) {
      const tz = d.baselines?.[uid]?.tz ?? 'UTC';
      const today = localDate(now, tz);
      const left = remainingDays(d.endDate, today);
      const half = Math.ceil(d.days / 2);
      const stage = left === 1 ? 'last' : d.days >= 6 && d.days - left + 1 === half ? 'half' : null;
      if (!stage) continue;
      const other = uid === d.challengerId ? d.opponentId : d.challengerId;
      const [mine, theirs, op] = await Promise.all([scoresFor(d, uid), scoresFor(d, other), person(other, true)]);
      const lead = Math.abs(mine.score - theirs.score) < 0.5 ? 'You are level' : mine.score > theirs.score ? 'You are ahead' : `${op.displayName} is ahead`;
      const r = await notify(uid, { category: 'challenge_update', title: stage === 'last' ? `Last day against ${op.displayName}` : `Halfway against ${op.displayName}`, body: `${lead}. You: ${mine.detail}. ${op.displayName}: ${theirs.detail}.`, link: { tab: 'community', section: 'challenges', id: `duel-${d._id}` }, dedupeKey: `duel:${stage}:${d._id}:${uid}` });
      if (r) n++;
    }
  }
  return n;
}

export async function listDuels(userId: string): Promise<DuelsResponse> {
  await finalizeDue(userId);
  const rows: any[] = await DuelModel.find({ $or: [{ challengerId: userId }, { opponentId: userId }] }).sort({ createdAt: -1 }).limit(60).lean();
  const now = new Date();
  const live = rows.map((d) => (d.status === 'pending' && new Date(d.expiresAt) < now ? { ...d, status: 'expired' } : d));
  const out = (await Promise.all(live.map((d) => presentOne(d, userId)))).filter(Boolean) as DuelOut[];
  return {
    incoming: out.filter((d) => d.status === 'pending' && d.role === 'opponent'),
    outgoing: out.filter((d) => d.status === 'pending' && d.role === 'challenger'),
    active: out.filter((d) => d.status === 'active'),
    history: out.filter((d) => !['pending', 'active'].includes(d.status)),
  };
}

export async function getDuel(id: string, userId: string): Promise<DuelOut> {
  await finalizeDue(userId);
  return (await presentOne(await assertParty(id, userId), userId))!;
}

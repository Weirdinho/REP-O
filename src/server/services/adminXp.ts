import { AdminAuditModel, ChallengeParticipantModel, UserBadgeModel, UserModel, XpEventModel, newId } from '../models/index.ts';
import { HttpError } from '../utils/http.ts';
import { levelInfo } from '../../utils/xp.ts';
import { BADGE_BY_ID } from '../../data/badges.ts';
import { localDate } from '../../utils/tz.ts';
import { totalXp } from './gamification.ts';

/** Largest single manual change, and how many an administrator may make for one person in a day. */
export const MAX_ADJUSTMENT = 500;
export const MAX_ADJUSTMENTS_PER_USER_PER_DAY = 3;
export const SUSPICIOUS_DAY_XP = 300;
export const LARGE_ADJUSTMENT = 200;

export type LedgerFlag = 'adjustment' | 'reversal' | 'reversed' | 'large-adjustment' | 'repeat-adjustments' | 'high-day' | 'duplicate-like';

export interface LedgerRowOut {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  amount: number;
  type: 'award' | 'adjustment' | 'reversal';
  source: string;
  reason: string;
  key: string;
  reference: { kind: 'workout' | 'cardio' | 'challenge' | 'badge' | 'activity' | 'xp'; id: string } | null;
  status: 'posted' | 'reversed';
  date: string;
  at: string;
  adminRole?: string;
  operator?: string;
  flags: LedgerFlag[];
}

const clampInt = (v: unknown, min: number, max: number, d: number) => Math.min(max, Math.max(min, Math.floor(Number(v)) || d));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What the key of a ledger row points at (the thing that earned it). */
export function referenceOf(key: string, source: string, refId?: string): LedgerRowOut['reference'] {
  if (refId) return { kind: 'xp', id: refId };
  const [kind, ...rest] = key.split(':');
  const id = rest.join(':');
  if (!id) return null;
  if (kind === 'badge') return { kind: 'badge', id };
  if (kind === 'challenge' || kind === 'duel') return { kind: 'challenge', id };
  if (source === 'cardio') return { kind: 'cardio', id };
  if (source === 'workout' || source === 'pr' || source === 'mobility') return { kind: 'workout', id };
  return { kind: 'activity', id };
}

async function resolveUserIds(q: string): Promise<string[] | null> {
  const term = q.trim();
  if (!term) return null;
  const re = new RegExp(escapeRe(term).slice(0, 80), 'i');
  const rows = await UserModel.find({ $or: [{ email: re }, { name: re }, { _id: term }] }).select('_id').limit(50).lean();
  return rows.map((r: any) => String(r._id));
}

export interface LedgerQuery { q?: string; userId?: string; source?: string; type?: string; status?: string; from?: string; to?: string; page?: unknown; limit?: unknown; flagged?: string }

export async function listLedger(query: LedgerQuery) {
  const limit = clampInt(query.limit, 1, 100, 25);
  const page = clampInt(query.page, 1, 100000, 1);
  const match: Record<string, any> = {};
  if (query.userId) match.userId = String(query.userId);
  else if (query.q) {
    const ids = await resolveUserIds(String(query.q));
    match.userId = { $in: ids ?? [] };
  }
  if (query.source) match.source = String(query.source);
  if (query.type === 'adjustment') match.source = 'adjustment';
  else if (query.type === 'reversal') match.refId = { $type: 'string' };
  else if (query.type === 'award') { match.source = { $ne: 'adjustment' }; match.refId = { $exists: false }; }
  if (query.type === 'adjustment') match.refId = { $exists: false };
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (query.from && ymd.test(query.from)) match.date = { ...(match.date ?? {}), $gte: query.from };
  if (query.to && ymd.test(query.to)) match.date = { ...(match.date ?? {}), $lte: query.to };
  if (query.status === 'reversed') {
    const reversed = await XpEventModel.find({ refId: { $type: 'string' } }).select('refId').limit(5000).lean();
    match._id = { $in: reversed.map((r: any) => r.refId) };
  }

  const [rows, total] = await Promise.all([
    XpEventModel.find(match).sort({ at: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    XpEventModel.countDocuments(match),
  ]);
  const out = await decorate(rows as any[]);
  return { rows: query.flagged === '1' ? out.filter((r) => r.flags.length) : out, page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

async function decorate(rows: any[]): Promise<LedgerRowOut[]> {
  if (!rows.length) return [];
  const userIds = [...new Set(rows.map((r) => String(r.userId)))];
  const ids = rows.map((r) => String(r._id));
  const dates = [...new Set(rows.map((r) => r.date))];
  const [users, reversals, dayTotals, adjs, dupes] = await Promise.all([
    UserModel.find({ _id: { $in: userIds } }).select('name email').lean(),
    XpEventModel.find({ refId: { $in: ids } }).select('refId').lean(),
    XpEventModel.aggregate([
      { $match: { userId: { $in: userIds }, date: { $in: dates }, source: { $nin: ['badge', 'adjustment', 'challenge', 'duel'] }, refId: { $exists: false } } },
      { $group: { _id: { u: '$userId', d: '$date' }, xp: { $sum: '$amount' } } },
    ]),
    XpEventModel.aggregate([
      { $match: { userId: { $in: userIds }, source: 'adjustment', refId: { $exists: false }, at: { $gte: new Date(Date.now() - 30 * 86_400_000) } } },
      { $group: { _id: '$userId', n: { $sum: 1 } } },
    ]),
    XpEventModel.aggregate([
      { $match: { userId: { $in: userIds }, date: { $in: dates }, source: { $ne: 'adjustment' }, refId: { $exists: false } } },
      { $group: { _id: { u: '$userId', s: '$source', d: '$date', a: '$amount', l: '$label' }, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 }, '_id.s': { $in: ['workout', 'cardio', 'nutrition', 'mobility', 'steps'] } } },
    ]),
  ]);
  const uMap = new Map((users as any[]).map((u) => [String(u._id), u]));
  const reversed = new Set((reversals as any[]).map((r) => String(r.refId)));
  const day = new Map((dayTotals as any[]).map((d) => [`${d._id.u}|${d._id.d}`, d.xp as number]));
  const adjCount = new Map((adjs as any[]).map((a) => [String(a._id), a.n as number]));
  const dupKeys = new Set((dupes as any[]).map((d) => `${d._id.u}|${d._id.s}|${d._id.d}|${d._id.a}|${d._id.l}`));

  return rows.map((r) => {
    const id = String(r._id);
    const isReversal = typeof r.refId === 'string';
    const isAdjust = r.source === 'adjustment' && !isReversal;
    const flags: LedgerFlag[] = [];
    if (isAdjust) flags.push('adjustment');
    if (isReversal) flags.push('reversal');
    if (reversed.has(id)) flags.push('reversed');
    if (isAdjust && Math.abs(r.amount) >= LARGE_ADJUSTMENT) flags.push('large-adjustment');
    if ((adjCount.get(String(r.userId)) ?? 0) >= 3 && (isAdjust || isReversal)) flags.push('repeat-adjustments');
    if (!isAdjust && !isReversal && (day.get(`${r.userId}|${r.date}`) ?? 0) >= SUSPICIOUS_DAY_XP) flags.push('high-day');
    if (dupKeys.has(`${r.userId}|${r.source}|${r.date}|${r.amount}|${r.label ?? ''}`)) flags.push('duplicate-like');
    const u = uMap.get(String(r.userId));
    return {
      id,
      userId: String(r.userId),
      userName: u?.name ?? null,
      userEmail: u?.email ?? null,
      amount: r.amount,
      type: isReversal ? 'reversal' : isAdjust ? 'adjustment' : 'award',
      source: r.source,
      reason: r.reason || r.label || '',
      key: r.key,
      reference: referenceOf(r.key, r.source, r.refId),
      status: reversed.has(id) ? 'reversed' : 'posted',
      date: r.date,
      at: new Date(r.at).toISOString(),
      adminRole: r.adminRole,
      operator: r.operator,
      flags,
    };
  });
}

/** Everything about one person's progression: total, level, badges, challenge rewards, adjustments. */
export async function userProgression(userId: string) {
  const user: any = await UserModel.findById(userId).select('name email createdAt').lean();
  if (!user) throw new HttpError(404, 'User not found.');
  const [total, badges, joined, adjustments, bySource] = await Promise.all([
    totalXp(userId),
    UserBadgeModel.find({ userId }).sort({ unlockedAt: -1 }).limit(200).lean(),
    ChallengeParticipantModel.find({ userId, completedAt: { $exists: true } }).sort({ completedAt: -1 }).limit(50).lean(),
    XpEventModel.find({ userId, source: 'adjustment' }).sort({ at: -1 }).limit(20).lean(),
    XpEventModel.aggregate([{ $match: { userId } }, { $group: { _id: '$source', xp: { $sum: '$amount' }, n: { $sum: 1 } } }, { $sort: { xp: -1 } }]),
  ]);
  return {
    user: { id: userId, name: user.name, email: user.email },
    totalXp: total,
    level: levelInfo(total),
    badges: (badges as any[]).map((b) => ({ id: b.badgeId, name: BADGE_BY_ID.get(b.badgeId)?.name ?? b.badgeId, xp: BADGE_BY_ID.get(b.badgeId)?.xp ?? 0, unlockedAt: new Date(b.unlockedAt).toISOString() })),
    challengeRewards: (joined as any[]).map((p) => ({ challengeId: String(p.challengeId), completedAt: new Date(p.completedAt).toISOString() })),
    adjustments: (await decorate(adjustments as any[])),
    bySource: (bySource as any[]).map((s) => ({ source: s._id, xp: s.xp, count: s.n })),
  };
}

/** People and days worth a second look. Read-only: nothing here changes anyone's XP. */
export async function suspicious() {
  const [highDays, manyAdjust, dupes] = await Promise.all([
    XpEventModel.aggregate([
      { $match: { source: { $nin: ['badge', 'adjustment', 'challenge', 'duel'] }, refId: { $exists: false } } },
      { $group: { _id: { u: '$userId', d: '$date' }, xp: { $sum: '$amount' }, n: { $sum: 1 } } },
      { $match: { xp: { $gte: SUSPICIOUS_DAY_XP } } },
      { $sort: { xp: -1 } },
      { $limit: 50 },
    ]),
    XpEventModel.aggregate([
      { $match: { source: 'adjustment', at: { $gte: new Date(Date.now() - 30 * 86_400_000) } } },
      { $group: { _id: '$userId', n: { $sum: 1 }, net: { $sum: '$amount' } } },
      { $match: { n: { $gte: 3 } } },
      { $limit: 50 },
    ]),
    XpEventModel.aggregate([
      { $match: { source: { $in: ['workout', 'cardio', 'nutrition', 'mobility', 'steps'] }, refId: { $exists: false } } },
      { $group: { _id: { u: '$userId', s: '$source', d: '$date', a: '$amount', l: '$label' }, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $limit: 50 },
    ]),
  ]);
  const ids = [...new Set([...highDays.map((x: any) => x._id.u), ...manyAdjust.map((x: any) => x._id), ...dupes.map((x: any) => x._id.u)])];
  const users = new Map(((await UserModel.find({ _id: { $in: ids } }).select('name email').lean()) as any[]).map((u) => [String(u._id), u]));
  const who = (id: string) => ({ userId: id, userName: users.get(id)?.name ?? null, userEmail: users.get(id)?.email ?? null });
  return {
    thresholds: { highDayXp: SUSPICIOUS_DAY_XP, repeatAdjustments: 3, largeAdjustment: LARGE_ADJUSTMENT },
    highDays: highDays.map((x: any) => ({ ...who(x._id.u), date: x._id.d, xp: x.xp, entries: x.n })),
    repeatAdjustments: manyAdjust.map((x: any) => ({ ...who(x._id), count: x.n, net: x.net })),
    duplicateLike: dupes.map((x: any) => ({ ...who(x._id.u), source: x._id.s, date: x._id.d, amount: x._id.a, count: x.n })),
  };
}

export interface AdminActor { role: 'admin' | 'content_manager'; operator: string; ip?: string }

function cleanReason(reason: unknown): string {
  const r = typeof reason === 'string' ? reason.trim().replace(/\s+/g, ' ') : '';
  if (r.length < 10) throw new HttpError(400, 'Give a reason of at least 10 characters. It is recorded with your name and shown to the user.');
  if (r.length > 300) throw new HttpError(400, 'Keep the reason under 300 characters.');
  return r;
}
function cleanOperator(operator: unknown): string {
  const o = typeof operator === 'string' ? operator.trim() : '';
  if (o.length < 2 || o.length > 60) throw new HttpError(400, 'Enter your name (2 to 60 characters) so the change can be attributed to you.');
  return o;
}

/** Adds one ledger row and one audit row. Nothing existing is touched. */
export async function adjustXp(input: { userId: string; amount: unknown; reason: unknown; operator: unknown; requestId: unknown; confirm: unknown }, actor: Omit<AdminActor, 'operator'>) {
  if (actor.role !== 'admin') throw new HttpError(403, 'Only full administrators can change XP.');
  const operator = cleanOperator(input.operator);
  const reason = cleanReason(input.reason);
  const amount = Math.trunc(Number(input.amount));
  if (!Number.isFinite(amount) || amount === 0) throw new HttpError(400, 'Enter a whole number of XP, positive to add or negative to remove.');
  if (Math.abs(amount) > MAX_ADJUSTMENT) throw new HttpError(400, `One adjustment can change at most ${MAX_ADJUSTMENT} XP. Use several with clear reasons if more is truly needed.`);
  if (input.confirm !== true) throw new HttpError(400, 'Confirm the adjustment before applying it.');
  const requestId = typeof input.requestId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(input.requestId) ? input.requestId : null;
  if (!requestId) throw new HttpError(400, 'A request id is required so a double click cannot apply the adjustment twice.');
  const user = await UserModel.findById(input.userId).select('_id').lean();
  if (!user) throw new HttpError(404, 'User not found.');

  const since = new Date(Date.now() - 86_400_000);
  const todays = await XpEventModel.countDocuments({ userId: input.userId, source: 'adjustment', refId: { $exists: false }, at: { $gte: since } });
  if (todays >= MAX_ADJUSTMENTS_PER_USER_PER_DAY) throw new HttpError(429, `This person already has ${MAX_ADJUSTMENTS_PER_USER_PER_DAY} adjustments in the last 24 hours. Review them before adding more.`);
  const before = await totalXp(input.userId);
  if (before + amount < 0) throw new HttpError(400, `That would take the person below 0 XP (they have ${before}).`);

  const key = `adjust:${requestId}`;
  const existing = await XpEventModel.findOne({ userId: input.userId, key }).lean();
  if (existing) return { duplicate: true as const, entry: (await decorate([existing as any]))[0], totalBefore: before, totalAfter: before };
  const id = newId('xp');
  try {
    await XpEventModel.create({ _id: id, userId: input.userId, key, source: 'adjustment', amount, label: amount > 0 ? 'Support credit' : 'Support correction', reason, adminRole: actor.role, operator, date: localDate(new Date(), 'UTC') });
  } catch (e: any) {
    if (e?.code === 11000) return { duplicate: true as const, entry: null, totalBefore: before, totalAfter: before };
    throw e;
  }
  const after = await totalXp(input.userId);
  await AdminAuditModel.create({ action: 'xp_adjust', userId: input.userId, xpEventId: id, amount, reason, adminRole: actor.role, operator, totalBefore: before, totalAfter: after, ip: actor.ip });
  return { duplicate: false as const, entry: (await decorate([(await XpEventModel.findById(id).lean()) as any]))[0], totalBefore: before, totalAfter: after };
}

/** Cancels an award by adding an opposite row that points at it. The original row is left exactly as it was. */
export async function reverseXp(eventId: string, input: { reason: unknown; operator: unknown; confirm: unknown }, actor: Omit<AdminActor, 'operator'>) {
  if (actor.role !== 'admin') throw new HttpError(403, 'Only full administrators can change XP.');
  const operator = cleanOperator(input.operator);
  const reason = cleanReason(input.reason);
  if (input.confirm !== true) throw new HttpError(400, 'Confirm the reversal before applying it.');
  const orig: any = await XpEventModel.findById(eventId).lean();
  if (!orig) throw new HttpError(404, 'That XP entry was not found.');
  if (typeof orig.refId === 'string') throw new HttpError(400, 'A reversal cannot itself be reversed. Add a new adjustment instead.');
  if (orig.amount <= 0) throw new HttpError(400, 'Only XP that was awarded can be reversed. Add an adjustment to undo a deduction.');
  if (await XpEventModel.exists({ refId: eventId })) throw new HttpError(409, 'That entry has already been reversed.');
  const before = await totalXp(orig.userId);
  const amount = -Math.min(orig.amount, before); // never below zero
  if (amount === 0) throw new HttpError(400, 'The person has no XP left to take back.');
  const id = newId('xp');
  try {
    await XpEventModel.create({ _id: id, userId: orig.userId, key: `reverse:${eventId}`, source: 'adjustment', amount, label: 'Reversal', reason, refId: eventId, adminRole: actor.role, operator, date: localDate(new Date(), 'UTC') });
  } catch (e: any) {
    if (e?.code === 11000) throw new HttpError(409, 'That entry has already been reversed.');
    throw e;
  }
  const after = await totalXp(orig.userId);
  await AdminAuditModel.create({ action: 'xp_reverse', userId: orig.userId, xpEventId: id, amount, reason, adminRole: actor.role, operator, totalBefore: before, totalAfter: after, ip: actor.ip });
  return { entry: (await decorate([(await XpEventModel.findById(id).lean()) as any]))[0], totalBefore: before, totalAfter: after };
}

export async function listAudit(query: { userId?: string; page?: unknown; limit?: unknown }) {
  const limit = clampInt(query.limit, 1, 100, 25);
  const page = clampInt(query.page, 1, 100000, 1);
  const match: Record<string, any> = query.userId ? { userId: String(query.userId) } : {};
  const [rows, total] = await Promise.all([AdminAuditModel.find(match).sort({ at: -1 }).skip((page - 1) * limit).limit(limit).lean(), AdminAuditModel.countDocuments(match)]);
  return { rows: (rows as any[]).map((r) => ({ id: String(r._id), action: r.action, userId: r.userId, xpEventId: r.xpEventId, amount: r.amount, reason: r.reason, adminRole: r.adminRole, operator: r.operator, totalBefore: r.totalBefore, totalAfter: r.totalAfter, at: new Date(r.at).toISOString() })), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

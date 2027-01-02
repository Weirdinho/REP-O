/**
 * Who may administer REPWISE. Three things are needed, all checked here on the server:
 *   1. an ordinary REPWISE account, signed in, whose role is administrator or content manager;
 *   2. the administrator passcode (ADMIN_PASSCODE);
 *   3. a code from that person's own authenticator app.
 * Every later request looks the account up again, so taking a role away, changing a password or locking the admin area works at once.
 *
 * The first administrator: when nobody has the role yet, the signed-in person who knows the passcode gets it (only an address in ADMIN_EMAILS, if that is
 * set). After that, only an administrator can give the role to somebody else.
 */
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { User } from '../../types/repwise.ts';
import { ADMIN_COOKIE_NAME, clearSessionCookie, endSessions, extractToken, isEnded, keyFor, keyedHash, safeEqual, setSessionCookie, signToken, verifyMutationOrigin, verifyToken } from '../auth.ts';
import type { AuthedRequest } from '../auth.ts';
import { config } from '../config.ts';
import { AdminAccessModel, AdminAuditModel, SettingModel, UserModel } from '../models/index.ts';
import { getSetting } from '../repository.ts';
import { isEmailConfigured } from './email.ts';
import { notify } from './notifications.ts';
import { counter } from '../middleware/rateLimit.ts';
import { clientIp } from '../utils/network.ts';
import { HttpError, text } from '../utils/http.ts';
import { logSecurity } from '../utils/log.ts';
import { hashPassword, verifyPassword } from '../utils/password.ts';
import { base32, seal, stepOf, unseal } from '../utils/totp.ts';

export type AdminRole = 'admin' | 'content_manager';
const SESSION_SEC = 8 * 3600, SETUP_SEC = 10 * 60, RECOVERY_CODES = 8;
const isRole = (r: unknown): r is AdminRole => r === 'admin' || r === 'content_manager';

/** The role of an account. An address in ADMIN_EMAILS counts once it is confirmed: anybody can sign up with any address. */
export function roleOf(u: { role?: string | null; email?: string | null; emailVerified?: boolean | null } | null): AdminRole | null {
  if (!u) return null;
  if (isRole(u.role)) return u.role;
  return u.emailVerified && config.adminEmails.includes(String(u.email ?? '').toLowerCase()) ? 'admin' : null;
}
const administrators = () => ({ $or: [{ role: 'admin' as const }, { email: { $in: config.adminEmails }, emailVerified: true }] });
const anyAdministrator = async (): Promise<boolean> => Boolean(await UserModel.exists(administrators()));
export const countAdministrators = (): Promise<number> => UserModel.countDocuments(administrators());

// ---------- the record of what administrators do ----------
export interface AuditEntry { action: string; target?: { kind: string; id: string }; detail?: Record<string, unknown>; reason?: string }
/** Written before the answer is sent: an action that cannot be recorded fails. */
export async function audit(req: AuthedRequest, e: AuditEntry): Promise<void> {
  const who = req.admin ?? { id: req.authUser?.id ?? '-', name: req.authUser?.name ?? '-', email: req.authUser?.email ?? '' };
  await AdminAuditModel.create({
    action: e.action, adminId: who.id, adminRole: req.adminRole ?? 'none', operator: who.name.slice(0, 60), ip: clientIp(req).slice(0, 64),
    ...(e.target ? { targetKind: e.target.kind, targetId: e.target.id.slice(0, 120), ...(e.target.kind === 'user' ? { userId: e.target.id } : {}) } : {}),
    ...(e.reason ? { reason: e.reason.slice(0, 300) } : {}), ...(e.detail ? { detail: e.detail } : {}),
  });
  logSecurity('admin-action', req, { action: e.action, target: e.target ? `${e.target.kind}:${e.target.id}` : undefined });
}

/** Everything administrators did, newest first. */
export async function listActions(query: { page?: unknown; userId?: unknown }) {
  const limit = 25, page = Math.min(10_000, Math.max(1, Math.trunc(Number(query.page)) || 1)), match = query.userId ? { userId: String(query.userId) } : {};
  const [rows, total]: [any[], number] = await Promise.all([AdminAuditModel.find(match).sort({ at: -1 }).skip((page - 1) * limit).limit(limit).lean(), AdminAuditModel.countDocuments(match)]);
  return { rows: rows.map((r) => ({ id: String(r._id), action: r.action, by: r.operator, role: r.adminRole, target: r.targetKind ? { kind: r.targetKind, id: r.targetId } : r.userId ? { kind: 'user', id: r.userId } : null, detail: r.detail ?? null, reason: r.reason ?? null, amount: r.amount ?? null, at: new Date(r.at).toISOString() })), page, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

// ---------- passcode ----------
export const passcodeState = async () => ({ envConfigured: Boolean(config.adminPasscode), claimed: Boolean(await getSetting<string>('admin_passcode_hash')) });
async function passcodeRight(passcode: string): Promise<boolean> {
  if (config.adminPasscode) return safeEqual(keyedHash('passcode', passcode), keyedHash('passcode', config.adminPasscode));
  return verifyPassword(passcode, await getSetting<string>('admin_passcode_hash'));
}
/** Development only (or ALLOW_ADMIN_CLAIM): chooses the passcode when none is set in the environment. */
export async function claimPasscode(passcode: string): Promise<void> {
  if (!config.allowAdminClaim || config.adminPasscode) throw new HttpError(403, 'Administrator access is not set up on this server.');
  if (passcode.length < 12) throw new HttpError(400, 'Choose an admin passcode of at least 12 characters.');
  try {
    await SettingModel.create({ _id: 'admin_passcode_hash', value: await hashPassword(passcode) }); // the fixed _id lets only the first one succeed
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new HttpError(409, 'The admin passcode has already been chosen.');
    throw err;
  }
}

/** What the sign-in page shows. Somebody who is not signed in, or has no business there, learns nothing about the set-up. */
export async function adminStatus(req: AuthedRequest) {
  const session = await readAdminSession(req);
  if (session) return { signedIn: true, allowed: true, authenticated: true, adminRole: session.role, envConfigured: true, claimed: true };
  const me = req.authUser;
  if (!me) return { signedIn: false, allowed: false, authenticated: false, envConfigured: true, claimed: true };
  const doc: any = await UserModel.findById(me.id).select('role email emailVerified').lean(), allowed = Boolean(roleOf(doc)) || !(await anyAdministrator());
  const pass = allowed ? await passcodeState() : { envConfigured: true, claimed: true };
  return { signedIn: true, allowed, authenticated: false, ...pass, canClaim: allowed && !pass.envConfigured && !pass.claimed && config.allowAdminClaim };
}

// ---------- signing in ----------
const short = counter('admin-try', 8, 15 * 60_000), day = counter('admin-try-day', 40, 86_400_000);
const tries = {
  hit: async (id: string) => { const [a, b] = await Promise.all([short.hit(id), day.hit(id)]); return b.over ? b : a; },
  undo: async (id: string) => void (await Promise.all([short.undo(id), day.undo(id)])),
  clear: async (id: string) => void (await Promise.all([short.clear(id), day.clear(id)])),
};
const tooMany = (seconds: number) => new HttpError(429, `Too many attempts. Try again in ${Math.ceil(seconds / 60)} minutes.`);
const sealKey = () => keyFor('admin-second-step');
const newRecovery = () => Array.from({ length: RECOVERY_CODES }, () => crypto.randomBytes(5).toString('hex').replace(/^(.{5})/, '$1-'));
const recoveryHash = (code: string) => keyedHash('admin-recovery', code.toLowerCase().replace(/[^0-9a-f]/g, ''));

export type SignInAnswer =
  | { step: 'done'; token: string; role: AdminRole; recoveryCodes?: string[]; recoveryLeft?: number }
  | { step: 'code' }
  | { step: 'setup'; secret: string; link: string; setupToken: string };

async function open(req: AuthedRequest, res: Response, user: { id: string; tokenVersion: number }, role: AdminRole, version: number, extra: { recoveryCodes?: string[]; recoveryLeft?: number } = {}): Promise<SignInAnswer> {
  const token = signToken({ sub: user.id, role, kind: 'admin', ver: user.tokenVersion, aver: version }, SESSION_SEC);
  setSessionCookie(req, res, ADMIN_COOKIE_NAME, token, SESSION_SEC);
  req.adminRole = role;
  await audit(req, { action: 'admin_sign_in', detail: { role, ...(extra.recoveryCodes ? { secondStep: 'set up' } : extra.recoveryLeft !== undefined ? { secondStep: 'recovery code', left: extra.recoveryLeft } : {}) } });
  logSecurity('admin-signed-in', req, { role });
  return { step: 'done', token, role, ...extra };
}

/** Passcode, then the code. Runs after requireUser. `as`: an administrator may choose to work as a content manager. */
export async function signInAdmin(req: AuthedRequest, res: Response, input: { passcode?: unknown; code?: unknown; role?: unknown }): Promise<SignInAnswer> {
  const me = req.authUser!, attempt = await tries.hit(me.id);
  if (attempt.over) throw tooMany(attempt.seconds);
  const doc: any = await UserModel.findById(me.id).select('role email emailVerified tokenVersion').lean();
  let role = roleOf(doc), first = false;
  if (!role) {
    const listed = !config.adminEmails.length || (config.adminEmails.includes(me.email.toLowerCase()) && !isEmailConfigured());
    first = listed && !me.isSample && !(await anyAdministrator());
    if (!first) {
      logSecurity('admin-refused', req);
      const confirm = config.adminEmails.includes(me.email.toLowerCase());
      throw new HttpError(403, confirm ? 'Confirm your email address first (Profile & settings), then open this page again.' : 'This account is not an administrator. Somebody who is can give it access under Users.');
    }
  }
  if (!(await passcodeRight(String(input.passcode ?? '').slice(0, 200)))) {
    logSecurity('admin-passcode-wrong', req);
    throw new HttpError(400, 'That passcode is not right.', { field: 'passcode' });
  }
  if (first) {
    await UserModel.updateOne({ _id: me.id }, { $set: { role: 'admin' } });
    role = 'admin';
    req.adminRole = role;
    await audit(req, { action: 'first_administrator', target: { kind: 'user', id: me.id } });
  }
  const as: AdminRole = input.role === 'content_manager' ? 'content_manager' : role!;
  const access: any = (await AdminAccessModel.findById(me.id).lean()) ?? { version: 0, lastStep: 0, recovery: [] };
  const secret = access.totp && access.confirmedAt ? unseal(sealKey(), access.totp, me.id) : null;

  if (!secret) { // never set up, or the server's signing secret was changed since
    const fresh = crypto.randomBytes(20);
    await AdminAccessModel.updateOne({ _id: me.id }, { $set: { pending: seal(sealKey(), fresh, me.id) } }, { upsert: true });
    await tries.clear(me.id);
    const text32 = base32(fresh), label = encodeURIComponent(`REPWISE:${me.email}`);
    return { step: 'setup', secret: text32, link: `otpauth://totp/${label}?secret=${text32}&issuer=REPWISE`, setupToken: signToken({ sub: me.id, role: as, kind: 'admin-setup', ver: doc.tokenVersion ?? 0 }, SETUP_SEC) };
  }
  const given = text(input.code, 20).replace(/\s/g, '');
  if (!given) { await tries.undo(me.id); return { step: 'code' }; }
  const user = { id: me.id, tokenVersion: doc.tokenVersion ?? 0 };
  if (/^\d{6}$/.test(given)) {
    const step = stepOf(secret, given, access.lastStep ?? 0);
    // Claimed in the database, so the same code cannot open two sessions.
    const ok = step !== null && (await AdminAccessModel.updateOne({ _id: me.id, lastStep: { $lt: step } }, { $set: { lastStep: step } })).modifiedCount === 1;
    if (ok) { await tries.clear(me.id); return open(req, res, user, as, access.version ?? 0); }
  } else if (given.length >= 10) {
    const used = recoveryHash(given), r = await AdminAccessModel.updateOne({ _id: me.id, recovery: used }, { $pull: { recovery: used } });
    if (r.modifiedCount === 1) { await tries.clear(me.id); return open(req, res, user, as, access.version ?? 0, { recoveryLeft: Math.max(0, (access.recovery?.length ?? 1) - 1) }); }
  }
  logSecurity('admin-code-wrong', req);
  throw new HttpError(400, 'That code is not right, or was used already. Wait for the next one and try again.', { field: 'code' });
}

/** The first code from the new authenticator. Only then does the second step count, and the recovery codes are shown once. */
export async function confirmSecondStep(req: AuthedRequest, res: Response, input: { setupToken?: unknown; code?: unknown }): Promise<SignInAnswer> {
  const me = req.authUser!, attempt = await tries.hit(me.id);
  if (attempt.over) throw tooMany(attempt.seconds);
  const pass = verifyToken(String(input.setupToken ?? '')), doc: any = await UserModel.findById(me.id).select('role email emailVerified tokenVersion').lean();
  const role = roleOf(doc);
  if (!pass || pass.kind !== 'admin-setup' || pass.sub !== me.id || (pass.ver ?? 0) !== (doc?.tokenVersion ?? 0) || !role) throw new HttpError(400, 'This took too long. Enter the passcode again.', { restart: true });
  const access: any = await AdminAccessModel.findById(me.id).lean(), secret = access?.pending ? unseal(sealKey(), access.pending, me.id) : null;
  const step = secret ? stepOf(secret, text(input.code, 20).replace(/\s/g, '')) : null;
  if (!secret || step === null) { logSecurity('admin-code-wrong', req); throw new HttpError(400, 'That code is not right. Check that the time on your phone is set automatically.', { field: 'code' }); }
  const codes = newRecovery();
  const saved: any = await AdminAccessModel.findOneAndUpdate(
    { _id: me.id, pending: access.pending },
    { $set: { totp: access.pending, confirmedAt: new Date(), lastStep: step, recovery: codes.map(recoveryHash) }, $unset: { pending: 1 }, $inc: { version: 1 } },
    { returnDocument: 'after' },
  ).lean();
  if (!saved) throw new HttpError(409, 'The second step was just set up in another window. Enter the passcode again.', { restart: true });
  await tries.clear(me.id);
  return open(req, res, { id: me.id, tokenVersion: doc.tokenVersion ?? 0 }, pass.role === 'content_manager' ? 'content_manager' : role, saved.version, { recoveryCodes: codes });
}

// ---------- every request after that ----------
export interface AdminSession { role: AdminRole; user: { id: string; name: string; email: string } }
export async function readAdminSession(req: Request): Promise<AdminSession | null> {
  const token = extractToken(req, ADMIN_COOKIE_NAME), p = token ? verifyToken(token) : null;
  if (!p || p.kind !== 'admin') return null;
  const [u, access, ended]: any[] = await Promise.all([UserModel.findById(p.sub).select('name email role emailVerified tokenVersion').lean(), AdminAccessModel.findById(p.sub).select('version confirmedAt').lean(), isEnded(token!)]);
  const role = roleOf(u);
  if (!role || ended || !access?.confirmedAt || (u.tokenVersion ?? 0) !== (p.ver ?? 0) || (access.version ?? 0) !== (p.aver ?? -1)) return null;
  return { role: role === 'admin' && p.role !== 'content_manager' ? 'admin' : 'content_manager', user: { id: String(u._id), name: u.name, email: u.email } };
}
export const requireAdmin = (req: AuthedRequest, _res: Response, next: NextFunction): void => {
  if (!verifyMutationOrigin(req)) return next(new HttpError(403, 'Cross-origin request blocked.'));
  readAdminSession(req).then((s) => {
    if (!s) return next(new HttpError(401, 'Admin authentication required.'));
    req.adminRole = s.role;
    req.admin = s.user;
    next();
  }, next);
};
export const requireFullAdmin = (req: AuthedRequest, _res: Response, next: NextFunction): void =>
  next(req.adminRole === 'admin' ? undefined : new HttpError(403, 'Only full administrators can perform this action.'));

export async function signOutAdmin(req: Request, res: Response): Promise<void> {
  await endSessions(req, ADMIN_COOKIE_NAME);
  clearSessionCookie(req, res, ADMIN_COOKIE_NAME);
}

// ---------- changes to other administrators ----------
/** Gives or takes a role. Open administrator sessions of that person end, and they are told. */
export async function changeRole(req: AuthedRequest, userId: string, role: 'consumer' | AdminRole): Promise<User['role']> {
  const before: any = await UserModel.findById(userId).select('role email emailVerified isSample').lean();
  if (!before) throw new HttpError(404, 'User not found.');
  if (userId === req.admin!.id) throw new HttpError(400, 'You cannot change your own role. Ask another administrator.');
  if (before.isSample) throw new HttpError(400, 'A sample profile cannot be given a role.');
  if (role !== 'consumer' && isEmailConfigured() && !before.emailVerified) throw new HttpError(400, 'This person has not confirmed their email address yet.');
  if (role !== 'admin' && before.emailVerified && config.adminEmails.includes(String(before.email).toLowerCase())) throw new HttpError(400, 'This address is listed in ADMIN_EMAILS on the server and stays an administrator as long as it is there.');
  if (role !== 'admin' && roleOf(before) === 'admin' && (await UserModel.countDocuments({ role: 'admin' })) <= 1 && before.role === 'admin') throw new HttpError(400, 'This is the last administrator.');
  await UserModel.updateOne({ _id: userId }, { $set: { role } });
  await AdminAccessModel.updateOne({ _id: userId }, { $inc: { version: 1 } });
  await notify(userId, { category: 'security', title: role === 'consumer' ? 'Your administrator access was removed' : 'You were given administrator access', body: `Changed by ${req.admin!.name}. If you did not expect this, contact support.`, link: { tab: 'profile' }, dedupeKey: `role:${Date.now()}` });
  return role;
}
/** For somebody who lost their phone and their recovery codes: they set up a new one the next time they enter the passcode. */
export async function resetSecondStep(req: AuthedRequest, userId: string): Promise<void> {
  if (userId === req.admin!.id) throw new HttpError(400, 'Another administrator has to do this for you.');
  const r = await AdminAccessModel.updateOne({ _id: userId }, { $unset: { totp: 1, pending: 1, confirmedAt: 1 }, $set: { recovery: [] }, $inc: { version: 1 } });
  if (!r.matchedCount) throw new HttpError(404, 'This person has no second step set up.');
  await notify(userId, { category: 'security', title: 'Your administrator second step was reset', body: `Reset by ${req.admin!.name}. You set up a new one the next time you sign in to the admin area.`, link: { tab: 'profile' }, dedupeKey: `2fa:${Date.now()}` });
}

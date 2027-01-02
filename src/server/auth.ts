/** Tokens, cookies and sessions. Passwords are in utils/password.ts, administrators in services/adminAccess.ts. */

import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import type { User } from '../types/repwise.ts';
import { config } from './config.ts';
import { RevokedSessionModel, SettingModel, UserModel } from './models/index.ts';
import { getSetting, serializeUser } from './repository.ts';

export const USER_COOKIE_NAME = 'repwise_session';

export const ADMIN_COOKIE_NAME = 'repwise_admin_session';

let jwtSecret = '';

/**
 * Uses JWT_SECRET when provided. Otherwise a random secret is generated once and kept in
 * MongoDB, so sessions survive restarts and work across instances.
 */
export async function initAuthSecret(): Promise<void> {
  if (config.jwtSecret) {
    jwtSecret = config.jwtSecret;
    return;
  }
  await SettingModel.updateOne(
    { _id: 'jwt_secret' },
    { $setOnInsert: { value: crypto.randomBytes(48).toString('hex') } },
    { upsert: true },
  );
  jwtSecret = (await getSetting<string>('jwt_secret'))!;
}
export const jwtSecretSource = (): 'environment' | 'database' => (config.jwtSecret ? 'environment' : 'database');

export interface TokenPayload {
  sub: string;
  role: 'consumer' | 'admin' | 'content_manager';
  /** admin-setup: the passcode was right, the second step is still to be set up. Opens nothing else. */
  kind: 'user' | 'admin' | 'admin-setup';
  /** Has to match the account's tokenVersion: a password change ends every session. */
  ver?: number;
  /** For administrators: has to match AdminAccess.version, which changes with the role and the second step. */
  aver?: number;
  jti?: string;
  exp: number;
}

/** A key for one purpose, derived from the signing secret, so that a value made for one thing is worth nothing for another. */
export const keyFor = (purpose: string): Buffer => Buffer.from(crypto.hkdfSync('sha256', jwtSecret, 'repwise', purpose, 32));
/** One-way, and useless to somebody who only has the database: short codes cannot be found by trying them all. */
export const keyedHash = (purpose: string, value: string): string => crypto.createHmac('sha256', keyFor(purpose)).update(value).digest('hex');

const encode = (input: string | Buffer) => Buffer.from(input).toString('base64url');

const sign = (data: string) => encode(crypto.createHmac('sha256', jwtSecret).update(data).digest());

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function signToken(payload: Omit<TokenPayload, 'exp' | 'jti'>, ttlSec = 60 * 60 * 24 * 7): string {
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encode(JSON.stringify({ jti: crypto.randomBytes(9).toString('base64url'), ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }));
  return `${header}.${body}.${sign(`${header}.${body}`)}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const [header, body, sig, extra] = token.split('.');
    if (!sig || extra !== undefined || !safeEqual(sig, sign(`${header}.${body}`))) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    return Number.isFinite(decoded.exp) && decoded.exp >= Math.floor(Date.now() / 1000) ? decoded : null;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of (cookieHeader ?? '').split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

const isHttps = (req: Request) => req.secure || req.headers['x-forwarded-proto'] === 'https';
/** The browser only accepts this prefix on a secure cookie for exactly this host, so no other site on the domain can plant one. */
const HOST = '__Host-';

/**
 * Lax: other websites cannot use the session, but a link into the app and the way back from Google or a payment page still work. The admin cookie
 * is Strict. Until January 2027 cookies had no prefix and were SameSite=None; those are removed whenever a new one is set.
 */
export function setSessionCookie(req: Request, res: Response, name: string, token: string, maxAgeSec = 60 * 60 * 24 * 7): void {
  const same = name === ADMIN_COOKIE_NAME ? 'Strict' : 'Lax', rest = `Path=/; Max-Age=${maxAgeSec}; HttpOnly`;
  if (!isHttps(req)) return void res.append('Set-Cookie', `${name}=${encodeURIComponent(token)}; ${rest}; SameSite=${same}`);
  res.append('Set-Cookie', `${HOST}${name}=${encodeURIComponent(token)}; ${rest}; Secure; SameSite=${same}`);
  for (const old of ['SameSite=None; Partitioned', 'SameSite=Lax']) res.append('Set-Cookie', `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; ${old}`);
}

export function clearSessionCookie(req: Request, res: Response, name: string): void {
  setSessionCookie(req, res, name, '', 0);
}

export function readCookie(req: Request, name: string): string | null {
  const all = parseCookies(req.headers.cookie);
  return all[HOST + name] || all[name] || null;
}

export function extractToken(req: Request, cookieName: string): string | null {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ') && auth.slice(7).trim()) return auth.slice(7).trim();
  return readCookie(req, cookieName);
}

const sessionHash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
/** Signing out ends the session itself, not only the copy in this browser: a token that was copied stops working too. Returns whose they were. */
export async function endSessions(req: Request, cookieName: string): Promise<string[]> {
  const auth = req.headers.authorization, all = parseCookies(req.headers.cookie), kind = cookieName === ADMIN_COOKIE_NAME ? 'admin' : 'user';
  const tokens = [auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '', all[HOST + cookieName], all[cookieName]].filter((t): t is string => Boolean(t));
  const whose: string[] = [];
  for (const token of new Set(tokens)) {
    const payload = verifyToken(token);
    // Locking the admin area must not sign the person out of the app.
    if (payload?.kind !== kind) continue;
    await RevokedSessionModel.updateOne({ _id: sessionHash(token) }, { $set: { expiresAt: new Date(payload.exp * 1000) } }, { upsert: true });
    whose.push(payload.sub);
  }
  return whose;
}
export const isEnded = async (token: string): Promise<boolean> => Boolean(await RevokedSessionModel.exists({ _id: sessionHash(token) }));

export function verifyMutationOrigin(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'REPWISE-App') return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === String(req.headers['x-forwarded-host'] || req.headers.host || '');
  } catch {
    return false;
  }
}

export interface AuthedRequest extends Request {
  authUser?: User;
  adminRole?: 'admin' | 'content_manager';
  /** The administrator's own account. */
  admin?: { id: string; name: string; email: string };
}

/** Loads the signed-in user, ending any paid or trial access that has run out. */
export async function loadSessionUser(req: Request): Promise<User | null> {
  const token = extractToken(req, USER_COOKIE_NAME);
  const payload = token ? verifyToken(token) : null;
  if (!payload || payload.kind !== 'user') return null;

  const [doc, ended] = await Promise.all([UserModel.findById(payload.sub), isEnded(token!)]);
  if (!doc || ended || (doc.tokenVersion ?? 0) !== (payload.ver ?? 0)) return null;

  const now = new Date();
  if (doc.planTier === 'pro' && doc.proUntil && doc.proUntil < now) {
    doc.planTier = 'free';
    doc.subscriptionStatus = 'free';
    doc.proUntil = undefined;
    await doc.save();
  }
  if (!doc.lastSeenAt || now.getTime() - doc.lastSeenAt.getTime() > 60 * 60 * 1000) {
    await UserModel.updateOne({ _id: doc._id }, { $set: { lastSeenAt: now } });
  }
  return serializeUser(doc);
}

export function startUserSession(
  req: Request,
  res: Response,
  doc: { _id: unknown; role?: string; tokenVersion?: number },
) {
  const token = signToken({
    sub: String(doc._id),
    role: (doc.role as TokenPayload['role']) ?? 'consumer',
    kind: 'user',
    ver: doc.tokenVersion ?? 0,
  });
  setSessionCookie(req, res, USER_COOKIE_NAME, token);
  return token;
}

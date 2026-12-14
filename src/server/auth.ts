import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config.ts';
import { HttpError, route } from './http.ts';
import { SettingModel, UserModel } from './models/index.ts';
import { getSetting, serializeUser } from './repository.ts';
import type { User } from '../types/repwise.ts';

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
    { upsert: true }
  );
  jwtSecret = (await getSetting<string>('jwt_secret'))!;
}

export interface TokenPayload {
  sub: string;
  role: 'consumer' | 'admin' | 'content_manager';
  kind: 'user' | 'admin';
  ver?: number;
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  const [salt, expectedHex] = String(storedHash ?? '').split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

const encode = (input: string | Buffer) => Buffer.from(input).toString('base64url');
const sign = (data: string) => encode(crypto.createHmac('sha256', jwtSecret).update(data).digest());

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSec = 60 * 60 * 24 * 7): string {
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encode(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }));
  return `${header}.${body}.${sign(`${header}.${body}`)}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const [header, body, sig, extra] = token.split('.');
    if (!sig || extra !== undefined || !safeEqual(sig, sign(`${header}.${body}`))) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    return decoded.exp && decoded.exp >= Math.floor(Date.now() / 1000) ? decoded : null;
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

export function setSessionCookie(
  req: Request,
  res: Response,
  name: string,
  token: string,
  maxAgeSec = 60 * 60 * 24 * 7
): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${name}=${encodeURIComponent(token)}`, 'Path=/', `Max-Age=${maxAgeSec}`, 'HttpOnly'];
  if (isHttps) parts.push('Secure', 'SameSite=None', 'Partitioned');
  else parts.push('SameSite=Lax');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response, name: string): void {
  setSessionCookie(req, res, name, '', 0);
}

export function extractToken(req: Request, cookieName: string): string | null {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ') && auth.slice(7).trim()) return auth.slice(7).trim();
  return parseCookies(req.headers.cookie)[cookieName] || null;
}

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
}

/** Loads the signed-in user, ending any paid or trial access that has run out. */
async function loadSessionUser(req: Request): Promise<User | null> {
  const token = extractToken(req, USER_COOKIE_NAME);
  const payload = token ? verifyToken(token) : null;
  if (!payload || payload.kind !== 'user') return null;

  const doc = await UserModel.findById(payload.sub);
  if (!doc || (doc.tokenVersion ?? 0) !== (payload.ver ?? 0)) return null;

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

export function startUserSession(req: Request, res: Response, doc: { _id: unknown; role?: string; tokenVersion?: number }) {
  const token = signToken({
    sub: String(doc._id),
    role: (doc.role as TokenPayload['role']) ?? 'consumer',
    kind: 'user',
    ver: doc.tokenVersion ?? 0,
  });
  setSessionCookie(req, res, USER_COOKIE_NAME, token);
  return token;
}

export const requireUser = route(async (req: AuthedRequest, _res, next) => {
  if (!verifyMutationOrigin(req)) throw new HttpError(403, 'Cross-origin request blocked.');
  if (!extractToken(req, USER_COOKIE_NAME)) throw new HttpError(401, 'Authentication required.');
  const user = await loadSessionUser(req);
  if (!user) throw new HttpError(401, 'Session expired or invalid.');
  req.authUser = user;
  next();
});

export const optionalUser = route(async (req: AuthedRequest, _res, next) => {
  req.authUser = (await loadSessionUser(req)) ?? undefined;
  next();
});

export async function isAdminClaimedOrEnvConfigured(): Promise<{ envConfigured: boolean; claimed: boolean }> {
  return {
    envConfigured: Boolean(config.adminPasscode),
    claimed: Boolean(await getSetting<string>('admin_passcode_hash')),
  };
}

export async function verifyAdminPasscode(passcode: string): Promise<boolean> {
  if (config.adminPasscode) return safeEqual(passcode, config.adminPasscode);
  return verifyPassword(passcode, await getSetting<string>('admin_passcode_hash'));
}

export async function claimFirstAdminPasscode(passcode: string): Promise<boolean> {
  if (config.adminPasscode) return false;
  try {
    // The fixed _id makes this atomic: only the first claim can succeed.
    await SettingModel.create({ _id: 'admin_passcode_hash', value: hashPassword(passcode) });
    return true;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return false;
    throw err;
  }
}

export function readAdminSession(req: Request): 'admin' | 'content_manager' | null {
  const token = extractToken(req, ADMIN_COOKIE_NAME);
  const payload = token ? verifyToken(token) : null;
  if (!payload || payload.kind !== 'admin') return null;
  return payload.role === 'content_manager' ? 'content_manager' : 'admin';
}

export function requireAdmin(req: AuthedRequest, _res: Response, next: NextFunction): void {
  if (!verifyMutationOrigin(req)) return next(new HttpError(403, 'Cross-origin request blocked.'));
  const role = readAdminSession(req);
  if (!role) return next(new HttpError(401, 'Admin authentication required.'));
  req.adminRole = role;
  next();
}

export function requireFullAdmin(req: AuthedRequest, _res: Response, next: NextFunction): void {
  if (req.adminRole !== 'admin') {
    return next(new HttpError(403, 'Only full administrators can perform this action.'));
  }
  next();
}

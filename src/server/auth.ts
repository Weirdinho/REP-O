import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, getMeta, rowToUser, setMeta, type DbUserRow } from './db.ts';
import type { User } from '../types/repwise.ts';

const JWT_SECRET = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export const USER_COOKIE_NAME = 'repwise_session';
export const ADMIN_COOKIE_NAME = 'repwise_admin_session';

export interface TokenPayload {
  sub: string;
  role: 'consumer' | 'admin' | 'content_manager';
  kind: 'user' | 'admin';
  exp: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replaceAll('-', '+').replaceAll('_', '/') + pad;
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function signToken(payload: Omit<TokenPayload, 'exp'>, ttlSec = 60 * 60 * 24 * 7): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  };
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest()
    );
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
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

export function setSessionCookie(req: Request, res: Response, name: string, token: string, maxAgeSec = 60 * 60 * 24 * 7): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  const existing = res.getHeader('Set-Cookie');
  const cookieLine = parts.join('; ');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieLine]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieLine]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieLine]);
  }
}

export function clearSessionCookie(req: Request, res: Response, name: string): void {
  setSessionCookie(req, res, name, '', 0);
}

export function extractToken(req: Request, cookieName: string): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const candidate = auth.slice(7).trim();
    if (candidate) return candidate;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[cookieName] ?? null;
}

export function verifyMutationOrigin(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  if (req.headers['x-requested-with'] === 'REPWISE-App') return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

export interface AuthedRequest extends Request {
  authUser?: User;
  adminRole?: 'admin' | 'content_manager';
}

export function requireUser(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!verifyMutationOrigin(req)) {
    res.status(403).json({ error: 'Cross-origin request blocked.' });
    return;
  }
  const token = extractToken(req, USER_COOKIE_NAME);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.kind !== 'user') {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub) as DbUserRow | undefined;
  if (!row) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }
  req.authUser = rowToUser(row);
  next();
}

export function optionalUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req, USER_COOKIE_NAME);
  if (token) {
    const payload = verifyToken(token);
    if (payload && payload.kind === 'user') {
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub) as DbUserRow | undefined;
      if (row) req.authUser = rowToUser(row);
    }
  }
  next();
}

export function isAdminClaimedOrEnvConfigured(): { envConfigured: boolean; claimed: boolean } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const claimedHash = getMeta('admin_passcode_hash');
  return {
    envConfigured: Boolean(envPass && envPass.length > 0),
    claimed: Boolean(claimedHash && claimedHash.length > 0),
  };
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const claimedHash = getMeta('admin_passcode_hash');
  if (!claimedHash) return false;
  return verifyPassword(passcode, claimedHash);
}

export function claimFirstAdminPasscode(passcode: string): boolean {
  const status = isAdminClaimedOrEnvConfigured();
  if (status.envConfigured || status.claimed) return false;
  setMeta('admin_passcode_hash', hashPassword(passcode));
  return true;
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!verifyMutationOrigin(req)) {
    res.status(403).json({ error: 'Cross-origin request blocked.' });
    return;
  }
  const token = extractToken(req, ADMIN_COOKIE_NAME);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.kind !== 'admin') {
    res.status(401).json({ error: 'Admin session expired or invalid.' });
    return;
  }
  req.adminRole = payload.role === 'content_manager' ? 'content_manager' : 'admin';
  next();
}

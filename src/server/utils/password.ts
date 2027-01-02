/**
 * Password hashing: scrypt with the settings OWASP lists for 32 MB of memory (N=2^15, r=8, p=3). The settings are part of the stored value, so they can
 * be raised later; hashes made with older settings keep working and are replaced the next time the person signs in.
 *
 * It runs outside the main thread, a few at a time: many sign-ins at once must not stop the server from answering everybody else.
 */
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { HttpError } from './http.ts';

const scrypt = promisify(crypto.scrypt) as (password: string, salt: string | Buffer, keylen: number, options: crypto.ScryptOptions) => Promise<Buffer>;
const LOG_N = 15, R = 8, P = 3, KEY = 64;
const MAX_LENGTH = 200;

const AT_ONCE = 2, MAX_WAITING = 60;
let running = 0;
const waiting: Array<() => void> = [];
async function oneOfFew<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) {
    if (waiting.length >= MAX_WAITING) throw new HttpError(503, 'Many people are signing in right now. Please try again in a moment.');
    await new Promise<void>((go) => waiting.push(go));
  } else running += 1;
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next(); else running -= 1;
  }
}
const derive = (password: string, salt: string | Buffer, logN: number, r: number, p: number) =>
  oneOfFew(() => scrypt(password, salt, KEY, { N: 2 ** logN, r, p, maxmem: 256 * 2 ** logN * r }));

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  return `$scrypt$${LOG_N}$${R}$${P}$${salt.toString('base64url')}$${(await derive(password, salt, LOG_N, R, P)).toString('base64url')}`;
}

function parse(stored: string): { salt: string | Buffer; key: Buffer; logN: number; r: number; p: number } | null {
  if (stored.startsWith('$scrypt$')) {
    const [, , n, r, p, salt, key] = stored.split('$');
    return key ? { salt: Buffer.from(salt, 'base64url'), key: Buffer.from(key, 'base64url'), logN: Number(n), r: Number(r), p: Number(p) } : null;
  }
  // Before January 2027: "<salt>:<hex>" with Node's default settings.
  const [salt, hex] = stored.split(':');
  return salt && hex ? { salt, key: Buffer.from(hex, 'hex'), logN: 14, r: 8, p: 1 } : null;
}

// Compared with when there is no such account or no password, so that the answer takes the same time.
const NOBODY = `$scrypt$${LOG_N}$${R}$${P}$${crypto.randomBytes(16).toString('base64url')}$${crypto.randomBytes(KEY).toString('base64url')}`;

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (password.length > MAX_LENGTH) return false;
  const known = parse(String(stored ?? '')), h = known ?? parse(NOBODY)!;
  const derived = await derive(password, h.salt, h.logN, h.r, h.p);
  // An older hash is a sixth of the work. The rest is done anyway, so the time does not tell how old (or whether there is) an account.
  if (h.logN === 14 && h.p === 1) await derive(password, NOBODY.slice(-22), 14, 8, 5);
  return derived.length === h.key.length && crypto.timingSafeEqual(derived, h.key) && known !== null;
}
/** True for a hash made with older, weaker settings. */
export const isOutdated = (stored: string | null | undefined): boolean => Boolean(stored) && !String(stored).startsWith(`$scrypt$${LOG_N}$${R}$${P}$`);

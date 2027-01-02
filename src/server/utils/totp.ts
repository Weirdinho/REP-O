/** Codes of authenticator apps (RFC 6238: SHA-1, 30 seconds, 6 digits), and the encryption of their secrets. */
import crypto from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP_SECONDS = 30;

export function base32(bytes: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; } value &= (1 << bits) - 1; }
  return bits ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}
export function fromBase32(text: string): Buffer {
  let bits = 0, value = 0; const out: number[] = [];
  for (const c of text.toUpperCase().replace(/[^A-Z2-7]/g, '')) { value = (value << 5) | ALPHABET.indexOf(c); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } value &= (1 << bits) - 1; }
  return Buffer.from(out);
}
export function codeAt(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', secret).update(counter).digest(), at = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/** The step a code belongs to, or null. One step either side, for clocks that are a little off. Steps up to `after` were used already. */
export function stepOf(secret: Buffer, code: string, after = 0, now = Date.now()): number | null {
  const current = Math.floor(now / 1000 / STEP_SECONDS), given = Buffer.from(code);
  let found: number | null = null;
  for (const step of [current - 1, current, current + 1]) {
    const want = Buffer.from(codeAt(secret, step));
    if (given.length === want.length && crypto.timingSafeEqual(given, want) && step > after) found = step;
  }
  return found;
}

/** AES-256-GCM: `iv.tag.data`. `bound` ties the value to its owner, so it cannot be moved to another record. */
export function seal(key: Buffer, data: Buffer, bound: string): string {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(bound));
  const body = Buffer.concat([c.update(data), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}
/** Null when it was changed, belongs to somebody else or was made with another key. */
export function unseal(key: Buffer, sealed: string, bound: string): Buffer | null {
  try {
    const [iv, tag, body] = sealed.split('.').map((x) => Buffer.from(x, 'base64url'));
    if (iv.length !== 12 || tag.length !== 16) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAAD(Buffer.from(bound)); d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]);
  } catch { return null; }
}

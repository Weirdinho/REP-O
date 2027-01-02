// What an authenticator app does, for tests that open the admin area.
import crypto from 'node:crypto';
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const bytes = (s) => { let v = 0, n = 0; const out = []; for (const c of s.replace(/[^A-Z2-7]/gi, '').toUpperCase()) { v = (v << 5) | A.indexOf(c); n += 5; if (n >= 8) { out.push((v >>> (n - 8)) & 255); n -= 8; } v &= (1 << n) - 1; } return Buffer.from(out); };
export const totp = (secret, shift = 0) => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + shift)); const m = crypto.createHmac('sha1', bytes(secret)).update(c).digest(), o = m[19] & 15; return String((m.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
/**
 * Passcode, second step (set up on the way if it is new) and the finished answer. `post(path, body)` sends as the signed-in person and returns
 * { s, j }. A code works once, so a second sign-in within 30 seconds uses the next one, which is accepted as a clock that runs ahead.
 */
export async function adminSignIn(post, passcode, { role, secret, shift = 0 } = {}) {
  let r = await post('/api/admin/login', { passcode, role, ...(secret ? { code: totp(secret, shift) } : {}) });
  if (r.j?.step === 'setup') { secret = r.j.secret; r = await post('/api/admin/second-step', { setupToken: r.j.setupToken, code: totp(secret) }); }
  return { ...r, secret, token: r.j?.token };
}

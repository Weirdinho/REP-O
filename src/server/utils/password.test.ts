import assert from 'node:assert/strict';
import { test } from 'node:test';
import crypto from 'node:crypto';
import { hashPassword, isOutdated, verifyPassword } from './password.ts';

test('a new hash says how it was made, is different every time, and only opens for its password', async () => {
  const [a, b] = await Promise.all([hashPassword('Kestrel7Lift'), hashPassword('Kestrel7Lift')]);
  assert.match(a, /^\$scrypt\$15\$8\$3\$[\w-]{22}\$[\w-]{86}$/);
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('Kestrel7Lift', a), true);
  assert.equal(await verifyPassword('kestrel7Lift', a), false);
  assert.equal(isOutdated(a), false);
});
test('hashes from before still work and are marked for replacement', async () => {
  const salt = crypto.randomBytes(16).toString('hex'), old = `${salt}:${crypto.scryptSync('Kestrel7Lift', salt, 64).toString('hex')}`;
  assert.equal(await verifyPassword('Kestrel7Lift', old), true);
  assert.equal(await verifyPassword('Kestrel7Lif', old), false);
  assert.equal(isOutdated(old), true);
});
test('no account, no password, damaged values and endless input are all simply "no"', async () => {
  for (const stored of [undefined, null, '', 'nonsense', '$scrypt$15$8$3$', ':']) assert.equal(await verifyPassword('Kestrel7Lift', stored), false);
  assert.equal(await verifyPassword('x'.repeat(100_000), await hashPassword('Kestrel7Lift')), false);
});
test('an unknown address takes as long as a known one, old hash or new', async () => {
  const salt = 'a'.repeat(32), old = `${salt}:${crypto.scryptSync('Kestrel7Lift', salt, 64).toString('hex')}`, fresh = await hashPassword('Kestrel7Lift');
  const time = async (stored: string | undefined) => { const all: number[] = []; for (let i = 0; i < 7; i++) { const t = performance.now(); await verifyPassword('wrong-one-1', stored); all.push(performance.now() - t); } return all.sort((x, y) => x - y)[3]; };
  const none = await time(undefined), a = await time(old), b = await time(fresh);
  for (const t of [a, b]) assert.ok(t / none > 0.6 && t / none < 1.67, `unknown ${none.toFixed(0)} ms, known ${t.toFixed(0)} ms`);
});

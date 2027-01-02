import assert from 'node:assert/strict';
import { test } from 'node:test';
import crypto from 'node:crypto';
import { base32, codeAt, fromBase32, seal, stepOf, unseal } from './totp.ts';

test('the codes are those of RFC 6238 (its SHA-1 examples, last six digits)', () => {
  const secret = Buffer.from('12345678901234567890');
  for (const [time, code] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']] as const) assert.equal(codeAt(secret, Math.floor(time / 30)), code);
});
test('base32 as authenticator apps write it', () => {
  assert.equal(base32(Buffer.from('foobar')), 'MZXW6YTBOI');
  for (let i = 0; i < 40; i++) { const b = crypto.randomBytes(i); assert.deepEqual(fromBase32(base32(b)), b); }
  assert.deepEqual(fromBase32('mzxw 6ytb oi'), Buffer.from('foobar'));
});
test('one step early or late is fine, two are not, and a used step never again', () => {
  const s = crypto.randomBytes(20), now = 1_800_000_000_000, step = now / 30_000;
  for (const d of [-1, 0, 1]) assert.equal(stepOf(s, codeAt(s, step + d), 0, now), step + d);
  for (const d of [-3, -2, 2, 3]) assert.equal(stepOf(s, codeAt(s, step + d), 0, now), null);
  assert.equal(stepOf(s, codeAt(s, step), step, now), null);
  for (const odd of ['', '12345', '1234567', 'abcdef']) assert.equal(stepOf(s, odd, 0, now), null);
});
test('a sealed secret opens only with its key, for its owner, unchanged', () => {
  const key = crypto.randomBytes(32), secret = crypto.randomBytes(20), sealed = seal(key, secret, 'usr-1');
  assert.deepEqual(unseal(key, sealed, 'usr-1'), secret);
  assert.ok(!sealed.includes(secret.toString('base64url')));
  assert.equal(unseal(key, sealed, 'usr-2'), null);
  assert.equal(unseal(crypto.randomBytes(32), sealed, 'usr-1'), null);
  const [iv, tag, body] = sealed.split('.'), other = Buffer.from(body, 'base64url'); other[0] ^= 1;
  assert.equal(unseal(key, [iv, tag, other.toString('base64url')].join('.'), 'usr-1'), null);
  assert.equal(unseal(key, [iv, tag.slice(0, 6), body].join('.'), 'usr-1'), null, 'a shortened tag is refused');
  for (const junk of ['', 'a', 'a.b', 'a.b.c']) assert.equal(unseal(key, junk, 'usr-1'), null);
});

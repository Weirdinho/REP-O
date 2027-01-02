import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KEY_SHAPE, RETRY_AFTER_MS, isCreate, isRepeatable, newRequestKey, sharedWhileRunning, withRetries } from './requestSafety.ts';

const fail = (status: number, name = 'Error') => Object.assign(new Error(`no ${status}`), { status, name });

test('credentials, administration and AI are never sent twice', () => {
  for (const p of ['/api/auth/login', '/api/account/password', '/api/account/delete', '/api/admin/users', '/api/ai/coach', '/api/food/recognize', '/api/workouts/ses-1/share', '/api/webhooks/stripe']) assert.equal(isRepeatable('POST', p), false, p);
  for (const p of ['/api/plans', '/api/nutrition/log', '/api/subscriptions/checkout', '/api/today']) assert.equal(isRepeatable('POST', p), true, p);
});
test('creating is recognised, changing an amount is not: two taps on +250 ml are two glasses', () => {
  assert.ok(isCreate('POST', '/api/plans') && isCreate('POST', '/api/subscriptions/checkout') && isCreate('POST', '/api/nutrition/meals'));
  assert.ok(!isCreate('PUT', '/api/nutrition/water') && !isCreate('POST', '/api/nutrition/log') && !isCreate('GET', '/api/plans') && !isCreate('POST', '/api/nutrition/meals/1/log'));
});
test('keys have the shape the server accepts and differ', () => {
  const keys = new Set(Array.from({ length: 200 }, newRequestKey));
  assert.equal(keys.size, 200);
  for (const k of keys) assert.match(k, KEY_SHAPE);
});
test('no answer and a restarting server are tried again, real answers are not', async () => {
  const waits: number[] = [], sleep = async (ms: number) => void waits.push(ms);
  let n = 0;
  assert.equal(await withRetries(async () => { if (++n < 3) throw fail(n === 1 ? 0 : 503); return 'ok'; }, { allowed: true, sleep }), 'ok');
  assert.deepEqual(waits, [...RETRY_AFTER_MS]);
  for (const s of [400, 401, 403, 409, 422, 429, 500]) { n = 0; await assert.rejects(withRetries(async () => { n++; throw fail(s); }, { allowed: true, sleep })); assert.equal(n, 1, String(s)); }
});
test('it gives up after the last waiting time, when offline, when cancelled, when too slow, and when not allowed', async () => {
  const sleep = async () => undefined, count = async (err: Error, o: object) => { let n = 0; await assert.rejects(withRetries(async () => { n++; throw err; }, { allowed: true, sleep, ...o })); return n; };
  assert.equal(await count(fail(0), {}), 1 + RETRY_AFTER_MS.length);
  assert.equal(await count(fail(0), { online: () => false }), 1);
  assert.equal(await count(fail(0, 'AbortError'), {}), 1);
  assert.equal(await count(fail(0, 'SlowError'), {}), 1);
  assert.equal(await count(fail(0), { allowed: false }), 1);
  assert.equal(await count(fail(0), { stopped: () => true }), 1);
});
test('a second tap while the first is running shares its answer; afterwards it is a new request', async () => {
  const running = new Map<string, Promise<unknown>>();
  let n = 0, go = () => {};
  const start = () => new Promise<number>((r) => { n++; go = () => r(n); });
  const a = sharedWhileRunning(running, 'k', start), b = sharedWhileRunning(running, 'k', start);
  go();
  assert.deepEqual([await a, await b, n], [1, 1, 1]);
  const c = sharedWhileRunning(running, 'k', start); go();
  assert.equal(await c, 2);
  assert.equal(running.size, 0);
});

/** Repeated requests against a real database, through a real Express server. Skipped unless TEST_MONGODB_URI is set (name must contain "test"). */
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import { IdempotencyKeyModel } from '../models/index.ts';
import { answeredBefore, waiting } from '../middleware/idempotency.ts';
import { errorHandler } from '../middleware/errorHandler.ts';
import { HttpError, route } from '../utils/http.ts';

const uri = process.env.TEST_MONGODB_URI, skip = !uri, tag = Math.random().toString(36).slice(2, 7);
let server: Server, base = '', work = 0, gate: Promise<unknown> | null = null, fail: number | null = null;

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!); await IdempotencyKeyModel.init();
  const app = express();
  app.use(express.json());
  app.use(route(async (req, res, next) => { req.authUser = { id: `${tag}-${req.get('x-user') ?? 'a'}` }; if (!(await answeredBefore(req, res))) next(); }));
  app.all('*', route(async (req, res) => { const n = ++work; if (gate) await gate; if (fail) throw new HttpError(fail, 'no'); res.status(201).json({ n, got: req.body }); }));
  app.use(errorHandler);
  await new Promise<void>((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => {
  if (skip) return;
  await new Promise((r) => server.close(r));
  await IdempotencyKeyModel.deleteMany({ userId: { $regex: `^${tag}-` } });
  await mongoose.disconnect();
});
const send = async (key: string | null, o: { path?: string; body?: unknown; user?: string; method?: string } = {}) => {
  const method = o.method ?? 'POST', r = await fetch(`${base}${o.path ?? '/api/plans'}`, { method, headers: { 'Content-Type': 'application/json', 'x-user': o.user ?? 'a', ...(key ? { 'Idempotency-Key': key } : {}) }, ...(method === 'GET' ? {} : { body: JSON.stringify(o.body ?? { title: 'Push' }) }) });
  return { status: r.status, body: await r.json() as Record<string, unknown>, replay: r.headers.get('idempotent-replay') };
};
const settle = () => new Promise((r) => setTimeout(r, 60));

test('the same request again gets the first answer and is not done again', { skip }, async () => {
  const at = work, a = await send('key-same-01'); await settle(); const b = await send('key-same-01');
  assert.deepEqual([a.status, b.status, b.replay, work - at], [201, 201, 'true', 1]);
  assert.deepEqual(b.body, a.body);
});
test('two at the same moment: one works, the other waits for its answer', { skip }, async () => {
  const at = work; let open = () => {}; gate = new Promise<void>((r) => { open = r; });
  const both = [send('key-race-01'), send('key-race-01')]; await settle(); open(); gate = null;
  const [a, b] = await Promise.all(both);
  assert.equal(work - at, 1); assert.deepEqual(a.body, b.body);
});
test('no key, a new key, a read: always done', { skip }, async () => {
  const at = work; await send(null); await send(null); await send('key-new-001'); await send('key-new-002'); await send('key-new-001', { method: 'GET' });
  assert.equal(work - at, 5);
});
test('a key belongs to one request and one person', { skip }, async () => {
  await send('key-own-001'); await settle();
  assert.equal((await send('key-own-001', { body: { title: 'Pull' } })).status, 422);
  const at = work, other = await send('key-own-001', { user: 'b' });
  assert.deepEqual([other.status, other.replay, work - at], [201, null, 1]);
});
test('after a failure the same key really tries again', { skip }, async () => {
  fail = 503; assert.equal((await send('key-fail-01')).status, 503); fail = null; await settle();
  const again = await send('key-fail-01');
  assert.deepEqual([again.status, again.replay], [201, null]);
});
test('a request that died with its server is taken over', { skip }, async () => {
  await send('key-dead-01'); await settle();
  await IdempotencyKeyModel.updateMany({ userId: `${tag}-a`, state: 'done' }, { $set: { state: 'running', startedAt: new Date(Date.now() - 120_000) } });
  const at = work, r = await send('key-dead-01');
  assert.deepEqual([r.status, work - at], [201, 1]);
});
test('still running after the patience is over: a clear answer, not a second effect', { skip }, async () => {
  const total = waiting.totalMs; waiting.totalMs = 300; const at = work; let open = () => {}; gate = new Promise<void>((r) => { open = r; });
  const first = send('key-slow-01'); await settle(); const second = await send('key-slow-01'); open(); gate = null; waiting.totalMs = total;
  assert.deepEqual([second.status, second.body.code, work - at], [409, 'IN_PROGRESS', 1]); assert.equal((await first).status, 201);
});
test('passwords and account changes are never kept; a malformed key is refused', { skip }, async () => {
  const at = work; await send('key-acc-0001', { path: '/api/account/password' }); await send('key-acc-0001', { path: '/api/account/password' });
  assert.equal(work - at, 2); assert.equal((await send('bad key!')).status, 400);
});

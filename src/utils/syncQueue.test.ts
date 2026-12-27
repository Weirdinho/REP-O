import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SyncRunner, attemptEntry, backoffMs, classifyFailure, dueEntries, enqueue, loadQueue, newClientId, processQueue, queueKey,
  type QueuedWorkout, type StorageLike,
} from './syncQueue.ts';

const memStorage = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};
const entry = (id: string, createdAt = 1): QueuedWorkout => ({
  clientId: id, payload: { clientId: id, title: 'Push' }, title: 'Push', createdAt, attempts: 0, nextAttemptAt: 0, status: 'pending',
});
const httpErr = (status: number, msg = 'err') => Object.assign(new Error(msg), { status });

test('newClientId matches the server rule and is unique', () => {
  const ids = new Set(Array.from({ length: 200 }, () => newClientId()));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{8,64}$/);
});

test('backoff grows exponentially and is capped', () => {
  assert.equal(backoffMs(1), 2000);
  assert.equal(backoffMs(2), 4000);
  assert.equal(backoffMs(4), 16000);
  assert.equal(backoffMs(50), 5 * 60_000);
});

test('classifyFailure: network and 5xx retry, 4xx rejects, auth retries', () => {
  assert.equal(classifyFailure(new TypeError('Failed to fetch')), 'retry');
  assert.equal(classifyFailure(httpErr(500)), 'retry');
  assert.equal(classifyFailure(httpErr(503)), 'retry');
  assert.equal(classifyFailure(httpErr(429)), 'retry');
  assert.equal(classifyFailure(httpErr(408)), 'retry');
  assert.equal(classifyFailure(httpErr(401)), 'retry');
  assert.equal(classifyFailure(httpErr(400)), 'reject');
  assert.equal(classifyFailure(httpErr(422)), 'reject');
  assert.equal(classifyFailure(httpErr(404)), 'reject');
  assert.equal(classifyFailure(null), 'retry');
});

test('enqueue persists, dedupes by clientId, per user', () => {
  const st = memStorage();
  assert.equal(enqueue(st, 'u1', entry('aaaaaaaa')), true);
  assert.equal(enqueue(st, 'u1', entry('aaaaaaaa')), true);
  assert.equal(loadQueue(st, 'u1').length, 1);
  assert.equal(loadQueue(st, 'u2').length, 0);
  st.data.set(queueKey('u3'), '{bad');
  assert.deepEqual(loadQueue(st, 'u3'), []);
});

test('failing storage reports false instead of throwing', () => {
  const boom: StorageLike = { getItem: () => null, setItem() { throw new Error('quota'); }, removeItem() {} };
  assert.equal(enqueue(boom, 'u1', entry('aaaaaaaa')), false);
});

test('success removes the entry; network failure keeps it with backoff', async () => {
  const st = memStorage();
  enqueue(st, 'u', entry('aaaaaaaa'));
  let t = 1000;
  const fail = await attemptEntry({ storage: st, userId: 'u', send: async () => { throw new TypeError('offline'); }, now: () => t }, loadQueue(st, 'u')[0]);
  assert.equal(fail.kind, 'retry');
  const [kept] = loadQueue(st, 'u');
  assert.equal(kept.attempts, 1);
  assert.equal(kept.nextAttemptAt, 1000 + 2000);
  assert.equal(dueEntries(loadQueue(st, 'u'), 2000).length, 0);
  assert.equal(dueEntries(loadQueue(st, 'u'), 3000).length, 1);
  assert.equal(dueEntries(loadQueue(st, 'u'), 2000, true).length, 1);
  t = 5000;
  const ok = await attemptEntry({ storage: st, userId: 'u', send: async () => ({ session: {} }), now: () => t }, kept);
  assert.equal(ok.kind, 'synced');
  assert.equal(loadQueue(st, 'u').length, 0);
});

test('5xx retried, 400 becomes rejected and is never retried', async () => {
  const st = memStorage();
  enqueue(st, 'u', entry('aaaaaaaa'));
  const o1 = await processQueue({ storage: st, userId: 'u', send: async () => { throw httpErr(502, 'Bad gateway'); }, now: () => 0 });
  assert.equal(o1[0].kind, 'retry');
  assert.equal(loadQueue(st, 'u')[0].status, 'pending');
  const o2 = await processQueue({ storage: st, userId: 'u', force: true, send: async () => { throw httpErr(400, 'Reps must be a number'); }, now: () => 0 });
  assert.equal(o2[0].kind, 'rejected');
  const [rej] = loadQueue(st, 'u');
  assert.equal(rej.status, 'rejected');
  assert.equal(rej.error, 'Reps must be a number');
  let calls = 0;
  const o3 = await processQueue({ storage: st, userId: 'u', force: true, send: async () => { calls++; return {}; }, now: () => 1e9 });
  assert.equal(o3.length, 0);
  assert.equal(calls, 0);
  assert.equal(loadQueue(st, 'u').length, 1); // still visible
});

test('processQueue goes oldest first and stops at a network failure', async () => {
  const st = memStorage();
  enqueue(st, 'u', entry('bbbbbbbb', 2));
  enqueue(st, 'u', entry('aaaaaaaa', 1));
  const seen: string[] = [];
  const out = await processQueue({
    storage: st, userId: 'u', now: () => 0,
    send: async (p) => { seen.push(String(p.clientId)); throw new TypeError('offline'); },
  });
  assert.deepEqual(seen, ['aaaaaaaa']);
  assert.equal(out.length, 1);
});

test('runner.submit: persists first, returns queued when offline, synced when online', async () => {
  const st = memStorage();
  let online = false;
  const sent: string[] = [];
  const r = new SyncRunner();
  r.configure({
    storage: st, userId: 'u', now: () => 10,
    send: async (p) => { if (!online) throw new TypeError('offline'); sent.push(String(p.clientId)); return { session: { id: 's1' } }; },
  });
  const o = await r.submit({ clientId: 'cccccccc', title: 'x' }, 'Push');
  assert.equal(o.status, 'queued');
  assert.equal(r.getState().pending, 1);
  assert.equal(loadQueue(st, 'u').length, 1);
  online = true;
  const synced: string[] = [];
  r.onSynced((s) => synced.push(s.clientId));
  await r.flush(true);
  assert.deepEqual(sent, ['cccccccc']);
  assert.deepEqual(synced, ['cccccccc']);
  assert.equal(r.getState().pending, 0);
  assert.ok(r.getState().lastSyncedAt !== null);
  r.configure(null);
});

test('runner: two simultaneous flushes send once; submit + flush do not double send', async () => {
  const st = memStorage();
  let calls = 0;
  const r = new SyncRunner();
  r.configure({
    storage: st, userId: 'u', now: () => 0,
    send: async () => { calls++; await new Promise((res) => setTimeout(res, 10)); return {}; },
  });
  enqueue(st, 'u', entry('dddddddd'));
  r.refresh();
  await Promise.all([r.flush(true), r.flush(true)]);
  assert.equal(calls, 1);
  const p = r.submit({ clientId: 'eeeeeeee' }, 'x');
  await r.flush(true); // entry is in flight via submit: skipped
  await p;
  assert.equal(calls, 2);
  r.configure(null);
});

test('runner.submit: 400 is returned to the caller and not kept in the queue', async () => {
  const st = memStorage();
  const r = new SyncRunner();
  r.configure({ storage: st, userId: 'u', send: async () => { throw httpErr(400, 'Weight (kg) must be a number'); } });
  const o = await r.submit({ clientId: 'ffffffff' }, 'x');
  assert.equal(o.status, 'rejected');
  assert.equal(loadQueue(st, 'u').length, 0);
  r.configure(null);
});

test('runner.submit: unusable storage still sends and reports storage_failed when offline', async () => {
  const boom: StorageLike = { getItem: () => null, setItem() { throw new Error('quota'); }, removeItem() {} };
  const r = new SyncRunner();
  r.configure({ storage: boom, userId: 'u', send: async () => { throw new TypeError('offline'); } });
  assert.equal((await r.submit({ clientId: 'gggggggg' }, 'x')).status, 'storage_failed');
  r.configure({ storage: boom, userId: 'u', send: async () => ({ ok: 1 }) });
  assert.equal((await r.submit({ clientId: 'hhhhhhhh' }, 'x')).status, 'synced');
  r.configure(null);
});

test('rejected entries after a later sync stay visible until dismissed', async () => {
  const st = memStorage();
  enqueue(st, 'u', entry('iiiiiiii'));
  const r = new SyncRunner();
  r.configure({ storage: st, userId: 'u', send: async () => { throw httpErr(400, 'Nope'); } });
  await r.flush(true);
  assert.equal(r.getState().rejected.length, 1);
  assert.equal(r.getState().pending, 0);
  r.dismiss('iiiiiiii');
  assert.equal(r.getState().rejected.length, 0);
  r.configure(null);
});

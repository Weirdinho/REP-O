import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { counter, networkBudget, person, rateLimit, withinBudget } from './rateLimit.ts';

const uri = process.env.TEST_MONGODB_URI;

function call(mw: any, ip = '1.1.1.1', extra = '') {
  return new Promise<{ status: number; retry?: string }>((resolve) => {
    const res: any = { headers: {}, setHeader(k: string, v: string) { this.headers[k] = v; }, status(c: number) { this.code = c; return this; }, json() { resolve({ status: this.code, retry: this.headers['Retry-After'] }); } };
    mw({ ip, extra } as any, res, () => resolve({ status: 200 }));
  });
}

test('memory fallback: allows up to the limit, then 429 with Retry-After, per ip', async () => {
  const mw = rateLimit(2, 60_000);
  assert.equal((await call(mw)).status, 200);
  assert.equal((await call(mw)).status, 200);
  const blocked = await call(mw);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.retry) >= 1);
  assert.equal((await call(mw, '2.2.2.2')).status, 200);
});

test('people who share an address do not share a limit; one person does not get another by moving', async () => {
  const at = (ip: string, id?: string) => ({ ip, ...(id ? { authUser: { id } } : {}) }) as any;
  assert.equal(person(at('1.1.1.1', 'usr-1')), person(at('9.9.9.9', 'usr-1')));
  assert.notEqual(person(at('1.1.1.1', 'usr-1')), person(at('1.1.1.1', 'usr-2')));
  assert.equal(person(at('1.1.1.1')), person(at('1.1.1.1')));
});

test('a counter can be asked directly, and a success is taken back', async () => {
  const c = counter('t-direct', 2, 60_000);
  assert.equal((await c.hit('a')).over, false);
  await c.undo('a');
  for (const over of [false, false, true]) assert.equal((await c.hit('a')).over, over);
  assert.equal((await c.hit('b')).over, false);
  await c.clear('a');
  assert.equal((await c.hit('a')).over, false);
});

test('the wide budget: far above ordinary use, lower for changes, and not shared', async () => {
  const req = (method: string, id: string) => ({ method, ip: '3.3.3.3', authUser: { id } }) as any;
  for (let i = 0; i < 200; i++) await withinBudget(req('POST', 'busy'));
  await assert.rejects(withinBudget(req('POST', 'busy')), (e: any) => e.status === 429 && e.extra.retryAfter >= 1);
  await withinBudget(req('GET', 'busy')); // reading still works
  await withinBudget(req('POST', 'somebody-else'));
  let last: any; for (let i = 0; i < 3601; i++) networkBudget({ method: 'GET', ip: '4.4.4.4' } as any, {} as any, (e) => { last = e; });
  assert.equal(last?.status, 429);
});

test('shared store: counters live in MongoDB, so a second limiter instance sees them', { skip: !uri }, async () => {
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  try {
    await mongoose.connection.collection('ratelimits').deleteMany({});
    const a = rateLimit(3, 60_000);
    for (let i = 0; i < 3; i++) assert.equal((await call(a)).status, 200);
    assert.equal((await call(a)).status, 429);
    const row = await mongoose.connection.collection('ratelimits').findOne({});
    assert.ok(row && row.count === 4 && row.expiresAt instanceof Date);
    assert.ok(!JSON.stringify(row).includes('1.1.1.1'), 'the address itself is not stored');
    // A different limiter (different route) has its own counter.
    const b = rateLimit(3, 60_000);
    assert.equal((await call(b)).status, 200);
    // An expired window starts again.
    await mongoose.connection.collection('ratelimits').updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await call(a)).status, 200);
  } finally {
    await mongoose.connection.collection('ratelimits').deleteMany({});
    await mongoose.disconnect();
  }
});

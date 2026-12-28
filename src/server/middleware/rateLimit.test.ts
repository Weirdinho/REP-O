import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { rateLimit } from './rateLimit.ts';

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

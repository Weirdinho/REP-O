/** "Continue with Google", with a stand-in for Google, over real HTTP. Skipped unless TEST_MONGODB_URI is set. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import express from 'express';
import mongoose from 'mongoose';
import { initAuthSecret } from '../auth.ts';
import { errorHandler } from '../middleware/errorHandler.ts';
import { ActionTokenModel, UserModel } from '../models/index.ts';
import { authRouter } from '../routes/auth.ts';

const uri = process.env.TEST_MONGODB_URI, skip = !uri, tag = Math.random().toString(36).slice(2, 8);
process.env.GOOGLE_CLIENT_ID = 'client-standin'; process.env.GOOGLE_CLIENT_SECRET = 'secret-standin'; process.env.JWT_SECRET = 'testsecret_testsecret_testsecret_1234';
let server: Server, base = '', who = { sub: `g-${tag}`, email: `${tag}@example.com`, name: 'Ada' };
const real = globalThis.fetch;
before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  await initAuthSecret();
  await Promise.all([UserModel.init(), ActionTokenModel.init()]);
  globalThis.fetch = ((url: any, init: any) => (String(url).startsWith('https://oauth2.googleapis.com/')
    ? Promise.resolve(new Response(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify({ aud: 'client-standin', email_verified: true, ...who })).toString('base64url')}.x` })))
    : real(url, init))) as typeof fetch;
  const app = express(); app.use(express.json()); app.use('/api/auth', authRouter); app.use(errorHandler);
  await new Promise<void>((go) => { server = app.listen(0, '127.0.0.1', () => go()); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/auth`;
});
after(async () => { globalThis.fetch = real; if (skip) return; server.close(); await UserModel.deleteMany({ email: new RegExp(tag) }); await mongoose.disconnect(); });

const cookiesOf = (r: Response) => r.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
async function start(query = '') {
  const r = await fetch(`${base}/google${query}`, { redirect: 'manual' });
  return { cookie: cookiesOf(r), state: new URL(r.headers.get('location')!).searchParams.get('state')! };
}
const back = (cookie: string, state: string) => fetch(`${base}/google/callback?code=abc&state=${state}`, { redirect: 'manual', headers: { Cookie: cookie } });
const exchange = (body: unknown) => fetch(`${base}/google/exchange`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('the code handed to the phone app is worth nothing to another app that caught the link', { skip }, async () => {
  const verifier = crypto.randomBytes(32).toString('hex'), challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const s = await start(`?app=1&challenge=${challenge}`), link = new URL((await back(s.cookie, s.state)).headers.get('location')!);
  assert.equal(link.protocol, 'repwise:');
  const uid = link.searchParams.get('uid'), code = link.searchParams.get('code');
  assert.equal((await exchange({ uid, code })).status, 400, 'without the secret');
  assert.equal((await exchange({ uid, code, verifier: 'x'.repeat(64) })).status, 400, 'with a wrong one');
  const right = await exchange({ uid, code, verifier });
  assert.equal(right.status, 200);
  assert.ok(((await right.json()) as { token: string }).token);
  assert.equal((await exchange({ uid, code, verifier })).status, 400, 'and only once');
});
test('an app from before this still signs in', { skip }, async () => {
  const s = await start('?app=1'), link = new URL((await back(s.cookie, s.state)).headers.get('location')!);
  assert.equal((await exchange({ uid: link.searchParams.get('uid'), code: link.searchParams.get('code') })).status, 200);
});
test('an answer from Google that nobody here asked for is refused', { skip }, async () => {
  const s = await start(), other = await start();
  for (const r of [await back('', s.state), await back(s.cookie, other.state), await back(s.cookie, '')]) assert.match(r.headers.get('location')!, /auth_error=google/);
  const ok = await back(s.cookie, s.state);
  assert.equal(ok.headers.get('location'), '/');
  assert.match(cookiesOf(ok), /repwise_session=/);
});
test('an email address that moved to another Google account does not open the old account', { skip }, async () => {
  const mine = who; who = { ...mine, sub: `other-${tag}` };
  const s = await start(), r = await back(s.cookie, s.state);
  assert.match(r.headers.get('location')!, /auth_error=google/);
  who = mine;
});
test('whoever registered an address without confirming it loses the account to its real owner', { skip }, async () => {
  const email = `squat-${tag}@example.com`, u = await UserModel.create({ name: 'Squatter', email, passwordHash: 'x:y', profile: { name: 'Squatter' } }), mine = who;
  who = { sub: `owner-${tag}`, email, name: 'Owner' };
  const s = await start(); await back(s.cookie, s.state); who = mine;
  const after = await UserModel.findById(u._id).select('+passwordHash').lean();
  assert.deepEqual([after!.passwordHash, after!.tokenVersion, after!.emailVerified], [undefined, 1, true]);
});

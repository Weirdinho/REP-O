/** Push, win-back and digest behaviour against a real MongoDB with a fake push service and mailer. Skipped unless TEST_MONGODB_URI is set. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { CardioSessionModel, NotificationModel, NotificationPrefModel, PushDeliveryModel, PushDeviceModel, UserModel, WorkoutSessionModel } from '../models/index.ts';
import { deleteAccount } from './account.ts';
import { runWeeklyDigests, unsubscribeByToken, unsubscribeToken } from './digest.ts';
import { notify } from './notifications.ts';
import { deliverPush, processReceipts, registerDevice, releaseDeferred, setPushFetch, unregisterDevice } from './push.ts';
import { runWinback } from './scheduler.ts';
import { config } from '../config.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const sfx = Math.random().toString(36).slice(2, 7);
const TOKEN = (n: number) => `ExponentPushToken[testtoken${sfx}${n}abcdef]`;
const day = 86_400_000;
const users: string[] = [];
const newUser = async (name: string, extra: Record<string, unknown> = {}) => {
  const id = `usr-p${sfx}${users.length}`;
  users.push(id);
  await UserModel.collection.insertOne({ _id: id as any, name, email: `${id}@test.example`, emailVerified: true, planTier: 'free', subscriptionStatus: 'free', role: 'consumer', createdAt: new Date(), lastSeenAt: new Date(Date.now() - 200 * day), profile: {}, ...extra });
  await NotificationPrefModel.updateOne({ _id: id }, { $set: { timezone: 'Africa/Lagos' } }, { upsert: true });
  return id;
};

// Fake Expo push service
let sent: any[] = [];
let receipts: Record<string, any> = {};
let nextTicket: (m: any, i: number) => any = (_m, i) => ({ status: 'ok', id: `tk-${sfx}-${Date.now()}-${i}` });
const fakeFetch = (async (url: string, init: any) => {
  const body = JSON.parse(init.body);
  if (String(url).endsWith('/send')) {
    sent.push(...body);
    return { ok: true, json: async () => ({ data: body.map(nextTicket) }) } as Response;
  }
  return { ok: true, json: async () => ({ data: receipts }) } as Response;
}) as unknown as typeof fetch;

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i, 'TEST_MONGODB_URI must point at a database with "test" in its name');
  await mongoose.connect(uri!);
  await Promise.all([PushDeliveryModel.init(), PushDeviceModel.init(), NotificationModel.init()]);
  setPushFetch(fakeFetch);
});
after(async () => {
  if (skip) return;
  setPushFetch(null);
  const f = { userId: { $in: users } };
  await Promise.all([
    PushDeviceModel.collection.deleteMany(f), PushDeliveryModel.collection.deleteMany(f), NotificationModel.collection.deleteMany(f),
    WorkoutSessionModel.collection.deleteMany(f), CardioSessionModel.collection.deleteMany(f),
    NotificationPrefModel.collection.deleteMany({ _id: { $in: users } as any }), UserModel.collection.deleteMany({ _id: { $in: users } as any }),
  ]);
  await mongoose.disconnect();
});

const note = (userId: string, category: any, key: string, extra: Record<string, unknown> = {}) =>
  ({ id: `ntf-${key}-${userId}`, category, title: `T ${key}`, body: 'B', link: { tab: 'workouts' }, read: false, createdAt: new Date().toISOString(), ...extra });
const NOON = new Date('2026-12-28T12:00:00Z'); // 13:00 in Lagos, a Monday

test('device registration validates tokens and moves a token to whoever is signed in now', { skip }, async () => {
  const a = await newUser('A'); const b = await newUser('B');
  await assert.rejects(() => registerDevice(a, 'not-a-token', 'ios'));
  await assert.rejects(() => registerDevice(a, TOKEN(1), 'windows'));
  await registerDevice(a, TOKEN(1), 'ios');
  await registerDevice(b, TOKEN(1), 'ios'); // same phone, new account
  assert.equal(await PushDeviceModel.countDocuments({ token: TOKEN(1) }), 1);
  assert.equal((await PushDeviceModel.findOne({ token: TOKEN(1) }).lean())?.userId, b);
  await unregisterDevice(a, TOKEN(1)); // a no longer owns it: no effect
  assert.equal(await PushDeviceModel.countDocuments({ token: TOKEN(1) }), 1);
  await unregisterDevice(b, TOKEN(1));
  assert.equal(await PushDeviceModel.countDocuments({ token: TOKEN(1) }), 0);
});

test('a push is sent with the deep link, recorded in history, and only once per notification', { skip }, async () => {
  const u = await newUser('C'); await registerDevice(u, TOKEN(2), 'android'); sent = [];
  const n = note(u, 'scheduled_workout', 'a');
  await deliverPush(u, n as any, NOON);
  await deliverPush(u, n as any, NOON); // retry or second server
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].data.link, { tab: 'workouts' });
  assert.equal(sent[0].data.notificationId, n.id);
  const rows = await PushDeliveryModel.find({ userId: u }).lean();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'sent');
  assert.equal(rows[0].tickets.length, 1);
});

test('confirmations of something the person just did stay in-app only', { skip }, async () => {
  const u = await newUser('D'); await registerDevice(u, TOKEN(3), 'ios'); sent = [];
  for (const c of ['workout_complete', 'personal_record', 'badge']) await deliverPush(u, note(u, c, c) as any, NOON);
  assert.equal(sent.length, 0);
  assert.equal(await PushDeliveryModel.countDocuments({ userId: u }), 0);
});

test('push off, category off or no phone: no push, in-app notification still created', { skip }, async () => {
  const u = await newUser('E');
  sent = [];
  await notify(u, { category: 'milestone', title: 'M', dedupeKey: `m-${sfx}` }); // no device
  await registerDevice(u, TOKEN(4), 'ios');
  await NotificationPrefModel.updateOne({ _id: u }, { $set: { pushEnabled: false } });
  await notify(u, { category: 'milestone', title: 'M2', dedupeKey: `m2-${sfx}` });
  await NotificationPrefModel.updateOne({ _id: u }, { $set: { pushEnabled: true, disabled: ['challenge_update'] } });
  await notify(u, { category: 'challenge_update', title: 'disabled category', dedupeKey: `m3-${sfx}` });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(sent.length, 0);
  assert.equal(await NotificationModel.countDocuments({ userId: u }), 2, 'switched-off category creates nothing; the others are in-app');
});

test('quiet hours hold a push until they end; billing is never held', { skip }, async () => {
  const u = await newUser('F'); await registerDevice(u, TOKEN(5), 'ios'); sent = [];
  const night = new Date('2026-12-28T21:30:00Z'); // 22:30 Lagos
  await deliverPush(u, note(u, 'workout_reminder', 'q') as any, night);
  assert.equal(sent.length, 0);
  const held = await PushDeliveryModel.findOne({ userId: u }).lean();
  assert.equal(held?.status, 'deferred');
  const after = held!.sendAfter!;
  assert.ok(after > night && after.getTime() - night.getTime() < 9 * 3_600_000, 'ends at 07:00 local');
  assert.equal(await releaseDeferred(new Date(after.getTime() - 60_000)), 0, 'not yet');
  await NotificationModel.collection.insertOne({ _id: `ntf-q-${u}` as any, userId: u, category: 'workout_reminder', title: 'T q', body: 'B', link: { tab: 'workouts' }, createdAt: new Date(night), expiresAt: new Date(Date.now() + day) });
  assert.equal(await releaseDeferred(new Date(after.getTime() + 60_000)), 1);
  assert.equal(sent.length, 1);
  assert.equal((await PushDeliveryModel.findOne({ userId: u }).lean())?.status, 'sent');
  // billing at night: sent immediately
  sent = [];
  await deliverPush(u, note(u, 'billing', 'bill') as any, night);
  assert.equal(sent.length, 1);
});

test('a stale deferred push (already read) is dropped instead of sent', { skip }, async () => {
  const u = await newUser('G'); await registerDevice(u, TOKEN(6), 'ios'); sent = [];
  const night = new Date('2026-12-28T21:30:00Z');
  await deliverPush(u, note(u, 'scheduled_workout', 'stale') as any, night);
  await NotificationModel.collection.insertOne({ _id: `ntf-stale-${u}` as any, userId: u, category: 'scheduled_workout', title: 'x', createdAt: night, readAt: new Date(), expiresAt: new Date(Date.now() + day) });
  const d = (await PushDeliveryModel.findOne({ userId: u }).lean())!;
  await releaseDeferred(new Date(d.sendAfter!.getTime() + 60_000));
  assert.equal(sent.length, 0);
  assert.equal((await PushDeliveryModel.findOne({ userId: u }).lean())?.status, 'skipped');
});

test('at most 1 non-transactional push per day and 3 per week; billing does not use the allowance', { skip }, async () => {
  const u = await newUser('H'); await registerDevice(u, TOKEN(7), 'ios'); sent = [];
  await deliverPush(u, note(u, 'milestone', '1') as any, NOON);
  await deliverPush(u, note(u, 'challenge_update', '2') as any, NOON);
  assert.equal(sent.length, 1);
  assert.equal((await PushDeliveryModel.findOne({ userId: u, notificationId: `ntf-2-${u}` }).lean())?.reason, 'daily_cap');
  await deliverPush(u, note(u, 'billing', '3') as any, NOON);
  assert.equal(sent.length, 2, 'billing always goes');
  // days 2 and 3 each allow one more; day 4 is stopped by the weekly cap
  await deliverPush(u, note(u, 'milestone', '4') as any, new Date(NOON.getTime() + day));
  await deliverPush(u, note(u, 'milestone', '5') as any, new Date(NOON.getTime() + 2 * day));
  const r = await deliverPush(u, note(u, 'milestone', '6') as any, new Date(NOON.getTime() + 3 * day));
  assert.equal(sent.length, 4);
  assert.equal((await PushDeliveryModel.findOne({ userId: u, notificationId: `ntf-6-${u}` }).lean())?.reason, 'weekly_cap');
});

test('a token the push service rejects is disabled and not used again', { skip }, async () => {
  const u = await newUser('I'); await registerDevice(u, TOKEN(8), 'ios'); sent = [];
  nextTicket = () => ({ status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } });
  await deliverPush(u, note(u, 'billing', 'dead1') as any, NOON);
  nextTicket = (_m, i) => ({ status: 'ok', id: `tk-${i}` });
  assert.equal((await PushDeviceModel.findOne({ token: TOKEN(8) }).lean())?.disabledReason, 'DeviceNotRegistered');
  assert.equal((await PushDeliveryModel.findOne({ userId: u }).lean())?.status, 'failed');
  sent = [];
  await deliverPush(u, note(u, 'billing', 'dead2') as any, NOON);
  assert.equal(sent.length, 0, 'no active device left');
  await registerDevice(u, TOKEN(8), 'ios'); // the app registering again re-enables it
  assert.equal((await PushDeviceModel.findOne({ token: TOKEN(8) }).lean())?.disabledAt, undefined);
});

test('delivery receipts disable tokens the phone vendor later rejects', { skip }, async () => {
  const u = await newUser('J'); await registerDevice(u, TOKEN(9), 'ios'); sent = [];
  nextTicket = () => ({ status: 'ok', id: `tk-rcpt-${sfx}` });
  await deliverPush(u, note(u, 'billing', 'r') as any, new Date(Date.now() - 30 * 60_000));
  nextTicket = (_m, i) => ({ status: 'ok', id: `tk-${i}` });
  receipts = { [`tk-rcpt-${sfx}`]: { status: 'error', details: { error: 'DeviceNotRegistered' } } };
  assert.ok((await processReceipts(new Date())) >= 1);
  assert.ok((await PushDeviceModel.findOne({ token: TOKEN(9) }).lean())?.disabledAt);
  assert.equal(await processReceipts(new Date()), 0, 'checked once');
  receipts = {};
});

test('win-back: one gentle message per lapse, at 10 and 30 days, never for new or recently active people', { skip }, async () => {
  const mkSession = (userId: string, ago: number) => WorkoutSessionModel.collection.insertOne({ _id: `s-${userId}-${ago}` as any, userId, title: 't', durationSec: 600, completedAt: new Date(NOON.getTime() - ago * day), exercises: [], newPRs: [] });
  const lapsed = await newUser('L'); const recent = await newUser('R'); const fresh = await newUser('N'); const off = await newUser('O');
  for (const u of [lapsed, recent, fresh, off]) await registerDevice(u, TOKEN(20 + users.indexOf(u)), 'ios');
  await mkSession(lapsed, 12); await mkSession(recent, 3); await mkSession(off, 12);
  await NotificationPrefModel.updateOne({ _id: off }, { $set: { disabled: ['winback'] } });
  const now = new Date('2026-12-28T10:00:00Z'); // 11:00 Lagos
  await runWinback(now); await runWinback(now);
  const count = (u: string) => NotificationModel.countDocuments({ userId: u, category: 'winback' });
  assert.equal(await count(lapsed), 1, 'once, even if the job runs twice');
  assert.equal(await count(recent), 0);
  assert.equal(await count(fresh), 0, 'never trained: onboarding, not win-back');
  assert.equal(await count(off), 0);
  const n = await NotificationModel.findOne({ userId: lapsed, category: 'winback' }).lean();
  assert.doesNotMatch(`${n!.title} ${n!.body}`, /miss|lost|behind|don't|hurry|last chance|streak/i, 'no guilt or urgency');
  // 31 days later the second, and last, message
  await runWinback(new Date(now.getTime() + 19 * day));
  assert.equal(await count(lapsed), 2);
  await runWinback(new Date(now.getTime() + 25 * day));
  assert.equal(await count(lapsed), 2);
});

test('weekly digest: opt-in, Monday morning local time, real numbers, once per week, unsubscribe works', { skip }, async () => {
  const saved = config.appUrl;
  Object.defineProperty(config, 'appUrl', { get: () => 'https://app.test.example', configurable: true });
  const prevEnv = { ...process.env };
  process.env.SMTP_HOST = 'x'; process.env.SMTP_USER = 'x'; process.env.SMTP_PASS = 'x'; process.env.EMAIL_FROM = 'x@x.test';
  try {
    const optedIn = await newUser('Dana Digest'); const optedOut = await newUser('Out'); const quiet = await newUser('Quiet'); const unverified = await newUser('Unv', { emailVerified: false });
    for (const u of [optedIn, quiet, unverified]) await NotificationPrefModel.updateOne({ _id: u }, { $set: { weeklyDigest: true } });
    // Previous week = Mon 21 Dec to Sun 27 Dec 2026
    const ins = (u: string, iso: string, vol: number) => WorkoutSessionModel.collection.insertOne({ _id: `d-${u}-${iso}` as any, userId: u, title: 't', durationSec: 600, totalSets: 10, totalVolumeKg: vol, completedAt: new Date(iso), exercises: [], newPRs: iso.startsWith('2026-12-23') ? [{ exerciseName: 'Squat' }] : [] });
    for (const u of [optedIn, optedOut, unverified]) { await ins(u, '2026-12-22T10:00:00Z', 1000); await ins(u, '2026-12-23T10:00:00Z', 2000); }
    await ins(optedIn, '2026-12-14T10:00:00Z', 5); // the week before last must not count
    const mails: Array<{ to: string; subject: string; body: string; headers?: Record<string, string> }> = [];
    const send = async (to: string, subject: string, body: string, headers?: Record<string, string>) => void mails.push({ to, subject, body, headers });
    const sunday = new Date('2026-12-27T08:00:00Z'); const mondayEarly = new Date('2026-12-28T06:00:00Z'); const monday = new Date('2026-12-28T08:30:00Z'); // 09:30 Lagos
    await runWeeklyDigests(sunday, send); await runWeeklyDigests(mondayEarly, send); // 07:00 Lagos: too early
    assert.equal(mails.length, 0);
    const r = await runWeeklyDigests(monday, send);
    const mine = mails.filter((m) => m.to.startsWith(optedIn));
    assert.equal(mine.length, 1);
    assert.match(mine[0].subject, /2 sessions/);
    assert.match(mine[0].body, /Strength workouts: 2 \(20 sets, 3,000 kg/);
    assert.match(mine[0].body, /Squat/);
    assert.match(mine[0].body, /^Hi Dana,/);
    assert.match(mine[0].body, /unsubscribe\?token=/);
    assert.ok(mine[0].headers?.['List-Unsubscribe']);
    assert.equal(mails.filter((m) => m.to.startsWith(optedOut)).length, 0, 'not opted in');
    assert.equal(mails.filter((m) => m.to.startsWith(unverified)).length, 0, 'email not verified');
    assert.equal(mails.filter((m) => m.to.startsWith(quiet)).length, 0, 'no training last week: no digest');
    assert.ok(r.skippedNoActivity >= 1);
    await runWeeklyDigests(new Date(monday.getTime() + 3_600_000), send);
    assert.equal(mails.filter((m) => m.to.startsWith(optedIn)).length, 1, 'never twice in a week');
    // next week's Monday it can send again
    await ins(optedIn, '2026-12-29T10:00:00Z', 100);
    await runWeeklyDigests(new Date('2027-01-04T08:30:00Z'), send);
    assert.equal(mails.filter((m) => m.to.startsWith(optedIn)).length, 2);
    // a failing mail server gives the week back so the next pass retries
    await ins(optedIn, '2027-01-05T10:00:00Z', 100);
    let fail = true;
    const flaky = async (to: string, s: string, b: string) => { if (fail) throw new Error('smtp down'); mails.push({ to, subject: s, body: b }); };
    await runWeeklyDigests(new Date('2027-01-11T08:30:00Z'), flaky); fail = false;
    const before2 = mails.length;
    await runWeeklyDigests(new Date('2027-01-11T08:40:00Z'), flaky);
    assert.equal(mails.length, before2 + 1);
    // unsubscribe
    const token = await unsubscribeToken(optedIn);
    assert.equal(await unsubscribeByToken('short'), false);
    assert.equal(await unsubscribeByToken(`${token}x`), false);
    assert.equal(await unsubscribeByToken(token), true);
    assert.equal((await NotificationPrefModel.findById(optedIn).lean())?.weeklyDigest, false);
  } finally {
    Object.defineProperty(config, 'appUrl', { get: () => saved, configurable: true });
    for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM']) { if (prevEnv[k] === undefined) delete process.env[k]; else process.env[k] = prevEnv[k]; }
  }
});

test('deleting an account removes its phones and push history', { skip }, async () => {
  const u = await newUser('Z'); await registerDevice(u, TOKEN(40), 'ios');
  await deliverPush(u, note(u, 'billing', 'del') as any, NOON);
  assert.equal(await PushDeliveryModel.countDocuments({ userId: u }), 1);
  await deleteAccount(u);
  assert.equal(await PushDeviceModel.countDocuments({ userId: u }), 0);
  assert.equal(await PushDeliveryModel.countDocuments({ userId: u }), 0);
});

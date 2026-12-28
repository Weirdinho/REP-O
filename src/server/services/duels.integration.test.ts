/** Friend challenges against a real database. Skipped unless TEST_MONGODB_URI is set (name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { DuelModel, FriendModel, LeaderboardProfileModel, NotificationModel, NotificationPrefModel, UserModel, WorkoutSessionModel, XpEventModel } from '../models/index.ts';
import { createDuel, finalizeDue, getDuel, listDuels, respond, sendProgressNotes } from './duels.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const r = () => Math.random().toString(36).slice(2, 7);
const A = `usr-da${r()}`, B = `usr-db${r()}`, C = `usr-dc${r()}`;
const ids = [A, B, C];
const handle = (id: string) => `h${id.slice(-5)}`;
let n = 0;
const session = (userId: string, at: Date, saved = at, over: Record<string, unknown> = {}): any => ({
  _id: `s-${userId}-${n++}`, userId, title: 'T', durationSec: 2400, totalSets: 12, totalReps: 96, totalVolumeKg: 4000, completedAt: at, savedAt: saved, newPRs: [],
  exercises: [{ exerciseId: 'bench', exerciseName: 'Bench', muscleGroup: 'Chest', sets: [1, 2, 3, 4].map((i) => ({ setNumber: i, reps: 8, weightKg: 60, completed: true, type: 'normal' })) }], ...over,
});

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  await Promise.all([DuelModel.init(), XpEventModel.init(), NotificationModel.init()]);
  await UserModel.collection.insertMany(ids.map((id) => ({ _id: id as any, name: `Person ${id}`, email: `${id}@example.test`, profile: { experience: id === C ? 'Advanced' : 'Beginner', daysPerWeek: 3 } })));
  for (const id of ids) {
    await NotificationPrefModel.updateOne({ _id: id }, { $set: { timezone: 'UTC' } }, { upsert: true });
    await LeaderboardProfileModel.create({ _id: id, optedIn: true, displayName: `P${id.slice(-3)}`, handle: handle(id) });
  }
  await FriendModel.create([{ userId: A, friendId: B }, { userId: B, friendId: A }, { userId: A, friendId: C }]);
});
after(async () => {
  if (skip) return;
  await Promise.all([DuelModel.deleteMany({ challengerId: { $in: ids } }), WorkoutSessionModel.collection.deleteMany({ userId: { $in: ids } }), XpEventModel.deleteMany({ userId: { $in: ids } }), NotificationModel.deleteMany({ userId: { $in: ids } }), NotificationPrefModel.deleteMany({ _id: { $in: ids } }), LeaderboardProfileModel.deleteMany({ _id: { $in: ids } }), FriendModel.deleteMany({ userId: { $in: ids } }), UserModel.collection.deleteMany({ _id: { $in: ids } as any })]);
  await mongoose.disconnect();
});

test('invitation rules', { skip }, async () => {
  await assert.rejects(createDuel(A, { handle: handle(A), format: 'workouts', days: 7 }), /yourself/);
  await assert.rejects(createDuel(A, { handle: 'nobodyhere', format: 'workouts', days: 7 }), /No friend/);
  await assert.rejects(createDuel(B, { handle: handle(C), format: 'workouts', days: 7 }), /friends list/);
  await assert.rejects(createDuel(A, { handle: handle(B), format: 'nonsense', days: 7 }), /format/);
  await assert.rejects(createDuel(A, { handle: handle(B), format: 'workouts', days: 1 }), /3 to 30/);
  await assert.rejects(createDuel(A, { handle: handle(B), format: 'volume', days: 7 }), /3 logged workouts/);
  await assert.rejects(createDuel(A, { handle: handle(C), format: 'prs', days: 7 }), /3 logged workouts/);
  const d = await createDuel(A, { handle: handle(B), format: 'workouts', days: 7 });
  assert.equal(d.status, 'pending');
  assert.equal(d.role, 'challenger');
  assert.ok(!JSON.stringify(d).includes('@example.test'), 'no email in the payload');
  await assert.rejects(createDuel(A, { handle: handle(B), format: 'schedule', days: 7 }), /already have an open/);
  await assert.rejects(createDuel(B, { handle: handle(A), format: 'schedule', days: 7 }), /already have an open/);
  const inv = await NotificationModel.findOne({ userId: B, category: 'challenge_invite' }).lean();
  assert.ok(inv, 'the friend is notified');
  await assert.rejects(respond(d.id, A, 'accept'), /only the person who was challenged/i);
  await assert.rejects(respond(d.id, C, 'accept'), /not found/);
  await assert.rejects(respond(d.id, B, 'cancel'), /Only the person who sent/);
  const c = await respond(d.id, A, 'cancel');
  assert.equal(c.status, 'cancelled');
  await assert.rejects(respond(d.id, B, 'accept'), /already cancelled/);
});

test('accept, live comparison, no backfilling, finish, XP once, history', { skip }, async () => {
  const d = await createDuel(A, { handle: handle(B), format: 'workouts', days: 7 });
  const earlier = new Date(Date.now() - 3600_000);
  await WorkoutSessionModel.collection.insertOne(session(A, earlier)); // finished and saved before the challenge exists
  const acc = await respond(d.id, B, 'accept');
  assert.equal(acc.status, 'active');
  assert.equal(acc.live?.me.score, 0, 'earlier workouts do not count');
  assert.equal(acc.live?.leader, 'tied');
  const accepted = await NotificationModel.findOne({ userId: A, category: 'challenge_update' }).lean();
  assert.ok(accepted);

  const now = new Date();
  await WorkoutSessionModel.collection.insertMany([session(A, now), session(A, new Date(now.getTime() + 1)), session(B, now)]);
  await WorkoutSessionModel.collection.insertOne(session(B, now, now, { durationSec: 30 })); // too short to count
  await WorkoutSessionModel.collection.insertOne(session(B, new Date(now.getTime() - 5 * 86_400_000), now)); // claims a day outside the challenge
  const live = await getDuel(d.id, A);
  assert.equal(live.live?.me.score, 1, 'two sessions the same day count once');
  assert.equal(live.live?.opponent.score, 1);
  assert.equal(live.live?.me.sessions, 2);
  await WorkoutSessionModel.collection.insertOne(session(A, new Date(now.getTime() + 2)));
  const ahead = await getDuel(d.id, B);
  assert.equal(ahead.live?.leader, 'tied', 'same-day sessions never add points');
  const list = await listDuels(A);
  assert.equal(list.active.length, 1);
  assert.equal(list.incoming.length + list.outgoing.length, 0);

  // Close to the end: nothing finishes early.
  assert.equal(await finalizeDue(undefined, now), 0);
  // Move the start back three days (as if it had been running) and give A two more genuine days, saved on those days.
  const DAY = 86_400_000;
  const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
  await DuelModel.updateOne({ _id: d.id }, { $set: { startedAt: new Date(now.getTime() - 3 * DAY), startDate: ymd(now.getTime() - 3 * DAY), endDate: ymd(now.getTime() + 3 * DAY) } });
  const p1 = new Date(now.getTime() - 2 * DAY), p2 = new Date(now.getTime() - DAY);
  await WorkoutSessionModel.collection.insertMany([session(A, p1, new Date(p1.getTime() + 300_000)), session(A, p2, new Date(p2.getTime() + 300_000))]);
  const after = new Date(now.getTime() + 9 * 86_400_000);
  assert.equal(await finalizeDue(undefined, after), 1);
  assert.equal(await finalizeDue(undefined, after), 0, 'closed once');
  const done = await getDuel(d.id, A);
  assert.equal(done.status, 'completed');
  assert.ok(done.result);
  assert.equal(done.result?.reason, 'win');
  assert.equal(done.result?.winner, 'me');
  assert.equal(done.result?.xp, 20, 'finishing with real training pays');
  const theirs = await getDuel(d.id, B);
  assert.equal(theirs.result?.winner, 'opponent');
  assert.equal(theirs.result?.xp, 0, 'one workout is not enough to be paid');
  assert.equal(await XpEventModel.countDocuments({ userId: A, source: 'duel' }), 1);
  assert.equal(await XpEventModel.countDocuments({ userId: B, source: 'duel' }), 0);
  assert.ok(await NotificationModel.findOne({ userId: A, category: 'challenge_complete' }));
  assert.equal((await listDuels(A)).history.length >= 2, true);
});

test('only the two people can see a challenge, and halfway notes go out once', { skip }, async () => {
  const d = await createDuel(A, { handle: handle(B), format: 'schedule', days: 7 });
  await assert.rejects(getDuel(d.id, C), /not found/);
  await respond(d.id, B, 'accept');
  const a = await sendProgressNotes(new Date(Date.now() + 3 * 86_400_000 - 1)); // day 4 of 7
  const b = await sendProgressNotes(new Date(Date.now() + 3 * 86_400_000 - 1));
  assert.ok(a >= 2);
  assert.equal(b, 0, 'the same milestone is never sent twice');
  await respond(d.id, A, 'cancel').catch(() => {});
});

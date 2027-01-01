/** What a finished workout brings, when everything works and when it does not. Needs TEST_MONGODB_URI (database name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import { MIN_WORKOUT_SEC } from '../../utils/engagement.ts';
import { ChallengeParticipantModel, NotificationModel, NotificationPrefModel, UserBadgeModel, UserProgressModel, WorkoutSessionModel, XpEventModel } from '../models/index.ts';
import { evaluateBadges } from './engagement.ts';
import { buildSummary, ensureBackfilled, totalXp } from './gamification.ts';
import { rewardCardio, rewardWorkout, settlePending, settleStale } from './rewards.ts';

const uri = process.env.TEST_MONGODB_URI, skip = !uri, TZ = 'UTC', DAY = 86_400_000;
let U = '', n = 0; const people: string[] = [];
const noonish = (ago: number) => new Date(Math.floor(Date.now() / DAY) * DAY - ago * DAY + Math.min(Date.now() % DAY, 43_200_000));
const workout = async (ago = 0, over: Record<string, unknown> = {}, sets = 3) => {
  const _id = `rw-${U}-${n++}`;
  await WorkoutSessionModel.collection.insertOne({ _id, userId: U, title: 'Push', durationSec: 1800, totalSets: sets, totalReps: sets * 8, totalVolumeKg: sets * 480, completedAt: noonish(ago), savedAt: new Date(), newPRs: [], rewardsPending: true, exercises: [{ exerciseId: 'bench', exerciseName: 'Bench', muscleGroup: 'Chest', sets: Array.from({ length: sets }, (_, i) => ({ setNumber: i + 1, reps: 8, weightKg: 60, completed: true, type: 'normal' })) }], ...over } as any);
  return _id;
};
const ledger = async () => (await XpEventModel.find({ userId: U }).lean()).map((e: any) => `${e.key}:${e.amount}`).sort();
const badges = async () => (await UserBadgeModel.find({ userId: U }).lean()).map((b: any) => b.badgeId).sort();
const row = (id: string) => WorkoutSessionModel.findById(id).lean<any>();
/** Makes the database refuse writes to a collection, the way a full disk or a failover would. */
const broken = async (collection: string, job: () => Promise<void>) => {
  await mongoose.connection.db!.command({ collMod: collection, validator: { impossible: { $exists: true } } });
  const log = console.error; console.error = () => undefined;
  try { await job(); } finally { console.error = log; await mongoose.connection.db!.command({ collMod: collection, validator: {} }); }
};

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  await Promise.all([XpEventModel, UserBadgeModel, UserProgressModel, NotificationModel, WorkoutSessionModel, ChallengeParticipantModel].map((m) => m.init()));
});
beforeEach(async () => {
  if (skip) return;
  U = `usr-rw${Math.random().toString(36).slice(2, 9)}`; people.push(U);
  await NotificationPrefModel.updateOne({ _id: U }, { $set: { timezone: TZ } }, { upsert: true });
  await ensureBackfilled(U, TZ);
});
after(async () => {
  if (skip) return;
  const userId = { $in: people };
  await Promise.all([WorkoutSessionModel.collection.deleteMany({ userId }), XpEventModel.deleteMany({ userId }), UserBadgeModel.deleteMany({ userId }), NotificationModel.deleteMany({ userId }), UserProgressModel.deleteMany({ _id: userId as any }), NotificationPrefModel.deleteMany({ _id: userId as any })]);
  await mongoose.disconnect();
});

test('the first workout: XP, badge, total and level agree everywhere, and the answer is kept with the workout', { skip }, async () => {
  const id = await workout(), { rewards: r, fresh } = await rewardWorkout(U, id);
  assert.ok(r && fresh); assert.equal(r.status, 'done'); assert.equal(r.xpGained, 60); assert.deepEqual(r.items.map((i) => `${i.source}:${i.amount}`), ['workout:50', 'badge:10']);
  assert.deepEqual(r.badges.map((b) => b.badgeId), ['first-workout']); assert.ok(r.badges[0].icon && r.badges[0].rarity && r.badges[0].description); assert.equal(r.note, null);
  assert.equal(r.xpTotal, 60); assert.equal(await totalXp(U), 60); assert.equal(r.level!.xp, 60); assert.equal((await buildSummary(U, TZ)).level.xp, 60); assert.deepEqual(await badges(), ['first-workout']);
  assert.equal(r.next!.kind, 'badge'); assert.ok(r.next!.progress! >= 1 && r.next!.progress! < r.next!.target!);
  const doc = await row(id); assert.equal(doc.rewardsPending, undefined); assert.equal(doc.rewards.xpGained, 60); assert.deepEqual(r.celebrations, ['badge:first-workout']);
});

test('asking again, however often and at the same time, repeats the answer and pays nothing', { skip }, async () => {
  const id = await workout(), all = await Promise.all(Array.from({ length: 12 }, () => rewardWorkout(U, id)));
  assert.equal(all.filter((x) => x.fresh).length, 1); for (const x of all) assert.equal(JSON.stringify(x.rewards), JSON.stringify(all[0].rewards));
  await settlePending(U); await rewardWorkout(U, id); assert.equal((await ledger()).length, 2); assert.equal(await totalXp(U), 60);
  assert.equal(await NotificationModel.countDocuments({ userId: U, category: 'badge' }), 1); assert.equal(await NotificationModel.countDocuments({ userId: U, category: 'workout_complete' }), 1);
});

test('a server that stops halfway loses nothing and doubles nothing, whichever step it stopped at', { skip }, async () => {
  // saved, nothing else
  const a = await workout(2); assert.equal((await rewardWorkout(U, a)).rewards!.xpGained, 60);
  // XP written, badge not yet
  const b = await workout(1); await XpEventModel.create({ userId: U, key: `workout:${noonish(1).toISOString().slice(0, 10)}`, source: 'workout', amount: 50, label: 'Workout completed', date: noonish(1).toISOString().slice(0, 10), sessionId: b });
  const rb = (await rewardWorkout(U, b)).rewards!; assert.ok(rb.items.some((i) => i.source === 'workout' && i.amount === 50), 'the XP of the first attempt is part of the answer'); assert.equal((await ledger()).filter((k) => k.startsWith('workout:')).length, 2);
  // badge written, summary not yet
  const c = await workout(0); await UserBadgeModel.create({ userId: U, badgeId: 'streak-3', sessionId: c }); await XpEventModel.create({ userId: U, key: 'badge:streak-3', source: 'badge', amount: 10, label: '3-Day Streak', date: noonish(0).toISOString().slice(0, 10), sessionId: c });
  await UserProgressModel.updateOne({ _id: U }, { $set: { unseen: [] } });
  const rc = (await rewardWorkout(U, c)).rewards!; assert.ok(rc.badges.some((x) => x.badgeId === 'streak-3')); assert.ok(((await UserProgressModel.findById(U).lean<any>()).unseen as any[]).some((x) => x.id === 'badge:streak-3'), 'and the celebration that never went out does now');
  assert.equal(new Set(await ledger()).size, (await ledger()).length); assert.equal(await totalXp(U), rc.xpTotal);
});

for (const collection of ['xpevents', 'userbadges', 'workoutsessions'])
  test(`when ${collection} cannot be written, the rewards stay owed and are paid in full later`, { skip }, async () => {
    const id = await workout();
    await broken(collection, async () => { const r = (await rewardWorkout(U, id)).rewards!; assert.equal(r.status, 'pending'); assert.equal((await row(id)).rewardsPending, true); });
    assert.equal(await settlePending(U), 1); const doc = await row(id);
    assert.equal(doc.rewards.xpGained, 60); assert.deepEqual(doc.rewards.badges.map((x: any) => x.badgeId), ['first-workout']); assert.deepEqual((await ledger()).map((k) => k.split(':')[0]), ['badge', 'workout']); assert.deepEqual(await badges(), ['first-workout']);
    assert.equal(await settlePending(U), 0);
  });

test('the scheduler finds rewards that are still owed when nobody asks', { skip }, async () => {
  const id = await workout(0, { savedAt: new Date(Date.now() - 120_000) }); await settleStale(); assert.equal((await row(id)).rewards.xpGained, 60);
  const young = await workout(1, { savedAt: new Date() }); await settleStale(); assert.equal((await row(young)).rewardsPending, true, 'one that is being worked on right now is left alone');
});

test('a workout entered after training counts; too few sets do not, and the person is told', { skip }, async () => {
  const quick = (await rewardWorkout(U, await workout(1, { durationSec: 60 }))).rewards!; assert.equal(quick.xpGained, 60); assert.deepEqual(quick.badges.map((b) => b.badgeId), ['first-workout']); assert.ok(60 < MIN_WORKOUT_SEC);
  const two = (await rewardWorkout(U, await workout(0, {}, 2))).rewards!; assert.equal(two.xpGained, 0); assert.deepEqual(two.badges, []); assert.deepEqual(two.celebrations, []); assert.match(two.note!, /2 working sets.*From 3 working sets/);
  // Three sets without a single repetition, second or metre are not training.
  const empty = (await rewardWorkout(U, await workout(0, { exercises: [{ exerciseId: 'bench', exerciseName: 'B', muscleGroup: 'Chest', sets: [1, 2, 3].map((i) => ({ setNumber: i, reps: 0, weightKg: 0, completed: true, type: 'normal' })) }] }))).rewards!; assert.equal(empty.xpGained, 0); assert.match(empty.note!, /0 working sets/);
});

test('ten quick workouts in a row are one workout', { skip }, async () => {
  for (let i = 0; i < 10; i++) await rewardWorkout(U, await workout(0, { durationSec: 60, completedAt: new Date(noonish(0).getTime() + i) }));
  assert.equal((await ledger()).filter((k) => k.startsWith('workout:')).length, 1); assert.ok(!(await badges()).includes('workouts-10'));
  const again = (await rewardWorkout(U, await workout(0))).rewards!; assert.match(again.note!, /already earned the 50 XP/); assert.equal(again.xpGained, 0);
});

test('a level is reached once and says so', { skip }, async () => {
  await rewardWorkout(U, await workout(1)); const r = (await rewardWorkout(U, await workout(0))).rewards!; assert.equal(r.levelBefore, 1); assert.equal(r.levelAfter, 2); assert.equal(r.level!.level, 2); assert.ok(r.celebrations.includes('level:2'));
  assert.equal(await NotificationModel.countDocuments({ userId: U, category: 'level_up' }), 1);
  const later = (await rewardWorkout(U, await workout(0))).rewards!; assert.equal(later.levelBefore, later.levelAfter); assert.ok(!later.celebrations.some((c) => c.startsWith('level:')));
});

test('opening Badges while a workout is being rewarded does not take the badge out of its summary', { skip }, async () => {
  const id = await workout(); await Promise.all([evaluateBadges(U, TZ), rewardWorkout(U, id), evaluateBadges(U, TZ)]);
  assert.deepEqual((await row(id)).rewards.badges.map((b: any) => b.badgeId), ['first-workout']); assert.equal(await totalXp(U), 60);
});

test('workouts from before rewards were kept are not rewarded again, and old ones earn no XP', { skip }, async () => {
  const old = await workout(3, { rewardsPending: undefined }); await WorkoutSessionModel.collection.updateOne({ _id: old as any }, { $unset: { rewardsPending: 1 } });
  assert.deepEqual(await rewardWorkout(U, old), { rewards: null, fresh: false }); assert.deepEqual(await ledger(), []);
  const late = (await rewardWorkout(U, await workout(20))).rewards!; assert.match(late.note!, /more than 7 days ago/); assert.ok(!late.items.some((i) => i.source === 'workout' && i.amount === 50 && late.note === null)); assert.equal((await ledger()).filter((k) => k.startsWith(`workout:${noonish(20).toISOString().slice(0, 10)}`)).length, 0);
});

test('someone else’s workout is nobody’s business', { skip }, async () => {
  const id = await workout(); assert.deepEqual(await rewardWorkout('usr-other', id), { rewards: null, fresh: false }); assert.equal((await row(id)).rewardsPending, true);
});

test('cardio says what it earned, and why typed-in cardio earns nothing', { skip }, async () => {
  const { CardioSessionModel } = await import('../models/index.ts');
  const c = { _id: `rc-${U}`, userId: U, activity: 'running', startedAt: new Date(), date: new Date().toISOString().slice(0, 10), durationSec: 1200, method: 'timer', verified: true }; await CardioSessionModel.collection.insertOne(c as any);
  const r = await rewardCardio(U, { id: c._id, title: 'Running', summary: '', startedAt: c.startedAt, durationSec: 1200, verified: true }); assert.ok(r.items.some((i) => i.source === 'cardio' && i.amount === 30)); assert.equal(r.note, null); assert.equal(r.xpTotal, await totalXp(U));
  const m = await rewardCardio(U, { id: 'typed', title: 'Running', summary: '', startedAt: new Date(), durationSec: 1200, verified: false }); assert.equal(m.xpGained, 0); assert.match(m.note!, /timer or GPS/); await CardioSessionModel.collection.deleteMany({ userId: U });
});

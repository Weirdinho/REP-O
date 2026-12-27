/** Bounded session queries against a real MongoDB. Skipped unless TEST_MONGODB_URI is set (database name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { WorkoutSessionModel } from '../models/index.ts';
import { MAX_SESSIONS, lastSessionAt, listRecentSessions, listSessionsForExercise, listUserPersonalRecords, listUserSessions } from '../repository.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const U = `usr-q${Math.random().toString(36).slice(2, 8)}`;
const OTHER = `${U}-other`;
const day = 86_400_000;
const mk = (i: number, userId = U, extra: Record<string, unknown> = {}) => ({
  _id: `sess-${userId}-${i}`,
  userId,
  title: `w${i}`,
  durationSec: 600,
  completedAt: new Date(Date.now() - i * day),
  exercises: [{ exerciseId: i % 2 ? 'bench' : 'squat', exerciseName: 'x', muscleGroup: 'Chest', sets: [{ setNumber: 1, reps: 5, weightKg: 50, completed: true }] }],
  newPRs: [],
  ...extra,
});

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i, 'TEST_MONGODB_URI must point at a database with "test" in its name');
  await mongoose.connect(uri!);
  await WorkoutSessionModel.init();
  const rows: any[] = [];
  for (let i = 0; i < 1100; i++) rows.push(mk(i));
  // An old personal record, 1000 days ago, far outside any window.
  rows.push(mk(5000, U, { completedAt: new Date(Date.now() - 1000 * day), newPRs: [{ exerciseId: 'dead', exerciseName: 'Deadlift', weightKg: 200, reps: 1, estimated1RM: 200, achievedAt: '2024-01-01' }] }));
  rows.push(mk(1, OTHER, { newPRs: [{ exerciseId: 'dead', exerciseName: 'Deadlift', weightKg: 999, reps: 1, estimated1RM: 999, achievedAt: '2026-01-01' }] }));
  await WorkoutSessionModel.collection.insertMany(rows);
});

after(async () => {
  if (skip) return;
  await WorkoutSessionModel.collection.deleteMany({ userId: { $in: [U, OTHER] } });
  await mongoose.disconnect();
});

test('listUserSessions is always bounded', { skip }, async () => {
  assert.equal((await listUserSessions(U)).length, 500, 'default page');
  assert.equal((await listUserSessions(U, { limit: 50000 })).length, MAX_SESSIONS, 'hard ceiling');
  assert.equal((await listUserSessions(U, { limit: 0 })).length, 1, 'limit floors at 1');
});

test('cursor paging walks the history newest to oldest without gaps or repeats', { skip }, async () => {
  const seen = new Set<string>();
  let before: Date | undefined;
  for (let page = 0; page < 5; page++) {
    const rows = await listUserSessions(U, { limit: 300, before });
    if (!rows.length) break;
    for (const r of rows) { assert.ok(!seen.has(r.id), 'repeat'); seen.add(r.id); }
    before = new Date(rows[rows.length - 1].completedAt);
  }
  assert.equal(seen.size, 1101);
});

test('date windows only return recent sessions', { skip }, async () => {
  const rows = await listRecentSessions(U, 10);
  assert.ok(rows.length >= 10 && rows.length <= 11);
  assert.ok(rows.every((r) => Date.parse(r.completedAt) >= Date.now() - 10 * day - 1000));
});

test('personal records cover all history, only for the requester', { skip }, async () => {
  const prs = await listUserPersonalRecords(U);
  assert.equal(prs.length, 1);
  assert.equal(prs[0].estimated1RM, 200, 'old PR outside every window is still found');
});

test('last session and per-exercise history', { skip }, async () => {
  const last = await lastSessionAt(U);
  assert.ok(last && Date.now() - Date.parse(last) < 2 * day);
  assert.equal(await lastSessionAt('nobody'), null);
  const bench = await listSessionsForExercise(U, 'bench', 100);
  assert.equal(bench.length, 100);
  assert.ok(bench.every((s) => s.exercises.some((e) => e.exerciseId === 'bench')));
});

test('per-exercise and history queries use an index, not a collection scan', { skip }, async () => {
  const plan: any = await WorkoutSessionModel.find({ userId: U, 'exercises.exerciseId': 'bench' }).sort({ completedAt: -1 }).limit(100).explain('queryPlanner');
  assert.ok(JSON.stringify(plan.queryPlanner.winningPlan).includes('IXSCAN'));
  assert.ok(!JSON.stringify(plan.queryPlanner.winningPlan).includes('COLLSCAN'));
  const plan2: any = await WorkoutSessionModel.find({ userId: U }).sort({ completedAt: -1 }).limit(500).explain('queryPlanner');
  assert.ok(JSON.stringify(plan2.queryPlanner.winningPlan).includes('IXSCAN'));
});

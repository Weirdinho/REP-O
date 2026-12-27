/** Weekly review and AI Coach context built from real stored logs. Skipped unless TEST_MONGODB_URI is set (database name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { CardioSessionModel, NotificationPrefModel, RecoveryLogModel, WorkoutFeedbackModel, WorkoutPlanModel, WorkoutSessionModel } from '../models/index.ts';
import { buildCoachTrainingContext } from './coachContext.ts';
import { computeWeeklyReview, resolveWeekStart } from './weeklyReview.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const U = `usr-p4${Math.random().toString(36).slice(2, 7)}`;
const user: any = { id: U, name: 'Test', email: 't@t.test', planTier: 'pro', profile: { daysPerWeek: 3, targetMuscles: ['Chest', 'Back'], goal: 'Muscle building', experience: 'Intermediate', availableEquipment: [], limitations: 'secret limitation text' } };
const free: any = { ...user, planTier: 'free' };

const set = (w: number, r: number) => ({ setNumber: 1, reps: r, weightKg: w, completed: true, type: 'normal' });
let n = 0;
const sess = (iso: string, over: Record<string, unknown> = {}) => ({
  _id: `s-${U}-${n++}`, userId: U, title: 'Push', durationSec: 3000, totalSets: 3, totalReps: 24, totalVolumeKg: 2000, completedAt: new Date(iso), newPRs: [],
  exercises: [{ exerciseId: 'bench', exerciseName: 'Bench Press', muscleGroup: 'Chest', sets: [set(80, 8), set(80, 8), set(80, 8)] }], ...over,
});

// "Today" is a Tuesday so last week (Mon 21 to Sun 27 Dec 2026) is complete. Lagos is UTC+1.
const NOW = new Date('2026-12-29T10:00:00Z');
before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i, 'TEST_MONGODB_URI must point at a database with "test" in its name');
  await mongoose.connect(uri!);
  await NotificationPrefModel.updateOne({ _id: U }, { $set: { timezone: 'Africa/Lagos' } }, { upsert: true });
  await WorkoutSessionModel.collection.insertMany([
    sess('2026-12-21T09:00:00Z', { newPRs: [{ exerciseId: 'bench', exerciseName: 'Bench Press', weightKg: 80, reps: 8, estimated1RM: 100, achievedAt: '2026-12-21' }] }),
    sess('2026-12-23T09:00:00Z'),
    sess('2026-12-27T22:30:00Z'), // 23:30 Sunday in Lagos: still last week
    sess('2026-12-27T23:30:00Z'), // 00:30 Monday in Lagos: belongs to this week
    sess('2026-12-15T09:00:00Z', { totalSets: 6, totalVolumeKg: 4000 }), // the week before
    sess('2025-01-01T09:00:00Z'),
  ] as any[]);
  const ids = (await WorkoutSessionModel.collection.find({ userId: U }).sort({ completedAt: 1 }).toArray()).map((d) => String(d._id));
  await WorkoutFeedbackModel.collection.insertMany([
    { _id: `fb1-${U}` as any, userId: U, sessionId: ids[2], effort: 5, painAreas: ['Knee'], note: 'PRIVATE-NOTE-123', sessionAt: new Date('2026-12-21T09:00:00Z') },
    { _id: `fb2-${U}` as any, userId: U, sessionId: ids[3], effort: 4, painAreas: [], note: '', sessionAt: new Date('2026-12-23T09:00:00Z') },
  ]);
  await CardioSessionModel.collection.insertOne({ _id: `c-${U}` as any, userId: U, activity: 'running', startedAt: new Date('2026-12-24T07:00:00Z'), date: '2026-12-24', durationSec: 1800, distanceKm: 5, durationSource: 'entered', method: 'manual' });
  await RecoveryLogModel.collection.insertOne({ _id: `r-${U}` as any, userId: U, date: '2026-12-29', soreness: { Chest: 1 }, fatigue: 2 });
  await WorkoutPlanModel.collection.insertOne({ _id: `p-${U}` as any, userId: U, title: 'Upper Lower', split: 'Upper/Lower', goal: 'Muscle building', experience: 'Intermediate', location: 'Gym', durationMin: 45, scheduledDays: ['Mon', 'Thu'], source: 'custom', createdAt: new Date(), exercises: [{ exerciseId: 'bench', exerciseName: 'Bench Press', targetMuscles: ['Chest'], sets: 3, reps: '6-8', restSec: 90 }] });
});
after(async () => {
  if (skip) return;
  const f = { userId: U };
  await Promise.all([WorkoutSessionModel.collection.deleteMany(f), WorkoutFeedbackModel.collection.deleteMany(f), CardioSessionModel.collection.deleteMany(f), RecoveryLogModel.collection.deleteMany(f), WorkoutPlanModel.collection.deleteMany(f), NotificationPrefModel.collection.deleteMany({ _id: U as any })]);
  await mongoose.disconnect();
});

test('week resolution: current, last, any date, and limits', { skip }, () => {
  assert.equal(resolveWeekStart(undefined, '2026-12-29'), '2026-12-28');
  assert.equal(resolveWeekStart('last', '2026-12-29'), '2026-12-21');
  assert.equal(resolveWeekStart('2026-12-24', '2026-12-29'), '2026-12-21');
  assert.equal(resolveWeekStart('2027-02-01', '2026-12-29'), null, 'future');
  assert.equal(resolveWeekStart('2024-01-01', '2026-12-29'), null, 'more than a year back');
  assert.equal(resolveWeekStart('garbage', '2026-12-29'), null);
  assert.equal(resolveWeekStart('2026-02-31', '2026-12-29'), null);
});

test('weekly review reads the stored logs in the person\'s own week', { skip }, async () => {
  const { review, previousWeekStart, nextWeekStart } = await computeWeeklyReview(user, '2026-12-21', NOW);
  assert.equal(review.complete, true);
  assert.equal(review.consistency.workouts, 3, '23:30 Sunday Lagos counts, 00:30 Monday does not');
  assert.equal(review.volume.sets, 9);
  assert.equal(review.volume.previousSets, 6);
  assert.equal(review.volume.setsChangePct, 50);
  assert.deepEqual(review.personalRecords, ['Bench Press']);
  assert.deepEqual([review.cardio.sessions, review.cardio.minutes, review.cardio.km], [1, 30, 5]);
  assert.equal(review.feedback.responses, 2);
  assert.equal(review.feedback.avgEffort, 4.5);
  assert.deepEqual(review.feedback.painAreas, [{ area: 'Knee', sessions: 1 }]);
  assert.equal(review.muscles.find((m) => m.muscle === 'Chest')?.hardSets, 9);
  assert.equal(review.muscles.find((m) => m.muscle === 'Back')?.status, 'low');
  assert.ok(review.focus.some((f) => f.id === 'jump'), 'a 50% jump in sets is mentioned');
  assert.ok(review.focus.some((f) => f.id === 'pain'));
  assert.equal(previousWeekStart, '2026-12-14');
  assert.equal(nextWeekStart, '2026-12-28');
  assert.ok(!JSON.stringify(review).includes('PRIVATE-NOTE'), 'private note never appears');
});

test('the current week is in progress and a week with no logs says so', { skip }, async () => {
  const cur = (await computeWeeklyReview(user, '2026-12-28', NOW)).review;
  assert.equal(cur.complete, false);
  assert.equal(cur.consistency.workouts, 1);
  const empty = (await computeWeeklyReview(user, '2026-11-02', NOW)).review;
  assert.equal(empty.hasData, false);
  assert.equal(empty.focus.length, 0);
});

test('coach context: real logs, Pro vs free, no private notes, no free-text limitations', { skip }, async () => {
  const pro = await buildCoachTrainingContext(user, true, NOW);
  assert.match(pro, /Current programme: "Upper Lower"; scheduled Mon, Thu/);
  assert.match(pro, /Bench Press: 2026-12-2\d 80 kg x 8/);
  assert.match(pro, /Cardio, last 14 days: 1 sessions, 30 minutes, 5 km/);
  assert.match(pro, /Latest weekly review:/);
  assert.match(pro, /Hard sets per muscle, last 7 days/);
  assert.ok(!pro.includes('PRIVATE-NOTE') && !pro.includes('secret limitation'));
  const f = await buildCoachTrainingContext(free, false, NOW);
  assert.match(f, /Current programme/);
  assert.ok(!/Latest weekly review|Hard sets per muscle/.test(f), 'analysis sections are Pro');
});

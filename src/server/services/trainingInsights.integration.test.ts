/** Schedule check and coach context against a real MongoDB. Skipped unless TEST_MONGODB_URI is set (database name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import type { User } from '../../types/repwise.ts';
import { WorkoutPlanModel, WorkoutSessionModel } from '../models/index.ts';
import { weekdayAbbr } from '../../utils/tz.ts';
import { buildCoachTrainingContext } from './coachContext.ts';
import { computeTrainingInsights, shapeInsights } from './trainingInsights.ts';

const uri = process.env.TEST_MONGODB_URI, skip = !uri;
const U = `usr-ti${Math.random().toString(36).slice(2, 8)}`, DAY = 86_400_000;
const user = { id: U, name: 'T', profile: { name: 'T', goal: 'Muscle building', experience: 'Intermediate', location: 'Gym', availableEquipment: [], targetMuscles: ['Chest'], daysPerWeek: 2, sessionDurationMin: 45 } } as unknown as User;
const at = (d: number) => new Date(Date.now() - d * DAY);
const plan = (n: number, scheduledDays: string[]) => ({ _id: `plan-${U}-${n}`, userId: U, title: `Plan ${n}`, split: 'Full Body', goal: 'Muscle building', experience: 'Intermediate', location: 'Gym', durationMin: 45, scheduledDays, exercises: [], source: 'custom', createdAt: at(70) });

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  const other = weekdayAbbr(at(3).toISOString().slice(0, 10)); // a day this person never trains
  await WorkoutPlanModel.collection.insertOne(plan(1, [other]) as any);
  await WorkoutSessionModel.collection.insertMany(Array.from({ length: 7 }, (_, i) => ({
    _id: `sess-${U}-${i}`, userId: U, title: 'Push', durationSec: 1800, completedAt: at(1 + i * 7), newPRs: [], totalSets: 3, totalReps: 27, totalVolumeKg: 1620,
    exercises: [{ exerciseId: 'gone-press', exerciseName: 'Old Press', muscleGroup: 'Chest', sets: [1, 2, 3].map((n) => ({ setNumber: n, weightKg: 60, reps: 9, completed: true, type: 'normal' })) }],
  })) as any);
});
after(async () => {
  if (skip) return;
  await WorkoutSessionModel.collection.deleteMany({ userId: U }); await WorkoutPlanModel.collection.deleteMany({ userId: U });
  await mongoose.disconnect();
});

test('schedule check finds the real training day and names the one plan it can change', { skip }, async () => {
  const i = await computeTrainingInsights(user, false);
  assert.deepEqual(i.schedule!.suggestion!.days, [weekdayAbbr(at(1).toISOString().slice(0, 10))]);
  assert.equal(i.schedule!.planId, `plan-${U}-1`); assert.equal(shapeInsights(i, false).schedule!.keptPlanned, 0);
  await WorkoutPlanModel.collection.insertOne(plan(2, ['Sun']) as any);
  assert.equal((await computeTrainingInsights(user, false)).schedule!.planId, null, 'with several plans nothing can be changed in one tap');
});
test('coach context: plateau options reach Pro only, the schedule reaches everyone', { skip }, async () => {
  const pro = await buildCoachTrainingContext(user, true), free = await buildCoachTrainingContext(user, false);
  assert.match(pro, /Strength over the last 12 weeks:\n- Old Press: No new best/); assert.match(pro, /Plateau options: Drop to/);
  assert.match(free, /Old Press: Holding around/); assert.doesNotMatch(free, /Plateau|No new best|Weekly volume worth/);
  assert.match(free, /Schedule: You trained on 0 of/);
});

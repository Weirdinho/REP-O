/** The weekly training note against a real MongoDB. Skipped unless TEST_MONGODB_URI is set (database name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import type { User } from '../../types/repwise.ts';
import { NotificationModel, NotificationPrefModel, UserModel, WorkoutSessionModel } from '../models/index.ts';
import { maybeInsightNote } from './insightNotes.ts';
import { notify } from './notifications.ts';

const uri = process.env.TEST_MONGODB_URI, skip = !uri;
const U = `usr-in${Math.random().toString(36).slice(2, 8)}`;
const user = { id: U, name: 'T', planTier: 'free', profile: { name: 'T', goal: 'Muscle building', experience: 'Intermediate', location: 'Gym', availableEquipment: [], targetMuscles: ['Chest'], daysPerWeek: 3, sessionDurationMin: 45, units: { weight: 'lb', length: 'cm' } } } as unknown as User;
const prefs = { timezone: 'UTC', disabled: [] as any[] };
const session = (day: string) => ({ _id: `sess-${U}-${day}`, userId: U, title: 'Push', durationSec: 1800, completedAt: new Date(`${day}T08:00:00Z`), newPRs: [], totalSets: 3, totalReps: 27, totalVolumeKg: 1620, exercises: [{ exerciseId: 'x', exerciseName: 'Press', muscleGroup: 'Chest', sets: [{ setNumber: 1, weightKg: 60, reps: 9, completed: true, type: 'normal' }] }] });

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!); await NotificationModel.init();
  await UserModel.collection.insertOne({ _id: U as any, name: 'T', email: `${U}@example.com`, profile: user.profile } as any);
  await WorkoutSessionModel.collection.insertMany(['2026-12-22', '2026-12-24', '2026-12-28', '2026-12-29'].map(session) as any);
});
after(async () => {
  if (skip) return;
  await Promise.all([WorkoutSessionModel.collection.deleteMany({ userId: U }), NotificationModel.collection.deleteMany({ userId: U }), NotificationPrefModel.collection.deleteMany({ _id: U as any }), UserModel.collection.deleteMany({ _id: U as any })]);
  await mongoose.disconnect();
});

const at = (iso: string) => maybeInsightNote(user, prefs, new Date(iso));
test('one note a week, in the daytime only', { skip }, async () => {
  assert.equal(await at('2026-12-31T07:00:00Z'), false, 'too early in the day');
  assert.equal(await at('2026-12-31T20:00:00Z'), false, 'too late in the day');
  assert.equal(await at('2026-12-31T12:00:00Z'), true);
  assert.equal(await at('2026-12-31T13:00:00Z'), false, 'checked once a day');
  assert.equal(await at('2027-01-01T12:00:00Z'), false, 'already sent this week');
  const rows = await NotificationModel.find({ userId: U }).lean();
  assert.equal(rows.length, 1); assert.equal(rows[0].category, 'consistency'); assert.match(rows[0].body as string, /trained 2 of 3 days/);
});
test('switched-off kinds are never sent', { skip }, async () => {
  await NotificationModel.deleteMany({ userId: U });
  assert.equal(await maybeInsightNote(user, { ...prefs, disabled: ['consistency'] }, new Date('2027-01-02T12:00:00Z')), false);
  assert.equal(await NotificationModel.countDocuments({ userId: U }), 0);
});
test('weights in a notification use the unit of the account', { skip }, async () => {
  const n = await notify(U, { category: 'badge', title: 'Lift 100 kg', body: 'Top set 61.23 kg', dedupeKey: 'unit-test' });
  assert.equal(n!.title, 'Lift 220.5 lb'); assert.equal(n!.body, 'Top set 135 lb');
});

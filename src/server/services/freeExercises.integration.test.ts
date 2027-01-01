import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import mongoose from 'mongoose';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
if (uri) await mongoose.connect(uri);
const { ExerciseModel, SettingModel } = await import('../models/index.ts');
const { seedDatabase } = await import('../seed.ts');
const { listExercises } = await import('../repository.ts');
after(async () => { if (uri) await mongoose.disconnect(); });

test('a database from before the change is unlocked once, and nothing else about the exercise changes', { skip }, async () => {
  await seedDatabase();
  const raw = ExerciseModel.collection as unknown as { updateOne: (f: object, u: object) => Promise<unknown>; findOne: (f: object) => Promise<Record<string, unknown> | null>; countDocuments: (f: object) => Promise<number> };
  await raw.updateOne({ _id: 'conventional-deadlift' }, { $set: { isPro: true, recommendedReps: '3' } });
  await raw.updateOne({ _id: 'barbell-curl' }, { $set: { isPro: false } });
  await SettingModel.deleteOne({ _id: 'seeded:exercises-free-for-everyone' });
  await seedDatabase();
  assert.equal(await raw.countDocuments({ isPro: { $exists: true } }), 0);
  assert.equal((await raw.findOne({ _id: 'conventional-deadlift' }))?.recommendedReps, '3', 'an administrator’s own edit stays');
  const lib = await listExercises();
  assert.ok(lib.filter((e) => /deadlift/i.test(e.name)).length >= 8);
  assert.equal(lib.some((e) => 'isPro' in e), false);
});

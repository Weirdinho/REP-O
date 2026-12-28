/** Favourites and recent exercises against a real database. Skipped unless TEST_MONGODB_URI is set (name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { ExerciseModel, ExercisePrefsModel } from '../models/index.ts';
import { getExercisePrefs, markExerciseViewed, setExerciseFavorite } from '../controllers/exerciseController.ts';
import { MAX_RECENT } from '../../utils/exercisePrefs.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const tag = Math.random().toString(36).slice(2, 7);
const U = `usr-ep${tag}`;
const ids = Array.from({ length: MAX_RECENT + 3 }, (_, i) => `ex-${tag}-${i}`);

const call = (handler: any, req: any): Promise<{ status: number; body: any }> =>
  new Promise((resolve) => {
    let status = 200;
    const res: any = { json: (b: any) => { resolve({ status, body: b }); return res; }, status: (s: number) => { status = s; return res; } };
    handler({ authUser: { id: U }, params: {}, body: {}, ...req }, res, (e: any) => resolve({ status: e?.status ?? 500, body: { error: e?.message } }));
  });
const settle = () => new Promise((r) => setTimeout(r, 150));

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  await ExerciseModel.insertMany(ids.map((id) => ({ _id: id, name: id, muscleGroup: 'Chest', equipment: 'Bodyweight' })), { ordered: false }).catch(() => undefined);
});
after(async () => {
  if (skip) return;
  await Promise.all([ExerciseModel.deleteMany({ _id: { $in: ids } }), ExercisePrefsModel.deleteOne({ _id: U })]);
  await mongoose.disconnect();
});

test('favourite, list, unfavourite', { skip }, async () => {
  let r = await call(setExerciseFavorite, { params: { id: ids[0] }, body: { favorite: true } });
  assert.deepEqual(r.body.favorites, [ids[0]]);
  r = await call(setExerciseFavorite, { params: { id: ids[1] }, body: {} });
  assert.deepEqual(r.body.favorites, [ids[1], ids[0]]);
  r = await call(setExerciseFavorite, { params: { id: ids[1] }, body: { favorite: true } });
  assert.deepEqual(r.body.favorites, [ids[1], ids[0]], 'no duplicates');
  r = await call(getExercisePrefs, {});
  assert.deepEqual(r.body.favorites, [ids[1], ids[0]]);
  r = await call(setExerciseFavorite, { params: { id: ids[0] }, body: { favorite: false } });
  assert.deepEqual(r.body.favorites, [ids[1]]);
});

test('unknown exercises and blank ids are refused', { skip }, async () => {
  let r = await call(setExerciseFavorite, { params: { id: 'does-not-exist' }, body: { favorite: true } });
  assert.equal(r.status, 404);
  r = await call(markExerciseViewed, { body: { id: 'does-not-exist' } });
  assert.equal(r.status, 404);
  r = await call(markExerciseViewed, { body: { id: '' } });
  assert.equal(r.status, 400);
  r = await call(markExerciseViewed, { body: {} });
  assert.equal(r.status, 400);
});

test('recently viewed is most-recent-first and capped', { skip }, async () => {
  for (const id of ids) await call(markExerciseViewed, { body: { id } });
  let r = await call(getExercisePrefs, {});
  assert.equal(r.body.recent.length, MAX_RECENT);
  assert.equal(r.body.recent[0], ids[ids.length - 1]);
  r = await call(markExerciseViewed, { body: { id: ids[ids.length - MAX_RECENT] } });
  assert.equal(r.body.recent[0], ids[ids.length - MAX_RECENT]);
  assert.equal(new Set(r.body.recent).size, r.body.recent.length);
});

test('exercises removed from the library drop out of the lists', { skip }, async () => {
  await ExerciseModel.deleteOne({ _id: ids[ids.length - 1] });
  await settle();
  const r = await call(getExercisePrefs, {});
  assert.ok(!r.body.recent.includes(ids[ids.length - 1]));
  assert.ok(!r.body.favorites.includes('gone'));
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathOf, placeOf, samePlace } from './navHistory.ts';

const TABS = ['home', 'explore', 'workouts', 'exercises', 'progress', 'coach', 'nutrition', 'learn', 'profile', 'pricing', 'cardio', 'community', 'notifications'];
test('every place has its own address and is found again by it', () => {
  const paths = TABS.map((tab) => pathOf({ tab }));
  assert.equal(new Set(paths).size, TABS.length);
  TABS.forEach((tab, i) => assert.deepEqual(placeOf(paths[i]), { tab }));
  assert.equal(pathOf({ tab: 'profile' }), '/app/settings'); assert.equal(pathOf({ tab: 'explore' }), '/app/videos');
});
test('exercises and videos have one each, whatever their id looks like', () => {
  for (const id of ['barbell-bench-press', 'a b/ü?#']) assert.deepEqual(placeOf(pathOf({ tab: 'exercises', id })), { tab: 'exercises', id });
  assert.equal(pathOf({ tab: 'workouts', id: 'x' }), '/app/workouts', 'other tabs have no inner address');
});
test('anything else is not a place', () => {
  for (const p of ['/', '/admin', '/privacy', '/app/nope', '/app/workouts/1', '/app/exercises/a/b', '/app/exercises/%E0%A4%A', '/app/constructor']) assert.equal(placeOf(p), null, p);
  assert.deepEqual(placeOf('/app/'), { tab: 'home' });
  assert.ok(samePlace({ tab: 'home' }, { tab: 'home' }) && !samePlace({ tab: 'exercises', id: 'a' }, { tab: 'exercises' }) && !samePlace(null, null));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FAVORITES, MAX_RECENT, pruneToKnown, pushRecent, setFavorite } from './exercisePrefs.ts';

test('favourites add to the front, never duplicate and can be removed', () => {
  let r = setFavorite([], 'a', true);
  assert.deepEqual(r, { list: ['a'], changed: true, full: false });
  r = setFavorite(r.list, 'b', true);
  assert.deepEqual(r.list, ['b', 'a']);
  r = setFavorite(r.list, 'b', true);
  assert.equal(r.changed, false);
  assert.deepEqual(r.list, ['b', 'a']);
  r = setFavorite(r.list, 'a', false);
  assert.deepEqual(r, { list: ['b'], changed: true, full: false });
  assert.equal(setFavorite(['b'], 'zzz', false).changed, false);
});

test('favourites stop at the cap instead of silently dropping older ones', () => {
  const full = Array.from({ length: MAX_FAVORITES }, (_, i) => `e${i}`);
  const r = setFavorite(full, 'new', true);
  assert.equal(r.full, true);
  assert.equal(r.list.length, MAX_FAVORITES);
  assert.ok(!r.list.includes('new'));
  assert.equal(setFavorite(full, 'e3', true).full, false);
});

test('recent keeps the latest view first, moves repeats up and caps the list', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c'], 'c'), ['c', 'a', 'b']);
  let l: string[] = [];
  for (let i = 0; i < MAX_RECENT + 5; i++) l = pushRecent(l, `e${i}`);
  assert.equal(l.length, MAX_RECENT);
  assert.equal(l[0], `e${MAX_RECENT + 4}`);
});

test('removed exercises are dropped from both lists', () => {
  assert.deepEqual(pruneToKnown(['a', 'gone', 'b'], new Set(['a', 'b'])), ['a', 'b']);
});

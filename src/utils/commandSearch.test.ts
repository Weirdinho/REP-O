import assert from 'node:assert/strict';
import { test } from 'node:test';
import { find, score } from './commandSearch.ts';
import { KeyReader, SHORTCUTS, keysOf } from './shortcuts.ts';
import { SEED_EXERCISES } from '../data/exercises.ts';

const EX = SEED_EXERCISES.map((e) => ({ title: e.name, words: `${e.muscleGroup} ${e.equipment}` })), top = (q: string) => find(q, EX, 5).map((x) => x.title);
test('the obvious name comes first', () => {
  assert.match(top('bench press')[0], /^Barbell Bench Press|Bench Press$/);
  assert.match(top('romanian')[0], /Romanian/); assert.match(top('pullup')[0] ?? top('pull up')[0], /Pull/);
  assert.ok(top('squat').every((t) => /squat/i.test(t)));
});
test('words in any order, parts of words, small slips', () => {
  assert.ok(top('press bench').some((t) => /Bench Press/.test(t))); assert.ok(top('dead rom').some((t) => /Romanian Deadlift/.test(t))); assert.ok(top('bnch').some((t) => /Bench/.test(t)));
});
test('other words find it too, but names win', () => {
  const items = [{ title: 'Log food', words: 'eat meal diary' }, { title: 'Meal ideas' }];
  assert.deepEqual(find('meal', items).map((x) => x.title), ['Meal ideas', 'Log food']); assert.equal(find('diary', items)[0].title, 'Log food');
});
test('nothing typed shows everything in its order; nonsense shows nothing', () => {
  assert.equal(find('', EX, 999).length, EX.length); assert.equal(find('  ', EX)[0], EX[0]); assert.deepEqual(top('qzxv'), []); assert.equal(score('bench zzz', EX[0]), 0);
});

const press = (key: string, o: object = {}) => ({ key, mod: false, alt: false, shift: false, ...o });
test('pairs are read in time, and not when too slow', () => {
  const r = new KeyReader(); assert.equal(r.read(press('g'), 0, true), null); assert.equal(r.read(press('h'), 300, true), 'go:home');
  r.read(press('g'), 1000, true); assert.equal(r.read(press('h'), 5000, true), null, 'too late');
  r.read(press('g'), 6000, true); assert.equal(r.read(press('f'), 6100, true), 'food', 'another shortcut still works');
});
test('with single keys turned off only those with Ctrl or Command remain', () => {
  const r = new KeyReader(); assert.equal(r.read(press('/'), 0, false), null); assert.equal(r.read(press('g'), 0, false), null); assert.equal(r.read(press('h'), 1, false), null);
  assert.equal(r.read(press('k', { mod: true }), 2, false), 'menu'); assert.equal(r.read(press('z', { mod: true }), 3, false), 'undo'); assert.equal(r.read(press('Z', { mod: true, shift: true }), 4, true), null, 'redo is the browser’s'); assert.equal(r.read(press('k', { mod: true, alt: true }), 5, true), null);
});
test('no two shortcuts share their keys, and none hides the start of a pair', () => {
  const all = SHORTCUTS.map((s) => s.keys.join('+')); assert.equal(new Set(all).size, all.length);
  for (const s of SHORTCUTS) if (s.keys.length === 1) assert.ok(!SHORTCUTS.some((x) => x.keys.length === 2 && x.keys[0] === s.keys[0]), s.id);
  assert.deepEqual(keysOf('menu', true), ['⌘', 'K']); assert.deepEqual(keysOf('menu', false), ['Ctrl', 'K']);
});

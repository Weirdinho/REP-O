import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildProgramme, programmeStatus, setsForWeek, validWeeks, weekRule } from './programme.ts';

const base = [{ exerciseId: 'a', exerciseName: 'Bench', sets: 3, reps: '8' }, { exerciseId: 'b', exerciseName: 'Row', sets: 4, reps: '10' }];

test('a 3-week build then an easier week, repeating', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((w) => weekRule(w).phase), ['build', 'build', 'build', 'deload', 'build', 'build', 'build', 'deload']);
  assert.deepEqual([1, 2, 3, 5, 6].map((w) => weekRule(w).repsInReserve), [3, 2, 1, 3, 2]);
});

test('sets rise by at most two and drop to 60% in a deload, never below one', () => {
  assert.deepEqual([1, 2, 3, 4].map((w) => setsForWeek(3, w)), [3, 4, 5, 2]);
  assert.equal(setsForWeek(1, 4), 1);
  assert.equal(setsForWeek(20, 3), 20, 'capped at the 20-set limit');
});

test('buildProgramme keeps the base sets and totals each week', () => {
  const p = buildProgramme(base, 4);
  assert.equal(p.length, 4);
  assert.deepEqual(p[0].exercises.map((e) => e.sets), [3, 4]);
  assert.deepEqual(p[2].exercises.map((e) => e.sets), [5, 6]);
  assert.deepEqual(p[3].exercises.map((e) => [e.sets, e.baseSets]), [[2, 3], [2, 4]]);
  assert.equal(p[3].totalSets, 4);
  assert.deepEqual(buildProgramme(base, 4), p, 'deterministic');
});

test('week count is validated', () => {
  for (const n of [2, 13, 3.5, '4', NaN, null]) assert.equal(validWeeks(n), false);
  for (const n of [3, 4, 12]) assert.equal(validWeeks(n), true);
  assert.throws(() => buildProgramme(base, 1), RangeError);
});

test('status follows the person\'s own dates', () => {
  assert.deepEqual(programmeStatus('2027-01-04', '2026-12-30', 4), { state: 'upcoming', week: null, daysUntilStart: 5, endDate: '2027-01-31' });
  assert.equal(programmeStatus('2027-01-04', '2027-01-04', 4).week, 1);
  assert.equal(programmeStatus('2027-01-04', '2027-01-10', 4).week, 1);
  assert.equal(programmeStatus('2027-01-04', '2027-01-11', 4).week, 2);
  assert.equal(programmeStatus('2027-01-04', '2027-01-31', 4).week, 4);
  assert.equal(programmeStatus('2027-01-04', '2027-02-01', 4).state, 'finished');
});

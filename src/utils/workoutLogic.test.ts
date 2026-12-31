import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPreviousMap, clampNumber, nextInSuperset, nextSetType, normalizeGroups, previousForSet, shouldStartRest,
  toggleSupersetWithNext,
} from './workoutLogic.ts';
import type { WorkoutSession } from '../types/repwise.ts';

test('nextSetType cycles', () => {
  assert.equal(nextSetType(undefined), 'warmup');
  assert.equal(nextSetType('warmup'), 'drop');
  assert.equal(nextSetType('drop'), 'backoff');
  assert.equal(nextSetType('backoff'), 'failure');
  assert.equal(nextSetType('failure'), 'restpause');
  assert.equal(nextSetType('restpause'), 'normal');
});

test('clampNumber', () => {
  assert.equal(clampNumber(-5, 0, 100), 0);
  assert.equal(clampNumber(5000, 0, 1000), 1000);
  assert.equal(clampNumber(NaN, 0, 10), 0);
  assert.equal(clampNumber(8.6, 0, 99, true), 9);
});

const sess = (id: string, completedAt: string, sets: any[]): WorkoutSession => ({
  id, userId: 'u', title: 't', durationSec: 1, totalVolumeKg: 0, totalSets: 0, totalReps: 0, notes: '', newPRs: [], completedAt,
  exercises: [{ exerciseId: 'bench', exerciseName: 'Bench', muscleGroup: 'Chest', sets }],
});

test('previous map uses latest session with completed sets and pairs warm-ups separately', () => {
  const s = [
    sess('1', '2026-01-01T10:00:00Z', [{ setNumber: 1, reps: 5, weightKg: 50, completed: true }]),
    sess('2', '2026-02-01T10:00:00Z', [
      { setNumber: 1, type: 'warmup', reps: 10, weightKg: 20, completed: true },
      { setNumber: 2, reps: 8, weightKg: 60, completed: true },
      { setNumber: 3, reps: 7, weightKg: 62.5, completed: true },
      { setNumber: 4, reps: 6, weightKg: 70, completed: false },
    ]),
  ];
  const prev = buildPreviousMap(s).get('bench');
  assert.equal(prev?.date, '2026-02-01T10:00:00Z');
  assert.equal(prev?.sets.length, 3);
  const cur = [{ type: 'warmup' as const }, { type: 'normal' as const }, { type: 'normal' as const }, { type: 'normal' as const }];
  assert.deepEqual(previousForSet(prev, cur, 0), { weightKg: 20, reps: 10 });
  assert.deepEqual(previousForSet(prev, cur, 1), { weightKg: 60, reps: 8 });
  assert.deepEqual(previousForSet(prev, cur, 3), { weightKg: 62.5, reps: 7 }); // falls back to last
  assert.equal(previousForSet(undefined, cur, 0), null);
  assert.equal(buildPreviousMap([]).size, 0);
});

test('superset linking, unlinking and normalisation', () => {
  let g = toggleSupersetWithNext([undefined, undefined, undefined, undefined], 1);
  assert.deepEqual(g, [undefined, 1, 1, undefined]);
  g = toggleSupersetWithNext(g, 2); // extend to third
  assert.deepEqual(g, [undefined, 1, 1, 1]);
  g = toggleSupersetWithNext(g, 1); // unlink after idx1 -> [2,3] new group
  assert.deepEqual(g, [undefined, undefined, 1, 1]);
  assert.deepEqual(normalizeGroups([5, 5, undefined, 9]), [1, 1, undefined, undefined]);
  assert.deepEqual(toggleSupersetWithNext([1, 1], 1), [1, 1]); // last index: no-op
});

test('rest only after the last exercise of a superset', () => {
  const g = [undefined, 1, 1, undefined];
  assert.equal(shouldStartRest(g, 0), true);
  assert.equal(shouldStartRest(g, 1), false);
  assert.equal(shouldStartRest(g, 2), true);
});

test('nextInSuperset rotates through the group', () => {
  const g = [1, 1, undefined];
  assert.equal(nextInSuperset(g, [true, true, true], 0), 1);
  assert.equal(nextInSuperset(g, [true, true, true], 1), 0);
  assert.equal(nextInSuperset(g, [false, false, true], 1), null);
  assert.equal(nextInSuperset(g, [true, true, true], 2), null);
});

test('tempo validation', async () => {
  const { isValidTempo, sanitizeTempoInput } = await import('./workoutLogic.ts');
  assert.equal(isValidTempo('3-1-1-0'), true);
  assert.equal(isValidTempo('X-0-X-0'), true);
  assert.equal(isValidTempo('3-1-1'), false);
  assert.equal(isValidTempo('10-1-1-0'), false);
  assert.equal(sanitizeTempoInput('3-1-1-0abc'), '3-1-1-0');
  assert.equal(sanitizeTempoInput('x-1'), 'X-1');
});

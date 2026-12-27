import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWorkout, validateMacros, parseFenceBody, blockToFence, restLabel } from './coachBlocks.ts';

test('workout validation keeps good data and strips bad optional fields', () => {
  const v = validateWorkout({ exercises: [{ name: ' Squat ', sets: 4, reps: '8-10', weightKg: 80, restSec: 120, rpe: 8, muscles: ['Quads', 5, 'x'.repeat(50)], note: 'Brace.', extra: 'ignored' }] })!;
  assert.deepEqual(v.exercises[0], { name: 'Squat', sets: 4, reps: '8–10', weightKg: 80, restSec: 120, rpe: 8, muscles: ['Quads'], note: 'Brace.' });
  const loose = validateWorkout({ exercises: [{ name: 'Row', sets: 99, reps: 'lots of them', weightKg: -3, restSec: 99999, rpe: 14 }, { name: '' }, null, 7] })!;
  assert.deepEqual(loose.exercises, [{ name: 'Row', muscles: [] }]);
  assert.equal(validateWorkout({ exercises: [] }), null);
  assert.equal(validateWorkout({ exercises: 'x' }), null);
  assert.equal(validateWorkout(null), null);
  assert.equal(validateWorkout('Squat'), null);
  assert.equal(validateWorkout({ exercises: Array.from({ length: 50 }, (_, i) => ({ name: `Move ${i}` })) })!.exercises.length, 20);
});

test('numbers sent as strings are accepted only when numeric', () => {
  const v = validateWorkout({ exercises: [{ name: 'Press', sets: '3', reps: 10, weightKg: '42.5' }] })!;
  assert.equal(v.exercises[0].sets, 3);
  assert.equal(v.exercises[0].reps, '10');
  assert.equal(v.exercises[0].weightKg, 42.5);
});

test('macro validation never accepts invented units or negative values', () => {
  assert.deepEqual(validateMacros({ items: [{ label: 'Protein', value: 120, unit: 'g', target: 150 }, { label: 'Bad', value: -1, unit: 'g' }, { label: 'Odd', value: 3, unit: 'lbs' }] }), { items: [{ label: 'Protein', value: 120, unit: 'g', target: 150 }] });
  assert.equal(validateMacros({ items: [] }), null);
});

test('fences round-trip and invalid bodies are rejected', () => {
  const w = validateWorkout({ exercises: [{ name: 'Press' }] })!;
  const fence = blockToFence('workout', w);
  const body = /```repwise-workout\n(.*)\n```/.exec(fence)![1];
  assert.equal(parseFenceBody('repwise-workout', body)?.kind, 'workout');
  assert.equal(parseFenceBody('repwise-workout', '{nope'), null);
  assert.equal(parseFenceBody('js', body), null);
  assert.equal(parseFenceBody('repwise-workout', 'x'.repeat(30000)), null);
});

test('rest labels', () => {
  assert.equal(restLabel(90), '1.5 min rest');
  assert.equal(restLabel(60), '1 min rest');
  assert.equal(restLabel(45), '45 sec rest');
  assert.equal(restLabel(120), '2 min rest');
});

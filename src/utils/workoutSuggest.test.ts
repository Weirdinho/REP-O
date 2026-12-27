import test from 'node:test';
import assert from 'node:assert/strict';
import { actionLabel, applyTarget, formatTarget, parseSuggestions } from './workoutSuggest.ts';

const row = (o: Record<string, unknown>) => ({
  recommendationId: 'r1', exerciseId: 'bench', action: 'increase_weight', nextWeightKg: 62.5, targetReps: 8,
  targetSets: 3, confidence: 'high', reasons: ['Hit 8 reps on all sets at 60 kg.', 'RPE 8'], status: 'pending', ...o,
});

test('Free payload parses; Pro-only extras are ignored', () => {
  const free = parseSuggestions({ plan: 'free', recommendations: [row({})], proLocked: ['x'] });
  const pro = parseSuggestions({ plan: 'pro', recommendations: [row({ stalled: false, substitutions: [] })], explanation: null });
  assert.equal(free.get('bench')?.weightKg, 62.5);
  assert.equal(free.get('bench')?.reasons[0], 'Hit 8 reps on all sets at 60 kg.');
  assert.deepEqual(free.get('bench'), pro.get('bench'));
});

test('insufficient_data, missing id, dismissed and superseded show nothing', () => {
  const m = parseSuggestions({ recommendations: [
    row({ action: 'insufficient_data', recommendationId: null, nextWeightKg: null, exerciseId: 'a' }),
    row({ recommendationId: null, exerciseId: 'b' }),
    row({ status: 'dismissed', exerciseId: 'c' }),
    row({ status: 'superseded', exerciseId: 'd' }),
    row({ targetReps: null, exerciseId: 'e' }),
    'junk', null,
  ] });
  assert.equal(m.size, 0);
  assert.equal(parseSuggestions(null).size, 0);
  assert.equal(parseSuggestions({ recommendations: 'x' }).size, 0);
});

test('modified rows use the athlete number; bodyweight has no weight', () => {
  const m = parseSuggestions({ recommendations: [
    row({ status: 'modified', userNextWeightKg: 61 }),
    row({ exerciseId: 'pullup', nextWeightKg: null, action: 'increase_reps', targetReps: 9 }),
  ] });
  assert.equal(m.get('bench')?.weightKg, 61);
  assert.equal(m.get('bench')?.status, 'modified');
  assert.equal(formatTarget(m.get('pullup')!.weightKg, 9), '9 reps');
  assert.equal(formatTarget(62.5, 8), '62.5 kg × 8');
  assert.equal(formatTarget(60, 5), '60 kg × 5');
});

test('applyTarget leaves ticked sets and warm-ups alone', () => {
  const sets = [
    { completed: true, type: 'normal', weightKg: 60, reps: 8 },
    { completed: false, type: 'warmup', weightKg: 20, reps: 10 },
    { completed: false, type: 'normal', weightKg: 60, reps: 8 },
  ];
  const r = applyTarget(sets, 62.5, 9);
  assert.deepEqual(r[0], sets[0]);
  assert.deepEqual(r[1], sets[1]);
  assert.deepEqual(r[2], { completed: false, type: 'normal', weightKg: 62.5, reps: 9 });
  assert.equal(applyTarget(sets, null, 9)[2].weightKg, 60);
  assert.equal(actionLabel('increase_weight'), 'Add weight');
  assert.equal(actionLabel('zzz'), 'Suggested');
});

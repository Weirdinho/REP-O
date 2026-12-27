import test from 'node:test';
import assert from 'node:assert/strict';
import { applySuggestionToSets, parseModifyWeight, suggestionView, type RecommendationRow } from './suggestion.ts';

const row = (o: Partial<RecommendationRow> = {}): RecommendationRow => ({
  recommendationId: 'r1', status: 'pending', exerciseId: 'bench', action: 'increase_weight', nextWeightKg: 62.5, targetReps: 8, ...o,
});

test('shows the suggestion label', () => {
  const v = suggestionView(row())!;
  assert.equal(v.label, 'Suggested: 62.5 kg × 8');
  assert.equal(v.state, 'pending');
  assert.equal(v.actionLabel, 'Add weight');
});
test('nothing for insufficient data, no id, dismissed, superseded or no numbers', () => {
  assert.equal(suggestionView(row({ action: 'insufficient_data', recommendationId: null, nextWeightKg: null, targetReps: null })), null);
  assert.equal(suggestionView(row({ recommendationId: null })), null);
  assert.equal(suggestionView(row({ status: 'dismissed' })), null);
  assert.equal(suggestionView(row({ status: 'superseded' })), null);
  assert.equal(suggestionView(row({ status: 'none' })), null);
  assert.equal(suggestionView(row({ nextWeightKg: null, targetReps: null })), null);
  assert.equal(suggestionView(null), null);
});
test('bodyweight shows reps only; modified shows the user weight', () => {
  assert.equal(suggestionView(row({ nextWeightKg: null, targetReps: 12, action: 'increase_reps' }))!.label, 'Suggested: 12 reps');
  const m = suggestionView(row({ status: 'modified', userNextWeightKg: 61 }))!;
  assert.equal(m.label, 'Suggested: 61 kg × 8');
  assert.equal(m.state, 'modified');
});
test('Free payload (no stalled / substitutions) works the same', () => {
  assert.ok(suggestionView(row({ stalled: undefined, reasons: ['Hit 8 reps on all sets.'] })));
});
test('apply only touches unfinished working sets', () => {
  const sets = [
    { completed: true, weightKg: 60, reps: 8, type: 'normal' },
    { completed: false, weightKg: 60, reps: 8, type: 'warmup' },
    { completed: false, weightKg: 60, reps: 6, type: 'normal' },
  ];
  const out = applySuggestionToSets(sets, 62.5, 8);
  assert.deepEqual(out.map((s) => [s.weightKg, s.reps]), [[60, 8], [60, 8], [62.5, 8]]);
  assert.deepEqual(applySuggestionToSets(sets, null, 10)[2], { completed: false, weightKg: 60, reps: 10, type: 'normal' });
});
test('parseModifyWeight', () => {
  assert.equal(parseModifyWeight('61,5'), 61.5);
  assert.equal(parseModifyWeight(''), null);
  assert.equal(parseModifyWeight('abc'), null);
  assert.equal(parseModifyWeight('1001'), null);
  assert.equal(parseModifyWeight('-1'), null);
});

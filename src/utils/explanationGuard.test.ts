import test from 'node:test';
import assert from 'node:assert/strict';
import { numbersComeFrom } from './explanationGuard.ts';

const ctx = 'Bench: increase_weight; next weight 62.5 kg; target reps 8; sets 3; why: top of 8-12 range at 60 kg.';

test('accepts text that only reuses numbers from the context', () => {
  assert.equal(numbersComeFrom('Move up to 62.5 kg and aim for 8 reps over 3 sets.', ctx), true);
  assert.equal(numbersComeFrom('Move up to 62.50 kg, 8 reps.', ctx), true);
  assert.equal(numbersComeFrom('No numbers at all.', ctx), true);
});

test('rejects invented or changed numbers', () => {
  assert.equal(numbersComeFrom('Jump to 65 kg.', ctx), false);
  assert.equal(numbersComeFrom('Do 4 sets of 8.', ctx), false);
  assert.equal(numbersComeFrom('Add 10% more load.', ctx), false);
});

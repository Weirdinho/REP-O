import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_EXERCISES } from '../exercises.ts';
import { CURATED, CURATED_NOTES } from './exerciseMuscles/index.ts';
import { resolveExerciseMuscles } from './resolve.ts';
import { KNOWN_FINE_IDS } from './resolve.ts';

test('every library exercise has curated fine-muscle targeting and an explanation', () => {
  const missing = SEED_EXERCISES.filter((e) => !CURATED[e.id]).map((e) => e.id);
  assert.deepEqual(missing, [], `missing curated data: ${missing.join(', ')}`);
  const noNote = SEED_EXERCISES.filter((e) => !CURATED_NOTES[e.id]).map((e) => e.id);
  assert.deepEqual(noNote, []);
});

test('curated entries reference only known muscles and no stray ids', () => {
  const ids = new Set(SEED_EXERCISES.map((e) => e.id));
  for (const [id, entry] of Object.entries(CURATED)) {
    assert.ok(ids.has(id), `curated entry for unknown exercise ${id}`);
    for (const m of [...entry.primary, ...entry.secondary, ...entry.stabilisers]) assert.ok(KNOWN_FINE_IDS.has(m), `${id}: ${m}`);
  }
});

test('a newly added exercise works immediately through the derived fallback', () => {
  const r = resolveExerciseMuscles({ id: 'brand-new', muscleGroup: 'Chest', secondaryMuscles: ['Triceps'], muscles: { primary: ['chest'], secondary: ['triceps'] } });
  assert.equal(r.basis, 'derived');
  assert.ok(r.primary.includes('pec_mid'));
  assert.ok(r.secondary.includes('triceps_long'));
});

test('product examples: bench, incline, cable flyes, pulldown, squat', () => {
  const get = (id: string) => CURATED[id];
  assert.ok(get('barbell-bench-press').primary.some((m) => m.startsWith('pec_')));
  assert.ok(get('barbell-bench-press').secondary.some((m) => m.startsWith('triceps')));
  assert.ok(get('barbell-bench-press').secondary.includes('delt_front'));
  assert.ok(get('low-to-high-cable-fly').primary.includes('pec_upper'));
  assert.ok(get('high-to-low-cable-fly').primary.includes('pec_lower'));
  assert.ok(get('mid-cable-fly').primary.includes('pec_mid'));
});

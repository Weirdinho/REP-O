import test from 'node:test';
import assert from 'node:assert/strict';
import chest from '../../library/chest.ts';
import shoulders from '../../library/shoulders.ts';
import arms from '../../library/arms.ts';
import { FINE_MUSCLE_IDS, type FineMuscleId } from '../muscles.ts';
import { UPPER_MUSCLES, UPPER_MUSCLE_NOTES } from './upper.ts';

const ids = [...chest, ...shoulders, ...arms].map((x) => x.id);
const all = (id: string): FineMuscleId[] => {
  const e = UPPER_MUSCLES[id];
  return [...e.primary, ...e.secondary, ...e.stabilisers];
};

test('every chest/shoulders/arms exercise has an entry and a note, and no extras', () => {
  assert.ok(ids.length > 0);
  for (const id of ids) {
    assert.ok(UPPER_MUSCLES[id], `missing entry ${id}`);
    assert.ok(UPPER_MUSCLE_NOTES[id]?.length > 10, `missing note ${id}`);
  }
  assert.deepEqual(Object.keys(UPPER_MUSCLES).sort(), [...ids].sort());
  assert.deepEqual(Object.keys(UPPER_MUSCLE_NOTES).sort(), [...ids].sort());
});

test('entries use valid ids, non-empty primary, no muscle repeated across roles', () => {
  const valid = new Set<string>(FINE_MUSCLE_IDS);
  for (const id of ids) {
    const m = all(id);
    assert.ok(UPPER_MUSCLES[id].primary.length >= 1 && UPPER_MUSCLES[id].primary.length <= 3, `${id} primary size`);
    for (const x of m) assert.ok(valid.has(x), `${id}: invalid ${x}`);
    assert.equal(new Set(m).size, m.length, `${id}: duplicate muscle`);
  }
});

test('notes avoid numbers and percentages', () => {
  for (const id of ids) assert.doesNotMatch(UPPER_MUSCLE_NOTES[id], /\d|%|activation/i, id);
});

test('key examples hold', () => {
  const U = UPPER_MUSCLES;
  assert.deepEqual(U['flat-dumbbell-press'].primary, ['pec_mid']);
  for (const m of ['pec_lower', 'delt_front', 'triceps_lateral', 'triceps_long'] as const) assert.ok(U['flat-dumbbell-press'].secondary.includes(m));
  for (const id of ['incline-barbell-bench-press', 'machine-incline-press']) {
    assert.deepEqual(U[id].primary, ['pec_upper']);
    assert.ok(U[id].secondary.includes('delt_front'));
    assert.ok(U[id].secondary.includes('triceps_lateral'));
  }
  for (const id of ['decline-barbell-bench-press', 'decline-dumbbell-press']) assert.deepEqual(U[id].primary, ['pec_lower']);
  assert.deepEqual(U['mid-cable-fly'].primary, ['pec_mid']);
  assert.deepEqual(U['high-to-low-cable-fly'].primary, ['pec_lower']);
  assert.deepEqual(U['low-to-high-cable-fly'].primary, ['pec_upper']);
  assert.deepEqual(U['seated-dumbbell-lateral-raise'].primary, ['delt_side']);
  assert.deepEqual(U['cable-lateral-raise'].primary, ['delt_side']);
  assert.deepEqual(U['face-pull'].primary, ['delt_rear']);
  for (const m of ['rhomboids', 'traps_mid', 'rotator_cuff'] as const) assert.ok(all('face-pull').includes(m));
  assert.equal(U['rope-tricep-pushdown'].primary[0], 'triceps_lateral');
  assert.ok(U['rope-tricep-pushdown'].secondary.includes('triceps_long'));
  assert.deepEqual(U['overhead-cable-tricep-extension'].primary, ['triceps_long']);
  for (const id of ['preacher-curl', 'incline-dumbbell-curl']) assert.deepEqual(U[id].primary, ['biceps']);
  assert.ok(U['hammer-curl'].primary.includes('biceps') && U['hammer-curl'].primary.includes('brachioradialis'));
  assert.deepEqual(U['barbell-wrist-curl'].primary, ['forearm_flexors']);
  assert.deepEqual(U['reverse-wrist-curl'].primary, ['forearm_extensors']);
  // standing press braces the trunk; the seated machine press does not
  for (const m of ['abs_upper', 'obliques', 'erector_spinae'] as const) assert.ok(U['barbell-overhead-press'].stabilisers.includes(m));
  assert.equal(U['machine-shoulder-press'].stabilisers.length, 0);
});

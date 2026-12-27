import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_EXERCISES } from '../../exercises.ts';
import back from '../../library/back.ts';
import core from '../../library/core.ts';
import { FINE_MUSCLE_IDS } from '../muscles.ts';
import { BACKCORE_MUSCLES, BACKCORE_MUSCLE_NOTES } from './backcore.ts';

const ids = [...SEED_EXERCISES.slice(0, 23).map((e) => e.id), ...back.map((e) => e.id), ...core.map((e) => e.id)];
const valid = new Set<string>(FINE_MUSCLE_IDS);
const get = (id: string) => {
  const e = BACKCORE_MUSCLES[id];
  assert.ok(e, `missing entry ${id}`);
  return e;
};

test('every targeted exercise has a valid entry and a note', () => {
  assert.equal(ids.length, 81);
  for (const id of ids) {
    const e = get(id);
    assert.ok(e.primary.length > 0, `${id} has no primary`);
    const all = [...e.primary, ...e.secondary, ...e.stabilisers];
    assert.equal(new Set(all).size, all.length, `${id} repeats a muscle`);
    for (const x of all) assert.ok(valid.has(x), `${id}: invalid muscle ${x}`);
    assert.ok((BACKCORE_MUSCLE_NOTES[id] ?? '').length > 20, `${id} note missing`);
    assert.ok(!/\d\s*%|activation/i.test(BACKCORE_MUSCLE_NOTES[id]), `${id} note has numbers`);
  }
  assert.deepEqual(Object.keys(BACKCORE_MUSCLES).filter((k) => !ids.includes(k)), []);
  assert.deepEqual(Object.keys(BACKCORE_MUSCLE_NOTES).sort(), Object.keys(BACKCORE_MUSCLES).sort());
});

test('pulldowns: lats primary, biceps and scapular muscles secondary', () => {
  for (const id of ['lat-pulldown', 'wide-grip-lat-pulldown', 'close-grip-lat-pulldown', 'neutral-grip-lat-pulldown', 'reverse-grip-lat-pulldown']) {
    const e = get(id);
    assert.deepEqual(e.primary, ['lats']);
    for (const x of ['biceps', 'rhomboids', 'traps_lower', 'delt_rear'] as const) assert.ok(e.secondary.includes(x), `${id} ${x}`);
    assert.ok(e.stabilisers.includes('forearm_flexors') && e.stabilisers.includes('abs_upper'));
  }
  assert.deepEqual(get('straight-arm-pulldown').primary, ['lats']);
});

test('rows: back movers primary, delts and biceps secondary, erectors only when unsupported', () => {
  const rows = ids.filter((id) => /row/.test(id) && !/rack/.test(id) && id !== 'dead-bug-core');
  assert.ok(rows.length >= 14);
  for (const id of rows) {
    const e = get(id);
    assert.ok(e.primary.some((x) => x === 'lats' || x === 'rhomboids' || x === 'traps_mid'), id);
    assert.ok(e.secondary.includes('delt_rear') && e.secondary.includes('biceps'), id);
  }
  for (const id of ['machine-chest-supported-row', 'chest-supported-dumbbell-row', 'seated-machine-row', 'machine-high-row']) {
    assert.ok(!get(id).stabilisers.includes('erector_spinae'), id);
  }
  for (const id of ['bent-over-barbell-row', 'pendlay-row', 'bent-over-dumbbell-row', 't-bar-row']) {
    assert.ok(get(id).stabilisers.includes('erector_spinae'), id);
  }
});

test('vertical pulls, shrug-free back moves and deadlift family', () => {
  for (const id of ['pull-up', 'wide-grip-pull-up', 'neutral-grip-pull-up', 'assisted-pull-up']) {
    assert.deepEqual(get(id).primary, ['lats']);
    assert.ok(get(id).secondary.includes('biceps'));
  }
  assert.ok(get('chin-up').primary.includes('lats') && get('chin-up').primary.includes('biceps'));
  const dl = get('conventional-deadlift');
  for (const x of ['glute_max', 'erector_spinae', 'hamstrings_lateral']) assert.ok(dl.primary.includes(x as never));
  assert.ok(dl.secondary.includes('vastus_lateralis'));
  for (const x of ['lats', 'forearm_flexors', 'traps_upper']) assert.ok(dl.stabilisers.includes(x as never));
  for (const id of ['hyperextension', 'superman']) {
    assert.ok(get(id).primary.includes('erector_spinae') && get(id).primary.includes('glute_max'));
  }
});

test('core examples', () => {
  assert.deepEqual(get('crunch').primary, ['abs_upper']);
  for (const id of ['lying-leg-raise', 'hanging-leg-raise', 'hanging-knee-raise']) {
    assert.ok(get(id).primary.includes('abs_lower') && get(id).primary.includes('hip_flexors'), id);
  }
  const rc = get('reverse-crunch');
  assert.ok(rc.primary.includes('abs_lower') && [...rc.primary, ...rc.secondary].includes('hip_flexors'));
  assert.ok(get('forearm-plank').primary.includes('abs_upper') && get('forearm-plank').primary.includes('abs_lower'));
  for (const id of ['side-plank', 'russian-twist', 'weighted-russian-twist', 'woodchopper-high-to-low', 'woodchopper-low-to-high']) {
    assert.ok(get(id).primary.includes('obliques'), id);
  }
  const wheel = get('ab-wheel-rollout');
  assert.ok(wheel.primary.includes('abs_upper') && wheel.stabilisers.includes('lats') && wheel.stabilisers.includes('serratus'));
  assert.ok(get('pallof-press').primary.includes('obliques'));
  assert.ok(get('forearm-plank').stabilisers.includes('erector_spinae'));
});

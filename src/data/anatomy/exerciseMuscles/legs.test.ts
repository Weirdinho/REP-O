import test from 'node:test';
import assert from 'node:assert/strict';
import quads from '../../library/quads.ts';
import posterior from '../../library/posterior.ts';
import { FINE_MUSCLE_IDS } from '../muscles.ts';
import { LEG_MUSCLES, LEG_MUSCLE_NOTES } from './legs.ts';

const ids = [...quads, ...posterior].map((x) => x.id);
const valid = new Set<string>(FINE_MUSCLE_IDS);
const QUADS = ['rectus_femoris', 'vastus_lateralis', 'vastus_medialis'];
const HAMS = ['hamstrings_lateral', 'hamstrings_medial'];
const has = (id: string, role: 'primary' | 'secondary' | 'stabilisers', ms: string[]) => {
  for (const m of ms) assert.ok((LEG_MUSCLES[id][role] as string[]).includes(m), `${id} ${role} should include ${m}`);
};

test('every quads/posterior exercise has an entry and a note, and nothing extra', () => {
  for (const id of ids) {
    assert.ok(LEG_MUSCLES[id], `missing entry ${id}`);
    assert.ok(LEG_MUSCLE_NOTES[id]?.length > 20, `missing note ${id}`);
  }
  assert.deepEqual(Object.keys(LEG_MUSCLES).sort(), [...ids].sort());
  assert.deepEqual(Object.keys(LEG_MUSCLE_NOTES).sort(), [...ids].sort());
});

test('entries use valid ids, have primaries and no muscle repeated across roles', () => {
  for (const [id, en] of Object.entries(LEG_MUSCLES)) {
    assert.ok(en.primary.length > 0, id);
    const all = [...en.primary, ...en.secondary, ...en.stabilisers];
    for (const m of all) assert.ok(valid.has(m), `${id}: bad muscle ${m}`);
    assert.equal(new Set(all).size, all.length, `${id}: duplicate muscle across roles`);
  }
});

test('notes avoid numbers and percentages', () => {
  for (const [id, n] of Object.entries(LEG_MUSCLE_NOTES)) assert.ok(!/\d|%|activation/i.test(n), id);
});

test('squat patterns', () => {
  has('front-squat', 'primary', [...QUADS, 'glute_max']);
  has('front-squat', 'secondary', [...HAMS, 'hip_adductors', 'glute_med']);
  has('front-squat', 'stabilisers', ['erector_spinae', 'abs_upper', 'abs_lower']);
  has('hack-squat', 'primary', QUADS);
  has('hack-squat', 'secondary', ['glute_max']);
  assert.deepEqual(LEG_MUSCLES['hack-squat'].stabilisers, []);
  has('leg-press', 'primary', QUADS);
  has('leg-press', 'secondary', ['glute_max']);
  assert.ok(!LEG_MUSCLES['leg-press'].stabilisers.includes('erector_spinae'));
  has('dumbbell-sumo-squat', 'primary', ['hip_adductors', 'glute_max']);
});

test('isolation machines', () => {
  assert.deepEqual([...LEG_MUSCLES['leg-extension'].primary].sort(), [...QUADS].sort());
  assert.deepEqual(LEG_MUSCLES['leg-extension'].secondary, []);
  assert.deepEqual(LEG_MUSCLES['leg-extension'].stabilisers, []);
  for (const id of ['seated-leg-curl', 'lying-leg-curl']) {
    has(id, 'primary', HAMS);
    has(id, 'secondary', ['gastrocnemius']);
  }
  has('hip-abductor-machine', 'primary', ['glute_med']);
  has('hip-adductor-machine', 'primary', ['hip_adductors']);
});

test('hinges, bridges, lunges, calves', () => {
  for (const id of ['stiff-leg-deadlift', 'dumbbell-romanian-deadlift']) {
    has(id, 'primary', [...HAMS, 'glute_max']);
    has(id, 'secondary', ['erector_spinae']);
    has(id, 'stabilisers', ['lats', 'forearm_flexors', 'traps_upper']);
  }
  has('good-morning', 'primary', ['erector_spinae', ...HAMS, 'glute_max']);
  has('sumo-deadlift', 'primary', ['glute_max']);
  has('sumo-deadlift', 'stabilisers', ['lats', 'traps_upper', 'forearm_flexors']);
  for (const id of ['dumbbell-hip-thrust', 'glute-bridge', 'barbell-glute-bridge']) {
    has(id, 'primary', ['glute_max']);
    has(id, 'secondary', HAMS);
  }
  for (const id of ['bulgarian-split-squat', 'reverse-lunge', 'walking-lunge', 'forward-lunge']) {
    has(id, 'primary', [...QUADS, 'glute_max']);
    has(id, 'stabilisers', ['glute_med']);
  }
  has('dumbbell-step-up', 'primary', [...QUADS, 'glute_max']);
  has('single-leg-calf-raise', 'primary', ['gastrocnemius']);
  has('single-leg-calf-raise', 'secondary', ['soleus']);
  has('seated-calf-raise', 'primary', ['soleus']);
});

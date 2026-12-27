import test from 'node:test';
import assert from 'node:assert/strict';
import type { Exercise } from '../types/repwise.ts';
import type { FineMuscleId } from '../data/anatomy/muscles.ts';
import { FINE_MUSCLES } from '../data/anatomy/muscles.ts';
import {
  buildMapQuery,
  customRangeError,
  exerciseAnatomy,
  exercisesTargeting,
  filterByFineMuscle,
  formatSets,
  hasTrainingData,
  intensityRecord,
  muscleTableRows,
  rankMuscles,
  roleRecord,
  sessionsKey,
  setsLabel,
  shiftYmd,
  shortDay,
  type MuscleMapResponse,
  type MuscleStat,
} from './muscleMapClient.ts';

const ex = (id: string, name: string, anatomy: Exercise['anatomy'], extra: Partial<Exercise> = {}): Exercise =>
  ({ id, name, muscleGroup: 'Chest', secondaryMuscles: [], ...extra, anatomy }) as Exercise;

const bench = ex('bench', 'Bench Press', { primary: ['pec_mid'], secondary: ['triceps_lateral', 'delt_front'], stabilisers: ['rotator_cuff'], basis: 'curated', note: 'Flat press.' });
const incline = ex('incline', 'Incline Press', { primary: ['pec_upper'], secondary: ['pec_mid', 'delt_front'], stabilisers: [], basis: 'curated' });
const pushup = ex('pushup', 'Push-up', { primary: ['pec_mid'], secondary: ['delt_front'], stabilisers: [], basis: 'derived' });
const row = ex('row', 'Row', { primary: ['lats'], secondary: ['delt_front'], stabilisers: [], basis: 'curated' });

test('exerciseAnatomy uses server data, drops unknown ids and keeps the note', () => {
  const a = exerciseAnatomy(ex('x', 'X', { primary: ['pec_mid', 'bogus' as FineMuscleId], secondary: [], stabilisers: [], basis: 'curated', note: 'n' }));
  assert.deepEqual(a.primary, ['pec_mid']);
  assert.equal(a.note, 'n');
});

test('exerciseAnatomy falls back to the resolver when the server sent none', () => {
  const a = exerciseAnatomy(ex('unknown-xyz', 'Unknown', undefined, { muscleGroup: 'Biceps' }));
  assert.equal(a.basis, 'derived');
  assert.ok(a.primary.includes('biceps'));
  assert.equal(a.note, undefined);
});

test('roleRecord: primary beats secondary beats stabiliser', () => {
  const r = roleRecord({ primary: ['pec_mid'], secondary: ['pec_mid', 'delt_front'], stabilisers: ['delt_front', 'neck'] });
  assert.equal(r.pec_mid, 'primary');
  assert.equal(r.delt_front, 'secondary');
  assert.equal(r.neck, 'stabiliser');
});

test('exercisesTargeting: primary first, excludes self, honours the limit', () => {
  const list = exercisesTargeting([bench, incline, pushup, row], 'delt_front', { excludeId: 'bench', limit: 2 });
  assert.equal(list.length, 2);
  const mid = exercisesTargeting([bench, incline, pushup, row], 'pec_mid', { excludeId: 'bench' });
  assert.deepEqual(mid.map((m) => [m.exercise.id, m.role]), [['pushup', 'primary'], ['incline', 'secondary']]);
  assert.deepEqual(exercisesTargeting([row], 'pec_mid'), []);
});

test('filterByFineMuscle: primary only, then with secondary; null keeps all', () => {
  const all = [bench, incline, pushup, row];
  assert.deepEqual(filterByFineMuscle(all, 'pec_mid', false).map((e) => e.id), ['bench', 'pushup']);
  assert.deepEqual(filterByFineMuscle(all, 'pec_mid', true).map((e) => e.id), ['bench', 'incline', 'pushup']);
  assert.equal(filterByFineMuscle(all, null, false).length, 4);
});

test('buildMapQuery only adds dates for custom ranges', () => {
  assert.equal(buildMapQuery({ period: 'week', from: '2026-01-01', to: '2026-01-02' }), 'period=week');
  assert.equal(buildMapQuery({ period: 'custom', from: '2026-01-01', to: '2026-01-02' }), 'period=custom&from=2026-01-01&to=2026-01-02');
});

test('customRangeError mirrors the server rules', () => {
  assert.equal(customRangeError('2026-01-01', '2026-01-31'), null);
  assert.match(customRangeError('', '2026-01-31') ?? '', /Pick/);
  assert.match(customRangeError('2026-02-30', '2026-03-01') ?? '', /Pick/);
  assert.match(customRangeError('2026-02-01', '2026-01-01') ?? '', /must not be after/);
  assert.equal(customRangeError('2026-01-01', '2026-12-31'), null); // 365 days
  assert.match(customRangeError('2025-01-01', '2026-12-31') ?? '', /at most 366/);
  assert.equal(customRangeError('2024-01-01', '2024-12-31'), null); // leap year, exactly 366
});

test('shiftYmd and shortDay are calendar-exact', () => {
  assert.equal(shiftYmd('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftYmd('2026-12-31', 1), '2027-01-01');
  assert.equal(shortDay(null), '–');
  assert.equal(shortDay('garbage'), '–');
  assert.ok(shortDay('2026-12-21T23:30:00.000Z').includes('21'));
});

test('formatSets / setsLabel', () => {
  assert.equal(formatSets(7.5), '7.5');
  assert.equal(formatSets(8), '8');
  assert.equal(formatSets(0.2), '0.2');
  assert.equal(formatSets(2.4999), '2.5');
  assert.equal(formatSets(NaN), '0');
  assert.equal(setsLabel(1), '1 effective set');
  assert.equal(setsLabel(7.5), '7.5 effective sets');
});

const stat = (effectiveSets: number, max: number): MuscleStat => ({
  effectiveSets, directSets: 0, secondarySets: 0, stabiliserSets: 0, exerciseCount: effectiveSets > 0 ? 1 : 0, sessionCount: effectiveSets > 0 ? 1 : 0,
  relativeIntensity: max ? effectiveSets / max : 0, lastTrainedAt: null, topExercise: null,
});
function response(values: Partial<Record<FineMuscleId, number>>): MuscleMapResponse {
  const max = Math.max(0, ...Object.values(values).map(Number));
  const muscles: Record<string, MuscleStat> = {};
  for (const m of FINE_MUSCLES) muscles[m.id] = stat(values[m.id] ?? 0, max);
  const coverage = FINE_MUSCLES.filter((m) => !(values[m.id] ?? 0)).map((m) => m.id);
  const completedSets = Object.keys(values).length ? 10 : 0;
  return {
    plan: 'free', range: { from: '2026-12-21', to: '2026-12-27', period: 'week', timezone: 'UTC' }, method: 'm',
    weights: { primary: 1, secondary: 0.5, stabiliser: 0.2 }, muscles, coverage, derivedExercises: [], totals: { sessions: 2, completedSets }, proLocked: [],
  };
}

test('intensityRecord keeps only trained muscles with the API value', () => {
  const r = intensityRecord(response({ pec_mid: 10, biceps: 5 }));
  assert.deepEqual(r, { pec_mid: 1, biceps: 0.5 });
  assert.deepEqual(intensityRecord(null), {});
});

test('rankMuscles: most, least (not repeating most) and untrained from coverage', () => {
  const vals: Partial<Record<FineMuscleId, number>> = { pec_mid: 12, lats: 9, biceps: 6, delt_front: 5, glute_max: 4, hamstrings_lateral: 2, soleus: 0.2 };
  const r = rankMuscles(response(vals));
  assert.deepEqual(r.most.map((m) => m.id), ['pec_mid', 'lats', 'biceps', 'delt_front', 'glute_max']);
  assert.deepEqual(r.least.map((m) => m.id), ['soleus', 'hamstrings_lateral']);
  assert.equal(r.untrained.length, FINE_MUSCLES.length - 7);
  assert.ok(!r.untrained.includes('pec_mid'));
});

test('rankMuscles with no data: nothing trained, everything untrained; null is empty', () => {
  const r = rankMuscles(response({}));
  assert.equal(r.most.length, 0);
  assert.equal(r.untrained.length, FINE_MUSCLES.length);
  assert.deepEqual(rankMuscles(null), { most: [], least: [], untrained: [] });
});

test('hasTrainingData needs counted sets, not just sessions', () => {
  assert.equal(hasTrainingData(response({ pec_mid: 3 })), true);
  assert.equal(hasTrainingData(response({})), false);
  assert.equal(hasTrainingData(null), false);
});

test('muscleTableRows lists all 36 muscles, busiest first', () => {
  const rows = muscleTableRows(response({ biceps: 3, lats: 8 }));
  assert.equal(rows.length, FINE_MUSCLES.length);
  assert.deepEqual(rows.slice(0, 2).map((r) => r.id), ['lats', 'biceps']);
});

test('sessionsKey changes when a session is added or edited', () => {
  const a = { id: 'a', completedAt: '2026-12-01T10:00:00Z', totalSets: 5, totalVolumeKg: 100 };
  const k1 = sessionsKey([a]);
  assert.notEqual(k1, sessionsKey([{ ...a, id: 'b' }, a]));
  assert.notEqual(k1, sessionsKey([{ ...a, totalSets: 6 }]));
  assert.equal(k1, sessionsKey([{ ...a }]));
});

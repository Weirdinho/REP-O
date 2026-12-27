import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMuscleVolume, resolveWeights, type ResolveMuscles, type VolumeSession } from './muscleVolume.ts';
import { resolveExerciseMuscles } from '../data/anatomy/resolve.ts';

const BENCH = { primary: ['pec_mid'], secondary: ['triceps_lateral', 'delt_front'], stabilisers: ['serratus'], basis: 'curated' } as const;
const ROW = { primary: ['lats'], secondary: ['biceps'], stabilisers: [], basis: 'curated' } as const;
const COARSE = { primary: ['pec_upper', 'pec_mid', 'pec_lower'], secondary: [], stabilisers: [], basis: 'derived' } as const;
const FIXTURE: Record<string, any> = { bench: BENCH, row: ROW, coarse: COARSE };
const resolver: ResolveMuscles = (id, hint) => FIXTURE[id] ?? resolveExerciseMuscles({ id, muscleGroup: hint.muscleGroup, secondaryMuscles: [] });

const set = (o: Record<string, unknown> = {}) => ({ completed: true, reps: 8, weightKg: 60, type: 'normal', ...o });
const sess = (id: string, at: string, exercises: Array<[string, any[]]>, extra: Record<string, unknown> = {}): VolumeSession => ({
  id,
  title: `T-${id}`,
  completedAt: at,
  exercises: exercises.map(([exerciseId, sets]) => ({ exerciseId, exerciseName: exerciseId.toUpperCase(), muscleGroup: 'Chest', sets })),
  ...extra,
});
const run = (sessions: VolumeSession[], o: Record<string, unknown> = {}) =>
  computeMuscleVolume({ sessions, resolveMuscles: resolver, from: '2026-03-02', to: '2026-03-08', ...o } as any);

const threeBench = sess('s1', '2026-03-03T10:00:00Z', [['bench', [set(), set(), set()]]]);

test('applies primary/secondary/stabiliser weights', () => {
  const r = run([threeBench]);
  assert.equal(r.muscles.pec_mid.effectiveSets, 3);
  assert.equal(r.muscles.triceps_lateral.effectiveSets, 1.5);
  assert.equal(r.muscles.delt_front.effectiveSets, 1.5);
  assert.equal(r.muscles.serratus.effectiveSets, 0.6);
  assert.equal(r.muscles.pec_mid.directSets, 3);
  assert.equal(r.muscles.triceps_lateral.secondarySets, 3);
  assert.equal(r.muscles.triceps_lateral.directSets, 0);
  assert.equal(r.muscles.serratus.stabiliserSets, 3);
  assert.equal(r.muscles.serratus.indirectSets, 3);
  assert.equal(r.totals.completedSets, 3);
  assert.equal(r.totals.sessions, 1);
});

test('warm-up sets are excluded and reported', () => {
  const r = run([sess('s1', '2026-03-03T10:00:00Z', [['bench', [set({ type: 'warmup' }), set()]]])]);
  assert.equal(r.muscles.pec_mid.effectiveSets, 1);
  assert.equal(r.totals.excluded.warmupSets, 1);
});

test('incomplete sets are excluded', () => {
  const r = run([sess('s1', '2026-03-03T10:00:00Z', [['bench', [set({ completed: false }), set({ completed: undefined }), set()]]])]);
  assert.equal(r.muscles.pec_mid.effectiveSets, 1);
  assert.equal(r.totals.excluded.incompleteSets, 2);
});

test('drop, failure, rest-pause and normal sets count as one each, RPE not required', () => {
  const r = run([sess('s1', '2026-03-03T10:00:00Z', [['bench', ['normal', 'drop', 'failure', 'restpause'].map((type) => set({ type }))]])]);
  assert.equal(r.muscles.pec_mid.effectiveSets, 4);
  assert.equal(r.muscles.pec_mid.directSets, 4);
});

test('duration-only sets are not resistance sets; weight or reps make them count (circuit too)', () => {
  const circuit = sess(
    'c1',
    '2026-03-04T10:00:00Z',
    [['bench', [set({ reps: 0, weightKg: 0, durationSec: 40 }), set({ reps: 0, weightKg: 20, durationSec: 40 }), set({ reps: 12, weightKg: 0, round: 2 })]]],
    { kind: 'circuit' },
  );
  const r = run([circuit]);
  assert.equal(r.muscles.pec_mid.effectiveSets, 2);
  assert.equal(r.totals.excluded.nonResistanceSets, 1);
});

test('custom weights override and are clamped to 0..1', () => {
  const r = run([threeBench], { weights: { secondary: 0.25, stabiliser: 5, primary: -2 } });
  assert.deepEqual(r.weights, { primary: 0, secondary: 0.25, stabiliser: 1 });
  assert.equal(r.muscles.pec_mid.effectiveSets, 0);
  assert.equal(r.muscles.delt_front.effectiveSets, 0.75);
  assert.equal(r.muscles.serratus.effectiveSets, 3);
  assert.deepEqual(resolveWeights({ primary: NaN as any }), { primary: 1, secondary: 0.5, stabiliser: 0.2 });
});

test('date range boundaries are inclusive and use the timezone day', () => {
  const sessions = [
    sess('before', '2026-03-01T23:59:59Z', [['bench', [set()]]]),
    sess('first', '2026-03-02T00:00:00Z', [['bench', [set()]]]),
    sess('last', '2026-03-08T23:59:59Z', [['bench', [set()]]]),
    sess('after', '2026-03-09T00:00:00Z', [['bench', [set()]]]),
  ];
  const r = run(sessions);
  assert.equal(r.muscles.pec_mid.effectiveSets, 2);
  assert.equal(r.totals.sessions, 2);
  // Lagos (UTC+1): 2026-03-08T23:30Z is already March 9 locally; 2026-03-01T23:30Z is March 2.
  const tz = run([sess('a', '2026-03-08T23:30:00Z', [['bench', [set()]]]), sess('b', '2026-03-01T23:30:00Z', [['bench', [set()]]])], { timezone: 'Africa/Lagos' });
  assert.equal(tz.totals.sessions, 1);
  assert.equal(tz.muscles.pec_mid.recentSessions[0].sessionId, 'b');
  assert.equal(tz.muscles.pec_mid.recentSessions[0].date, '2026-03-02');
});

test('weekly trend is zero-filled, Monday-based and covers the range', () => {
  const r = run([sess('s1', '2026-03-17T10:00:00Z', [['bench', [set(), set()]]])], { from: '2026-03-04', to: '2026-03-24' });
  const t = r.muscles.pec_mid.weeklyTrend;
  assert.deepEqual(t.map((p) => p.weekStart), ['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23']);
  assert.deepEqual(t.map((p) => p.effectiveSets), [0, 0, 2, 0]);
  assert.equal(r.muscles.neck.weeklyTrend.length, 4);
  assert.ok(r.muscles.neck.weeklyTrend.every((p) => p.effectiveSets === 0));
});

test('week boundaries follow the timezone (Sunday night in Los Angeles is Monday UTC)', () => {
  const r = run([sess('s', '2026-03-09T03:00:00Z', [['bench', [set()]]])], { from: '2026-03-02', to: '2026-03-15', timezone: 'America/Los_Angeles' });
  assert.deepEqual(r.muscles.pec_mid.weeklyTrend.map((p) => p.effectiveSets), [1, 0]);
});

test('frequency per week = distinct training days / weeks in range', () => {
  const sessions = [
    sess('a', '2026-03-02T08:00:00Z', [['bench', [set()]]]),
    sess('b', '2026-03-02T18:00:00Z', [['bench', [set()]]]), // same day
    sess('c', '2026-03-05T08:00:00Z', [['bench', [set()]]]),
    sess('d', '2026-03-12T08:00:00Z', [['bench', [set()]]]),
  ];
  const r = run(sessions, { from: '2026-03-02', to: '2026-03-15' });
  assert.equal(r.range.days, 14);
  assert.equal(r.muscles.pec_mid.trainingDays, 3);
  assert.equal(r.muscles.pec_mid.sessionCount, 4);
  assert.equal(r.muscles.pec_mid.frequencyPerWeek, 1.5);
});

test('relativeIntensity is normalised to the busiest muscle and 0 with no data', () => {
  const r = run([threeBench]);
  assert.equal(r.muscles.pec_mid.relativeIntensity, 1);
  assert.equal(r.muscles.triceps_lateral.relativeIntensity, 0.5);
  assert.equal(r.muscles.delt_front.relativeIntensity, 0.5);
  assert.equal(r.muscles.neck.relativeIntensity, 0);
  assert.ok(Object.values(r.muscles).every((m) => m.relativeIntensity >= 0 && m.relativeIntensity <= 1));
  assert.ok(Object.values(run([]).muscles).every((m) => m.relativeIntensity === 0));
});

test('exerciseCount, lastTrainedAt, topExercises and recentSessions', () => {
  const sessions = [
    sess('a', '2026-03-02T08:00:00Z', [['bench', [set(), set()]], ['row', [set()]]]),
    sess('b', '2026-03-06T08:00:00Z', [['bench', [set()]], ['coarse', [set()]]]),
  ];
  const r = run(sessions);
  const pm = r.muscles.pec_mid;
  assert.equal(pm.exerciseCount, 2);
  assert.equal(pm.lastTrainedAt, '2026-03-06T08:00:00.000Z');
  assert.deepEqual(pm.topExercises.map((e) => [e.id, e.effectiveSets, e.sets, e.role]), [['bench', 3, 3, 'primary'], ['coarse', 1, 1, 'primary']]);
  assert.deepEqual(pm.recentSessions.map((s) => s.sessionId), ['b', 'a']);
  assert.equal(pm.recentSessions[1].exercises[0].sets, 2);
  assert.equal(r.muscles.biceps.recentSessions.length, 1);
  assert.equal(r.muscles.biceps.topExercises[0].role, 'secondary');
  assert.equal(r.muscles.neck.lastTrainedAt, null);
});

test('recentSessions is limited to 10, newest first', () => {
  const sessions = Array.from({ length: 12 }, (_, i) => sess(`s${String(i).padStart(2, '0')}`, `2026-03-${String(2 + (i % 7)).padStart(2, '0')}T0${i % 9}:00:00Z`, [['bench', [set()]]]));
  const r = run(sessions);
  const list = r.muscles.pec_mid.recentSessions;
  assert.equal(list.length, 10);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].completedAt >= list[i].completedAt);
});

test('primary vs secondary contributions and coverage', () => {
  const r = run([threeBench]);
  assert.deepEqual(r.muscles.triceps_lateral.contributions.secondary, { sets: 3, effectiveSets: 1.5 });
  assert.deepEqual(r.muscles.triceps_lateral.contributions.primary, { sets: 0, effectiveSets: 0 });
  assert.ok(r.coverage.includes('neck'));
  assert.ok(!r.coverage.includes('pec_mid'));
  assert.ok(!r.coverage.includes('serratus'));
});

test('coarse MuscleGroup breakdown: a set takes the strongest role per group', () => {
  const r = run([threeBench]);
  assert.deepEqual(r.byMuscleGroup.Chest, { effectiveSets: 3, directSets: 3, indirectSets: 0 });
  assert.deepEqual(r.byMuscleGroup.Triceps, { effectiveSets: 1.5, directSets: 0, indirectSets: 3 });
  assert.deepEqual(r.byMuscleGroup.Shoulders, { effectiveSets: 1.5, directSets: 0, indirectSets: 3 });
  assert.deepEqual(r.byMuscleGroup.Back, { effectiveSets: 0, directSets: 0, indirectSets: 0 });
  assert.equal(Object.keys(r.byMuscleGroup).length, 11);
});

test('derived (coarse) mappings are flagged', () => {
  const r = run([sess('s', '2026-03-03T10:00:00Z', [['coarse', [set()]], ['bench', [set()]]])]);
  assert.deepEqual(r.usesDerivedData, ['coarse']);
  assert.deepEqual(r.derivedExercises, [{ id: 'coarse', name: 'COARSE' }]);
  assert.deepEqual(r.muscles.pec_upper.usesDerivedData, ['coarse']);
  assert.deepEqual(r.muscles.pec_mid.usesDerivedData, ['coarse']);
});

test('unknown exercise id falls back to the session muscleGroup hint, flagged derived', () => {
  const s: VolumeSession = {
    id: 'x',
    completedAt: '2026-03-03T10:00:00Z',
    exercises: [{ exerciseId: 'ghost-9', exerciseName: 'Ghost press', muscleGroup: 'Biceps', sets: [set(), set()] }],
  };
  const r = run([s]);
  assert.deepEqual(r.usesDerivedData, ['ghost-9']);
  assert.equal(r.muscles.biceps.effectiveSets, 2);
  assert.equal(r.muscles.biceps.topExercises[0].name, 'Ghost press');
});

test('an unmappable fallback (Full Body) adds to totals but to no muscle, and is listed', () => {
  const s: VolumeSession = { id: 'x', completedAt: '2026-03-03T10:00:00Z', exercises: [{ exerciseId: 'ghost-2', exerciseName: 'Burpee', muscleGroup: 'Full Body', sets: [set()] }] };
  const r = run([s]);
  assert.equal(r.totals.completedSets, 1);
  assert.deepEqual(r.unmappedExerciseIds, ['ghost-2']);
  assert.equal(r.coverage.length, Object.keys(r.muscles).length);
});

test('empty input is zero-filled and well formed', () => {
  const r = run([]);
  assert.equal(r.totals.sessions, 0);
  assert.equal(r.totals.completedSets, 0);
  assert.equal(r.coverage.length, Object.keys(r.muscles).length);
  assert.deepEqual(r.usesDerivedData, []);
  assert.equal(r.muscles.pec_mid.weeklyTrend.length, 1);
  assert.equal(r.muscles.pec_mid.topExercises.length, 0);
});

test('deterministic and independent of session order', () => {
  const a = sess('a', '2026-03-02T08:00:00Z', [['bench', [set()]], ['row', [set()]]]);
  const b = sess('b', '2026-03-02T08:00:00Z', [['bench', [set(), set()]]]);
  const c = sess('c', '2026-03-05T08:00:00Z', [['coarse', [set()]]]);
  const one = JSON.stringify(run([a, b, c]));
  assert.equal(JSON.stringify(run([a, b, c])), one);
  assert.equal(JSON.stringify(run([c, b, a])), one);
});

test('does not mutate its input', () => {
  const s = [threeBench];
  const before = JSON.stringify(s);
  run(s);
  assert.equal(JSON.stringify(s), before);
});

test('editing a session changes the result (pure function of sessions)', () => {
  const before = run([threeBench]);
  const edited: VolumeSession = JSON.parse(JSON.stringify(threeBench));
  edited.exercises[0].sets[2].completed = false;
  edited.exercises[0].sets.push(set({ type: 'warmup' }));
  const after = run([edited]);
  assert.equal(before.muscles.pec_mid.effectiveSets, 3);
  assert.equal(after.muscles.pec_mid.effectiveSets, 2);
  const moved = run([{ ...threeBench, completedAt: '2026-04-20T10:00:00Z' }]);
  assert.equal(moved.muscles.pec_mid.effectiveSets, 0);
});

test('Date objects and invalid dates', () => {
  const r = run([{ ...threeBench, completedAt: new Date('2026-03-03T10:00:00Z') }, { ...threeBench, id: 'bad', completedAt: 'nonsense' }]);
  assert.equal(r.totals.sessions, 1);
  assert.throws(() => run([], { from: '2026-03-09', to: '2026-03-02' }), RangeError);
  assert.throws(() => run([], { from: '2026-02-30' }), RangeError);
});

test('works with the real resolver (derived fallback now, curated later)', () => {
  const bench = { id: 'bench-press', muscleGroup: 'Chest', secondaryMuscles: ['Triceps', 'Shoulders'] } as any;
  const real: ResolveMuscles = () => resolveExerciseMuscles(bench);
  const r = computeMuscleVolume({ sessions: [threeBench, { ...threeBench, id: 's2', exercises: [{ ...threeBench.exercises[0], exerciseId: 'bench-press' }] }], resolveMuscles: real, from: '2026-03-02', to: '2026-03-08' });
  assert.ok(r.muscles.pec_mid.effectiveSets >= 3);
  assert.ok(r.muscles.triceps_long.effectiveSets > 0 || r.muscles.triceps_lateral.effectiveSets > 0);
});

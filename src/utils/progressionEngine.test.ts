import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProgressionPlan,
  defaultRepRange,
  equipmentKind,
  parseRepRange,
  previousPerformance,
  recommendProgression,
  roundToIncrement,
  weeklyHardSets,
  type HistorySession,
  type ProgressionInput,
} from './progressionEngine.ts';

const sets = (weightKg: number, reps: number[], extra: Record<string, unknown> = {}) => reps.map((r) => ({ weightKg, reps: r, ...extra }));
const sess = (date: string, weightKg: number, reps: number[], extra: Record<string, unknown> = {}): HistorySession => ({ date, sets: sets(weightKg, reps, extra) });
const rec = (sessions: HistorySession[], over: Partial<ProgressionInput> = {}) =>
  recommendProgression({ exerciseId: 'x', exerciseName: 'X', equipment: 'Machine', sessions, ...over });

test('fewer than 2 sessions gives insufficient_data with no numbers', () => {
  for (const sessions of [[], [sess('2026-12-01', 60, [10, 10, 10])]]) {
    const r = rec(sessions);
    assert.equal(r.action, 'insufficient_data');
    assert.equal(r.nextWeightKg, null);
    assert.equal(r.targetReps, null);
    assert.equal(r.targetRepRange, null);
    assert.equal(r.targetSets, null);
    assert.deepEqual(r.evidence, []);
    assert.equal(r.confidence, 'low');
    assert.equal(r.stalled, false);
  }
});

test('sessions with only warm-up / incomplete sets do not count', () => {
  const r = rec([
    { date: '2026-12-01', sets: [{ weightKg: 20, reps: 10, setType: 'warmup' }, { weightKg: 60, reps: 10, completed: false }] },
    sess('2026-12-05', 60, [10]),
  ]);
  assert.equal(r.action, 'insufficient_data');
  assert.equal(r.sessionsAnalysed, 1);
});

test('product example: 60x8, 60x9, 60x10 then 62.5x8 is progression, build reps at 62.5 (no auto jump)', () => {
  const r = rec([
    sess('2026-11-17', 60, [8, 8, 8]),
    sess('2026-11-20', 60, [9, 9, 9]),
    sess('2026-11-24', 60, [10, 10, 10]),
    sess('2026-11-27', 62.5, [8, 8, 8]),
  ], { today: '2026-11-30' });
  assert.equal(r.progressionDetected, true);
  assert.equal(r.action, 'increase_reps');
  assert.equal(r.nextWeightKg, 62.5);
  assert.equal(r.targetReps, 9);
  assert.deepEqual(r.targetRepRange, { min: 8, max: 12 });
  assert.equal(r.stalled, false);
  assert.match(r.reasons[0], /60 kg to 62\.5 kg \(2026-11-27\)/);
  assert.match(r.reasons[0], /8 → 9 → 10/);
  assert.match(r.reasons.join(' '), /62\.5 kg/);
  assert.equal(r.evidence.at(-1)?.topSetWeight, 62.5);
});

test('progression is still recognised on later sessions at the new weight, but not once it is stale', () => {
  const base = [sess('2026-11-17', 60, [8, 8, 8]), sess('2026-11-20', 60, [9, 9, 9]), sess('2026-11-24', 60, [10, 10, 10]), sess('2026-11-27', 62.5, [8, 8, 8])];
  const next = rec([...base, sess('2026-12-01', 62.5, [9, 9, 9])], { today: '2026-12-02' });
  assert.equal(next.progressionDetected, true);
  assert.equal(next.action, 'increase_reps');
  assert.equal(next.targetReps, 10);
  assert.match(next.reasons[0], /60 kg to 62\.5 kg/);
  const flat = rec([sess('2026-10-01', 60, [10, 10, 10]), sess('2026-10-05', 62.5, [8, 8, 8]), sess('2026-10-09', 62.5, [9, 9, 9]), sess('2026-10-13', 62.5, [9, 9, 10]), sess('2026-10-17', 62.5, [10, 10, 10]), sess('2026-10-21', 62.5, [11, 10, 10])], { today: '2026-10-22' });
  assert.equal(flat.progressionDetected, false);
});

test('single-set-per-session version of the example also builds reps at 62.5', () => {
  const r = rec([sess('2026-11-17', 60, [8]), sess('2026-11-20', 60, [9]), sess('2026-11-24', 60, [10]), sess('2026-11-27', 62.5, [8])], { today: '2026-11-28' });
  assert.equal(r.action, 'increase_reps');
  assert.equal(r.nextWeightKg, 62.5);
  assert.equal(r.progressionDetected, true);
});

test('top of range on all sets at RPE<=9 increases weight and resets to the bottom', () => {
  const r = rec([sess('2026-12-01', 60, [11, 10, 10]), sess('2026-12-04', 60, [12, 12, 12], { rpe: 8 })], { today: '2026-12-05', equipment: 'Barbell', exerciseType: 'Isolation' });
  assert.equal(r.action, 'increase_weight');
  assert.equal(r.nextWeightKg, 62.5);
  assert.equal(r.targetReps, 8);
  assert.match(r.reasons.join(' '), /12\/12\/12 reps at 60 kg/);
});

test('top of range with unknown RPE still increases; with RIR>=1 increases; RIR 0 / RPE 10 holds', () => {
  const hist = (extra: Record<string, unknown>) => [sess('2026-12-01', 40, [12, 11, 12]), sess('2026-12-04', 40, [12, 12, 12], extra)];
  assert.equal(rec(hist({})).action, 'increase_weight');
  assert.equal(rec(hist({ rir: 2 })).action, 'increase_weight');
  assert.equal(rec(hist({ rpe: 9 })).action, 'increase_weight');
  const hard = rec(hist({ rpe: 10 }));
  assert.equal(hard.action, 'hold');
  assert.equal(hard.nextWeightKg, 40);
  assert.match(hard.reasons[0], /RPE 10/);
  assert.equal(rec(hist({ rir: 0 })).action, 'hold');
});

test('RPE is read from the hardest top set', () => {
  const r = rec([sess('2026-12-01', 40, [12, 12, 12]), { date: '2026-12-04', sets: [{ weightKg: 40, reps: 12, rpe: 8 }, { weightKg: 40, reps: 12, rpe: 8 }, { weightKg: 40, reps: 12, rpe: 10 }] }]);
  assert.equal(r.action, 'hold');
});

test('within range adds a rep at the same weight', () => {
  const r = rec([sess('2026-12-01', 50, [9, 9, 8]), sess('2026-12-04', 50, [10, 9, 9])], { today: '2026-12-05' });
  assert.equal(r.action, 'increase_reps');
  assert.equal(r.nextWeightKg, 50);
  assert.equal(r.targetReps, 10);
  assert.match(r.reasons[0], /10\/9\/9 reps at 50 kg/);
});

test('missing the bottom once repeats; twice in a row reduces about 7.5% and rounds to the increment', () => {
  const once = rec([sess('2026-12-01', 80, [8, 8, 8]), sess('2026-12-04', 80, [7, 6, 6])], { equipment: 'Machine' });
  assert.equal(once.action, 'repeat');
  assert.equal(once.nextWeightKg, 80);
  assert.equal(once.targetReps, 8);
  const twice = rec([sess('2026-12-01', 80, [8, 8, 8]), sess('2026-12-04', 80, [7, 6, 6]), sess('2026-12-08', 80, [6, 6, 5])], { equipment: 'Machine' });
  assert.equal(twice.action, 'reduce');
  assert.equal(twice.nextWeightKg, 75); // 80 * 0.925 = 74 -> nearest 2.5
  assert.ok(twice.nextWeightKg! < 80);
  assert.match(twice.reasons[0], /two sessions in a row/);
});

test('reduce always lowers the weight by at least one increment even for light loads', () => {
  const r = rec([sess('2026-12-01', 5, [8]), sess('2026-12-04', 5, [6]), sess('2026-12-08', 5, [5])], { equipment: 'Dumbbell' });
  assert.equal(r.action, 'reduce');
  assert.ok(r.nextWeightKg! < 5);
  assert.equal(r.nextWeightKg! % 2, 0);
});

test('long gap (>=14 days) restarts at about 95% / 90% and never progresses', () => {
  const hist = [sess('2026-10-01', 100, [12, 12, 12]), sess('2026-10-05', 100, [12, 12, 12])];
  const g16 = rec(hist, { today: '2026-10-21', equipment: 'Barbell' });
  assert.equal(g16.action, 'reduce');
  assert.equal(g16.nextWeightKg, 95);
  assert.equal(g16.confidence, 'low');
  assert.match(g16.reasons.join(' '), /16 days/);
  const g40 = rec(hist, { today: '2026-11-14', equipment: 'Barbell' });
  assert.equal(g40.nextWeightKg, 90);
  const g13 = rec(hist, { today: '2026-10-18', equipment: 'Barbell' });
  assert.equal(g13.action, 'increase_weight'); // not a long gap yet
});

test('3+ missed sessions blocks any increase', () => {
  const hist = [sess('2026-12-01', 40, [12, 12, 12]), sess('2026-12-04', 40, [12, 12, 12])];
  const r = rec(hist, { missedSessions: 3 });
  assert.equal(r.action, 'repeat');
  assert.equal(r.nextWeightKg, 40);
  assert.equal(rec(hist, { missedSessions: 2 }).action, 'increase_weight');
});

test('never increases weight automatically just because time passed', () => {
  const r = rec([sess('2026-11-01', 50, [9, 9, 9]), sess('2026-11-05', 50, [9, 9, 9])], { today: '2026-11-12' });
  assert.notEqual(r.action, 'increase_weight');
  assert.equal(r.nextWeightKg, 50);
});

test('stalled = no new best for 3 sessions; without high-effort evidence it holds and does not deload', () => {
  const r = rec([
    sess('2026-11-01', 50, [10, 10, 10]),
    sess('2026-11-05', 50, [10, 9, 9]),
    sess('2026-11-09', 50, [10, 10, 9]),
    sess('2026-11-13', 50, [9, 9, 9]),
  ], { today: '2026-11-15' });
  assert.equal(r.stalled, true);
  assert.equal(r.action, 'hold');
  assert.match(r.reasons[0], /last 3 sessions/);
  assert.match(r.reasons[0], /not enough logged high-effort evidence for a deload/);
});

test('stalled with RPE>=9 on the last 3 sessions suggests a deload, with numbers in the reason', () => {
  const hi = { rpe: 9.5 };
  const r = rec([
    sess('2026-11-01', 100, [6, 6, 6]),
    sess('2026-11-05', 100, [6, 5, 5], hi),
    sess('2026-11-09', 100, [6, 5, 5], hi),
    sess('2026-11-13', 100, [5, 5, 5], hi),
  ], { today: '2026-11-15', equipment: 'Barbell', exerciseType: 'Compound', plannedSets: 3 });
  assert.equal(r.action, 'deload');
  assert.equal(r.nextWeightKg, 90);
  assert.equal(r.targetSets, 2);
  assert.equal(r.stalled, true);
  assert.match(r.reasons[0], /last 3 sessions/);
  assert.match(r.reasons[0], /RPE 9\.5/);
});

test('deload needs effort data: unknown RPE never triggers one', () => {
  const r = rec([sess('2026-11-01', 100, [6, 6, 6]), sess('2026-11-05', 100, [5, 5, 5]), sess('2026-11-09', 100, [5, 5, 5]), sess('2026-11-13', 100, [5, 5, 5])], { today: '2026-11-15', equipment: 'Barbell', exerciseType: 'Compound' });
  assert.notEqual(r.action, 'deload');
  assert.equal(r.stalled, true);
});

test('6+ weeks of continuous loading plus a declining e1RM suggests a deload', () => {
  const dates = ['2026-10-01', '2026-10-08', '2026-10-15', '2026-10-22', '2026-10-29', '2026-11-05', '2026-11-12'];
  const hist = [
    sess(dates[0], 100, [6, 6, 6]), sess(dates[1], 102.5, [6, 6, 6]), sess(dates[2], 105, [6, 6, 6]), sess(dates[3], 105, [6, 6, 6]),
    sess(dates[4], 105, [6, 6, 5]), sess(dates[5], 105, [6, 5, 5]), sess(dates[6], 100, [6, 5, 5]),
  ];
  const r = rec(hist, { today: '2026-11-14', equipment: 'Barbell', exerciseType: 'Compound' });
  assert.equal(r.action, 'deload');
  assert.match(r.reasons[0], /6 weeks/);
  // Same span but still improving: no deload.
  const ok = rec([...hist.slice(0, 6), sess(dates[6], 110, [6, 6, 6])], { today: '2026-11-14', equipment: 'Barbell', exerciseType: 'Compound' });
  assert.notEqual(ok.action, 'deload');
});

test('bodyweight: reps only, no weight numbers', () => {
  const r = rec([sess('2026-12-01', 0, [8, 8, 7]), sess('2026-12-04', 0, [9, 9, 8])], { equipment: 'Bodyweight' });
  assert.equal(r.equipmentKind, 'bodyweight');
  assert.equal(r.incrementKg, null);
  assert.equal(r.nextWeightKg, null);
  assert.equal(r.action, 'increase_reps');
  assert.equal(r.targetReps, 9);
  const top = rec([sess('2026-12-01', 0, [12, 12, 12]), sess('2026-12-04', 0, [12, 12, 12])], { equipment: 'Bodyweight' });
  assert.equal(top.action, 'increase_reps');
  assert.equal(top.nextWeightKg, null);
  assert.equal(top.targetReps, 13);
  // Weighted dips are not "reps only".
  const weighted = rec([sess('2026-12-01', 10, [12, 12, 12]), sess('2026-12-04', 10, [12, 12, 12])], { equipment: 'Bodyweight & Parallel Bars' });
  assert.equal(weighted.action, 'increase_weight');
  assert.equal(weighted.nextWeightKg, 12.5);
});

test('equipment increments and practical rounding', () => {
  const top = (equipment: string, w: number) => rec([sess('2026-12-01', w, [12, 12, 12]), sess('2026-12-04', w, [12, 12, 12])], { equipment }).nextWeightKg;
  assert.equal(top('Barbell & Flat Bench', 60), 62.5);
  assert.equal(top('Dumbbell', 20), 22);
  assert.equal(top('Machine', 50), 52.5);
  assert.equal(top('Cable & Rope', 30), 32.5);
  assert.equal(top('Dumbbell', 17.3), 20); // off-grid logged weight still lands on a practical 2 kg step
  assert.equal(roundToIncrement(61.2, 2.5), 60);
  assert.equal(roundToIncrement(61.3, 2.5), 62.5);
  assert.equal(equipmentKind('Smith Machine & Flat Bench'), 'barbell');
  assert.equal(equipmentKind('Kettlebell'), 'dumbbell');
  assert.equal(equipmentKind('Resistance Band'), 'bodyweight');
});

test('rep range defaults: 8-12, compound barbell 5-8, planned range wins', () => {
  assert.deepEqual(defaultRepRange('hypertrophy', 'machine', 'Compound'), { min: 8, max: 12 });
  assert.deepEqual(defaultRepRange('hypertrophy', 'barbell', 'Compound'), { min: 5, max: 8 });
  assert.deepEqual(defaultRepRange('hypertrophy', 'barbell', 'Isolation'), { min: 8, max: 12 });
  assert.deepEqual(defaultRepRange('strength', 'barbell', 'Compound'), { min: 3, max: 6 });
  assert.deepEqual(defaultRepRange('endurance', 'cable'), { min: 12, max: 20 });
  assert.deepEqual(parseRepRange('8-12'), { min: 8, max: 12 });
  assert.deepEqual(parseRepRange('10'), { min: 10, max: 10 });
  assert.equal(parseRepRange('30s'), null);
  assert.deepEqual(parseRepRange('12, 10, 8'), { min: 8, max: 12 });
  assert.equal(parseRepRange('30, 45 sec'), null);
  const bb = rec([sess('2026-12-01', 100, [8, 8, 8]), sess('2026-12-04', 100, [8, 8, 8])], { equipment: 'Barbell', exerciseType: 'Compound', goal: 'hypertrophy' });
  assert.equal(bb.action, 'increase_weight');
  assert.equal(bb.nextWeightKg, 102.5);
  assert.deepEqual(bb.targetRepRange, { min: 5, max: 8 });
  assert.equal(bb.targetReps, 5);
  const custom = rec([sess('2026-12-01', 100, [8, 8, 8]), sess('2026-12-04', 100, [8, 8, 8])], { equipment: 'Barbell', exerciseType: 'Compound', repRange: { min: 6, max: 10 } });
  assert.equal(custom.action, 'increase_reps');
});

test('only completed sets at working types count; back-off and drop sets do not block progression', () => {
  const r = rec([
    sess('2026-12-01', 60, [12, 12, 12]),
    { date: '2026-12-04', sets: [
      { weightKg: 20, reps: 10, setType: 'warmup' },
      { weightKg: 60, reps: 12 }, { weightKg: 60, reps: 12 }, { weightKg: 60, reps: 12 },
      { weightKg: 45, reps: 8, setType: 'drop' }, { weightKg: 60, reps: 3, setType: 'restpause' }, { weightKg: 50, reps: 12 },
    ] },
  ], { equipment: 'Machine' });
  assert.equal(r.action, 'increase_weight');
  assert.equal(r.nextWeightKg, 62.5);
});

test('incomplete planned sets prevent a weight increase', () => {
  const r = rec([sess('2026-12-01', 60, [12, 12, 12]), sess('2026-12-04', 60, [12, 12])], { plannedSets: 3 });
  assert.equal(r.action, 'hold');
  assert.match(r.reasons[0], /2 of 3 planned sets/);
});

test('input order does not matter and results are deterministic', () => {
  const a = [sess('2026-12-04', 50, [10, 10, 9]), sess('2026-12-01', 50, [9, 9, 9]), sess('2026-12-08', 50, [10, 10, 10])];
  const r1 = rec(a, { today: '2026-12-09' });
  const r2 = rec([...a].reverse(), { today: '2026-12-09' });
  assert.deepEqual(r1, r2);
  assert.deepEqual(r1, rec(JSON.parse(JSON.stringify(a)), { today: '2026-12-09' }));
  assert.equal(r1.evidence[0].date, '2026-12-01');
});

test('two sessions on the same day are ordered by their timestamps, whatever the input order', () => {
  const a = { date: '2026-12-04T08:00:00Z', sets: sets(50, [9, 9, 9]), sessionId: 'early' };
  const b = { date: '2026-12-04T18:00:00Z', sets: sets(50, [10, 10, 10]), sessionId: 'late' };
  const prior = sess('2026-12-01', 50, [9, 9, 9]);
  assert.equal(rec([prior, a, b]).basisSessionId, 'late');
  assert.equal(rec([b, a, prior]).basisSessionId, 'late');
});

test('confidence grows with sessions and drops without effort data', () => {
  const mk = (n: number, extra = {}) => Array.from({ length: n }, (_, i) => sess(`2026-12-0${i + 1}`, 50, [9 + (i % 2), 9, 9], extra));
  assert.equal(rec(mk(2)).confidence, 'low');
  assert.equal(rec(mk(3)).confidence, 'medium');
  assert.equal(rec(mk(6, { rpe: 8 })).confidence, 'high');
  assert.equal(rec(mk(6)).confidence, 'medium');
});

test('goal affects range and fat-loss stall wording', () => {
  const stalledHist = [sess('2026-11-01', 50, [10, 10, 10]), sess('2026-11-05', 50, [10, 9, 9]), sess('2026-11-09', 50, [9, 9, 9]), sess('2026-11-13', 50, [9, 9, 9])];
  assert.match(rec(stalledHist, { goal: 'fat_loss', today: '2026-11-14' }).reasons[0], /deficit/);
  assert.equal(rec(stalledHist, { goal: 'fat_loss', today: '2026-11-14' }).goal, 'fat_loss');
});

// ---------- plan / weekly hard sets ----------
const ex = (id: string, muscleGroup: string, secondary: string[] = [], equipment = 'Machine', type = 'Compound'): any => ({ id, name: id.toUpperCase(), muscleGroup, secondaryMuscles: secondary, equipment, exerciseType: type });
const logged = (id: string, muscleGroup: string, setsIn: any[]): any => ({ exerciseId: id, exerciseName: id, muscleGroup, sets: setsIn.map((s, i) => ({ setNumber: i + 1, completed: true, ...s })) });
const session = (id: string, date: string, exercises: any[], over: any = {}): any => ({ id, userId: 'u', title: 't', durationSec: 3000, totalVolumeKg: 0, totalSets: 0, totalReps: 0, notes: '', newPRs: [], completedAt: `${date}T10:00:00Z`, exercises, ...over });

test('weeklyHardSets: primary 1, secondary 0.5, warm-ups out, easy sets out, unknown flagged', () => {
  const exercises = [ex('bench', 'Chest', ['Triceps', 'Shoulders']), ex('row', 'Back', ['Biceps'])];
  const sessions = [
    session('s1', '2026-12-26', [
      logged('bench', 'Chest', [{ weightKg: 20, reps: 10, type: 'warmup' }, { weightKg: 60, reps: 8, rpe: 8 }, { weightKg: 60, reps: 8, rpe: 9 }, { weightKg: 60, reps: 8, rpe: 5 }, { weightKg: 60, reps: 8 }]),
      logged('row', 'Back', [{ weightKg: 50, reps: 10, rir: 2 }]),
    ]),
    session('old', '2026-12-10', [logged('bench', 'Chest', [{ weightKg: 60, reps: 8, rpe: 9 }])]),
    session('circ', '2026-12-26', [logged('bench', 'Chest', [{ weightKg: 60, reps: 8 }])], { kind: 'circuit' }),
  ];
  const w = weeklyHardSets(sessions, exercises, { today: '2026-12-27' });
  const get = (m: string) => w.byMuscle.find((r) => r.muscle === m)!;
  assert.equal(get('Chest').hardSets, 3); // rpe 8, rpe 9, unknown; rpe 5 and warm-up excluded
  assert.equal(get('Chest').unknownIntensitySets, 1);
  assert.equal(get('Triceps').hardSets, 1.5);
  assert.equal(get('Shoulders').hardSets, 1.5);
  assert.equal(get('Back').hardSets, 1);
  assert.equal(get('Biceps').hardSets, 0.5);
  assert.equal(w.totalHardSets, 7.5);
  assert.equal(w.flagged, true);
  assert.match(w.method, /not a measurement of muscle activation/);
  assert.equal(w.from, '2026-12-21');
});

test('buildProgressionPlan covers plan exercises and recent history, lists stalled lifts, uses goal', () => {
  const exercises = [ex('bench', 'Chest', ['Triceps'], 'Barbell & Flat Bench'), ex('curl', 'Biceps', [], 'Dumbbell', 'Isolation'), ex('fly', 'Chest', [], 'Cable', 'Isolation')];
  const mkBench = (id: string, d: string, reps: number[], w = 60) => session(id, d, [logged('bench', 'Chest', reps.map((r) => ({ weightKg: w, reps: r })))]);
  const sessions = [
    mkBench('a', '2026-12-01', [6, 6, 6]), mkBench('b', '2026-12-05', [6, 6, 5]), mkBench('c', '2026-12-09', [6, 5, 5]), mkBench('d', '2026-12-13', [5, 5, 5]),
    session('e', '2026-12-20', [logged('curl', 'Biceps', [{ weightKg: 10, reps: 12 }, { weightKg: 10, reps: 12 }])]),
  ];
  const plan = { exercises: [{ exerciseId: 'fly', exerciseName: 'Fly', targetMuscles: ['Chest'], sets: 3, reps: '10-15', restSec: 60 }, { exerciseId: 'bench', exerciseName: 'Bench', targetMuscles: ['Chest'], sets: 3, reps: '5-8', restSec: 120 }] } as any;
  const out = buildProgressionPlan(sessions, exercises, { goal: 'Muscle building', daysPerWeek: 3 } as any, { today: '2026-12-21', plan });
  const byId = Object.fromEntries(out.recommendations.map((r) => [r.exerciseId, r]));
  assert.deepEqual(out.recommendations.map((r) => r.exerciseId), ['fly', 'bench', 'curl']);
  assert.equal(byId.fly.action, 'insufficient_data');
  assert.deepEqual(byId.bench.targetRepRange, { min: 5, max: 8 });
  assert.equal(byId.bench.stalled, true);
  assert.equal(byId.curl.action, 'insufficient_data');
  assert.deepEqual(out.stalledLifts.map((r) => r.exerciseId), ['bench']);
  assert.ok(out.weeklyHardSets.method.length > 20);
  assert.equal(byId.bench.basisSessionId, 'd');
  // Deterministic.
  assert.deepEqual(out, buildProgressionPlan(sessions, exercises, { goal: 'Muscle building', daysPerWeek: 3 } as any, { today: '2026-12-21', plan }));
});

test('previousPerformance returns the last working-set summary per exercise', () => {
  const sessions = [
    session('s1', '2026-12-01', [logged('bench', 'Chest', [{ weightKg: 60, reps: 8 }])]),
    session('s2', '2026-12-05', [logged('bench', 'Chest', [{ weightKg: 20, reps: 10, type: 'warmup' }, { weightKg: 62.5, reps: 8, rpe: 8, rir: 2, tempo: '3-1-1-0' }, { weightKg: 62.5, reps: 7 }])]),
  ];
  const p = previousPerformance(sessions, ['bench', 'none']);
  assert.equal(p.none, null);
  assert.equal(p.bench?.sessionId, 's2');
  assert.equal(p.bench?.workingSets, 2);
  assert.deepEqual(p.bench?.topSet, { weightKg: 62.5, reps: 8 });
  assert.equal(p.bench?.sets.length, 2); // warm-up left out
  assert.equal(p.bench?.sets[0].rir, 2);
  assert.equal(p.bench?.volumeKg, 938);
});

test('old sessions without rir/tempo/rpe are analysed fine', () => {
  const r = rec([{ date: '2026-12-01', sets: [{ weightKg: 40, reps: 10 }] }, { date: '2026-12-04', sets: [{ weightKg: 40, reps: 11 }] }]);
  assert.equal(r.action, 'increase_reps');
  assert.equal(r.evidence[0].rpe, null);
});

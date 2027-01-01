import assert from 'node:assert/strict';
import test from 'node:test';
import type { LoggedSet, WorkoutSession } from '../types/repwise.ts';
import type { ProgressionRecommendation } from './progressionEngine.ts';
import { DASHBOARD_WIDGETS, DEFAULT_LAYOUT, moveWidget, normalizeLayout, toggleWidget, visibleWidgets } from './dashboard.ts';
import { isRestPref, restFor } from './exercisePrefs.ts';
import { coachNote, recentRecords, upcomingPlans, weekDays } from './todayFacts.ts';
import { addRest, completeSet, newTimers, pauseRest, pauseTimers, restRemainingSec, resumeRest, resumeTimers, validateDraft } from './workoutDraft.ts';
import * as core from './workoutDraftCore.ts';
import { adjustReps, adjustWeight, currentSetIndex, weightStep } from './workoutLogic.ts';
import { buildWorkoutSummary, trainingStreak, weeksOnTarget } from './workoutSummary.ts';
import { isWorkingSet } from './progressionEngine.ts';

const set = (weightKg: number, reps: number, type: LoggedSet['type'] = 'normal', completed = true): LoggedSet => ({ setNumber: 1, weightKg, reps, type, completed });
const sess = (id: string, date: string, sets: LoggedSet[], over: Partial<WorkoutSession> = {}): WorkoutSession => {
  const done = sets.filter((s) => s.completed && s.type !== 'warmup');
  return {
    id, userId: 'u', planId: 'p1', title: 'Push', durationSec: 2400, completedAt: `${date}T18:00:00.000Z`, notes: '', newPRs: [],
    totalSets: done.length, totalReps: done.reduce((a, s) => a + s.reps, 0), totalVolumeKg: done.reduce((a, s) => a + s.reps * s.weightKg, 0),
    exercises: [{ exerciseId: 'bench', exerciseName: 'Bench Press', muscleGroup: 'Chest', sets }], ...over,
  };
};
const resolveMuscles = () => ({ primary: ['pec_upper'], secondary: ['triceps_long'], stabilisers: [], basis: 'curated' }) as any;
const summary = (session: WorkoutSession, history: WorkoutSession[]) => buildWorkoutSummary({ session, history, resolveMuscles, weeklyTarget: 3 });

test('summary: more reps at the same weight reads as progress', () => {
  const s = summary(sess('b', '2026-12-30', [set(60, 10), set(60, 10), set(60, 10)]), [sess('a', '2026-12-28', [set(60, 8), set(60, 8), set(60, 8)])]);
  assert.equal(s.exercises[0].trend, 'up');
  assert.match(s.exercises[0].note, /60 kg × 10, up from 60 kg × 8/);
  assert.deepEqual([s.previousSession!.volumeChangeKg, s.previousSession!.volumeChangePct, s.previousSession!.repsChange], [360, 25, 6]);
});
test('summary: first time, matched, and worse are told apart; warm-ups and unticked sets never count', () => {
  const first = summary(sess('a', '2026-12-28', [set(20, 10, 'warmup'), set(60, 8), set(60, 8, 'normal', false)]), []);
  assert.equal(first.exercises[0].trend, 'first');
  assert.equal(first.exercises[0].sets, 1);
  assert.equal(first.previousSession, null, 'nothing to compare with is null, not zero');
  const prev = sess('a', '2026-12-28', [set(60, 8)]);
  assert.equal(summary(sess('b', '2026-12-30', [set(60, 8)]), [prev]).exercises[0].trend, 'same');
  assert.equal(summary(sess('b', '2026-12-30', [set(50, 8)]), [prev]).exercises[0].trend, 'down');
  const more = summary(sess('b', '2026-12-30', [set(60, 8), set(60, 8)]), [prev]).exercises[0];
  assert.equal(more.trend, 'up'); assert.match(more.note, /again, with 8 more reps in total/);
});
test('summary: later sessions are not used as "last time", and bodyweight is not ranked against weighted', () => {
  const s = summary(sess('b', '2026-12-28', [set(60, 8)]), [sess('c', '2026-12-30', [set(80, 8)])]);
  assert.equal(s.exercises[0].previous, null);
  const bw = summary(sess('b', '2026-12-30', [set(10, 5)]), [sess('a', '2026-12-28', [set(0, 20)])]).exercises[0];
  assert.equal(bw.trend, 'same'); assert.match(bw.note, /Last time 20 reps/);
});
test('summary: muscles come from the exercise mapping with documented weights', () => {
  const m = summary(sess('b', '2026-12-30', [set(60, 8), set(60, 8)]), []).muscles;
  assert.equal(m[0].name, 'Chest'); assert.equal(m[0].sets, 2);
  assert.equal(m.find((x) => x.name === 'Triceps')?.sets, 1);
});
test('streaks and weeks on target', () => {
  assert.equal(trainingStreak(['2026-12-30', '2026-12-28', '2026-12-26', '2026-12-20'], '2026-12-31'), 3);
  assert.equal(trainingStreak(['2026-12-20'], '2026-12-31'), 0);
  const w = ['2026-12-14', '2026-12-16', '2026-12-21', '2026-12-23', '2026-12-28'];
  assert.equal(weeksOnTarget(w, '2026-12-31', 2), 2, 'an unfinished current week does not break the run');
  assert.equal(weeksOnTarget([...w, '2026-12-30'], '2026-12-31', 2), 3);
  assert.equal(weeksOnTarget([], '2026-12-31', 3), 0);
});

test('web rest timer: pausing only the rest keeps the workout clock going', () => {
  let t = completeSet(newTimers(0), 10_000, 90).timers;
  assert.equal(t.restTotalSec, 90);
  t = pauseRest(t, 40_000);
  assert.equal(restRemainingSec(t, 500_000), 60, 'frozen');
  t = resumeRest(t, 100_000);
  assert.equal(restRemainingSec(t, 100_000), 60); assert.equal(restRemainingSec(t, 130_000), 30);
});
test('web rest timer: a rest pause and a workout pause together never lose or add time', () => {
  let t = pauseRest(completeSet(newTimers(0), 0, 60).timers, 20_000); // 40 left
  t = pauseTimers(t, 30_000); assert.equal(restRemainingSec(t, 90_000), 40);
  t = resumeTimers(t, 90_000); assert.equal(restRemainingSec(t, 95_000), 40, 'rest is still paused');
  t = resumeRest(t, 100_000); assert.equal(restRemainingSec(t, 100_000), 40);
});
test('rest can be shortened to nothing and extended; the ring total follows', () => {
  let t = completeSet(newTimers(0), 0, 30).timers;
  assert.equal(restRemainingSec(addRest(t, 0, 15), 0), 45); assert.equal(addRest(t, 0, 15).restTotalSec, 45);
  t = addRest(t, 20_000, -15); assert.equal(restRemainingSec(t, 20_000), 0); assert.equal(t.restEndsAtMs, null);
  const r = core.addRest(core.pauseRest(core.startRest(60, 0), 30_000), 15, 99_000);
  assert.equal(core.restLeftSec(r, 500_000), 45); assert.equal(core.addRest(core.startRest(10, 0), -15, 0), core.NO_REST);
});
test('a draft saved by the previous version still opens', () => {
  const old = { version: 1, userId: 'u', savedAt: 1, plan: { id: 'p', exercises: [] }, exIndex: 0, notes: '', exercises: [{ key: 'k', exerciseId: 'bench', restSec: 90, sets: [{ reps: 8, weightKg: 60, completed: true }] }], timers: { startedAtMs: 1, pausedAtMs: null, pausedTotalMs: 0, restEndsAtMs: 9_000, lastSetDoneAtMs: 1, restEndedAtMs: null } };
  const d = validateDraft(old, 'u')!;
  assert.ok(d); assert.equal(restRemainingSec(d.timers, 4_000), 5);
});
test('native payload carries the exercise note, trimmed, and leaves empty ones out', () => {
  const item = (note?: string) => ({ key: 'k', restSec: 90, exerciseId: 'bench', exerciseName: 'Bench', muscleGroup: 'Chest' as const, sets: [set(60, 8, 'backoff')], ...(note !== undefined ? { note } : {}) });
  const b = core.buildWorkoutBody({ planId: 'p', title: 't', items: [item('  seat 4 '), item('  ')], notes: '', durationSec: 100, clientId: 'abcdefgh', completedAt: '' }).body as any;
  assert.equal(b.exercises[0].note, 'seat 4'); assert.equal('note' in b.exercises[1], false); assert.equal(b.exercises[0].sets[0].type, 'backoff');
});
test('quick adjustments clamp and step sensibly; the current set is the first open one', () => {
  assert.equal(adjustWeight(1, -2.5), 0); assert.equal(adjustReps(0, -1), 0); assert.equal(adjustWeight(60, 2.5), 62.5);
  assert.equal(weightStep('Dumbbells'), 2); assert.equal(weightStep('Barbell'), 2.5);
  assert.equal(currentSetIndex([set(1, 1), set(1, 1, 'normal', false)]), 1); assert.equal(currentSetIndex([set(1, 1)]), -1);
});
test('a lighter back-off set does not lower the progression baseline', () => assert.equal(isWorkingSet({ weightKg: 50, reps: 10, setType: 'backoff', completed: true }), false));
test('remembered rest wins over the plan, bad values are ignored', () => {
  assert.equal(restFor({ bench: 180 }, 'bench', 90), 180); assert.equal(restFor({}, 'bench', 60), 60); assert.equal(restFor(undefined, 'bench'), 90);
  assert.equal(restFor({ bench: 5 }, 'bench', 60), 60); assert.equal(isRestPref(901), false); assert.equal(isRestPref(90.5), false);
});

test('dashboard layout: unknown and duplicate ids are dropped, new widgets appear in their default place', () => {
  const l = normalizeLayout({ order: ['water', 'nope', 'water', 'week'], hidden: ['level', 42] });
  assert.equal(new Set(l.order).size, DASHBOARD_WIDGETS.length); assert.ok(l.order.indexOf('water') < l.order.indexOf('week'));
  assert.deepEqual(l.hidden, ['level']); assert.ok(!visibleWidgets(l).includes('level'));
  assert.deepEqual(normalizeLayout(null), DEFAULT_LAYOUT); assert.deepEqual(normalizeLayout({ order: 'x' }), DEFAULT_LAYOUT);
});
test('dashboard layout: move and toggle', () => {
  const l = moveWidget(DEFAULT_LAYOUT, 'coach', -1); assert.equal(l.order[0], 'coach');
  assert.equal(moveWidget(l, 'coach', -1), l, 'already first'); assert.deepEqual(toggleWidget(toggleWidget(l, 'water'), 'water').hidden, DEFAULT_LAYOUT.hidden);
});

const plan = { id: 'p', title: 'Push', scheduledDays: ['Wed', 'Fri'], exerciseCount: 4, durationMin: 45, muscles: ['Chest'] };
test('week strip: Monday start, local days, planned only from when the plan existed', () => {
  const d = weekDays({ today: '2026-12-31', tz: 'Africa/Lagos', sessions: [{ completedAt: '2026-12-29T23:30:00Z', durationSec: 1800 }], cardio: [{ date: '2026-12-31', durationSec: 1200 }], mobility: [], plans: [{ ...plan, createdDate: '2026-12-31' }] });
  assert.equal(d[0].date, '2026-12-28'); assert.equal(d[2].trainingMin, 30, '23:30 UTC on Tuesday is Wednesday in Lagos');
  assert.equal(d[3].cardioMin, 20); assert.equal(d[3].isToday, true); assert.equal(d[2].planned, null); assert.equal(d[4].planned, 'Push');
});
test('upcoming plans look a week ahead and skip empty plans', () => {
  assert.deepEqual(upcomingPlans([plan, { ...plan, id: 'e', exerciseCount: 0 }], '2026-12-31').map((x) => x.weekday), ['Fri', 'Wed']);
});
test('records: a first log is a baseline, not a record', () => {
  const pr = (e: number) => [{ exerciseId: 'bench', exerciseName: 'Bench', weightKg: 60, reps: 8, estimated1RM: e, achievedAt: '' }];
  const rows = [{ completedAt: '2026-12-10T10:00:00Z', newPRs: pr(70) }, { completedAt: '2026-12-20T10:00:00Z', newPRs: pr(76) }];
  assert.deepEqual(recentRecords(rows.slice(0, 1), '2026-12-31', 'UTC'), []);
  const r = recentRecords(rows, '2026-12-31', 'UTC'); assert.equal(r.length, 1); assert.equal(r[0].previousE1RM, 70);
  assert.deepEqual(recentRecords(rows, '2027-03-01', 'UTC'), [], 'older than 30 days');
});
test('coach note only repeats the engine, keeps stalls Pro-only, and stays silent without evidence', () => {
  const rec = (o: Partial<ProgressionRecommendation>) => ({ exerciseId: 'bench', exerciseName: 'Bench Press', action: 'increase_weight', nextWeightKg: 62.5, targetReps: 8, confidence: 'high', reasons: ['You hit 12 reps on every set.'], stalled: false, ...o }) as ProgressionRecommendation;
  const o = { todayExerciseIds: [] as string[], isPro: false };
  assert.equal(coachNote([], o), null); assert.equal(coachNote([rec({ action: 'insufficient_data' })], o), null); assert.equal(coachNote([rec({ confidence: 'low' })], o), null, 'no push up on weak evidence');
  assert.equal(coachNote([rec({ action: 'hold', nextWeightKg: 60, confidence: 'low' })], o)!.title, 'Stay at 60 kg on Bench Press');
  const n = coachNote([rec({}), rec({ exerciseId: 'row', exerciseName: 'Row', nextWeightKg: 50 })], { ...o, todayExerciseIds: ['row'] })!;
  assert.equal(n.exerciseId, 'row'); assert.equal(n.body, 'You hit 12 reps on every set.');
  const st = [rec({ stalled: true, action: 'hold' })]; assert.equal(coachNote(st, o)!.kind, 'hold', 'the stall itself is not revealed on Free'); assert.equal(coachNote(st, { ...o, isPro: true })!.kind, 'stalled');
});

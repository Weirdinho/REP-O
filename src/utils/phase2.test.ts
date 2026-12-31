import assert from 'node:assert/strict';
import test from 'node:test';
import type { Exercise, LoggedSet, WorkoutSession } from '../types/repwise.ts';
import { bandOf, buildMuscleInsights, exercisesForGroup } from './muscleInsights.ts';
import { buildLiftTrends, nextMilestone, weeklySlope, withoutPlateau } from './strengthTrends.ts';
import { recommendProgression, historyFor } from './progressionEngine.ts';
import { buildScheduleFit } from './scheduleFit.ts';
import { coachSuggestions, MAX_SUGGESTIONS } from './coachSuggestions.ts';
import { addDays, weekdayAbbr } from './tz.ts';

const TODAY = '2026-12-31';
const set = (weightKg: number, reps: number, over: Partial<LoggedSet> = {}): LoggedSet => ({ setNumber: 1, weightKg, reps, completed: true, type: 'normal', ...over });
const sess = (daysAgo: number, sets: LoggedSet[], id = 'bench', muscleGroup = 'Chest'): WorkoutSession => ({
  id: `s${daysAgo}-${id}`, userId: 'u', title: 'Push', durationSec: 2400, completedAt: `${addDays(TODAY, -daysAgo)}T12:00:00.000Z`, notes: '', newPRs: [], totalSets: sets.length, totalReps: 0, totalVolumeKg: 0,
  exercises: [{ exerciseId: id, exerciseName: id === 'bench' ? 'Bench Press' : id, muscleGroup: muscleGroup as any, sets }],
});
const MAP: Record<string, any> = { bench: { primary: ['pec_mid'], secondary: ['triceps_long'] }, squat: { primary: ['rectus_femoris'], secondary: [] } };
const resolveMuscles = (id: string) => ({ primary: [], secondary: [], stabilisers: [], basis: 'curated', ...MAP[id] }) as any;
const nSets = (n: number) => Array.from({ length: n }, () => set(60, 8));
const insights = (sessions: WorkoutSession[], focus: string[] = []) => buildMuscleInsights({ sessions, resolveMuscles, today: TODAY, focus });
const of = (r: ReturnType<typeof insights>, m: string) => r.muscles.find((x) => x.muscle === m)!;

test('volume bands match the documented edges', () => {
  assert.deepEqual([0, 0.5, 4.9, 5, 9.9, 10, 20, 20.1].map(bandOf), ['none', 'low', 'low', 'moderate', 'moderate', 'solid', 'solid', 'high']);
});
test('muscles: nothing is judged before three weeks or on too few training days', () => {
  assert.equal(insights([]).status, 'insufficient_data');
  const early = insights([1, 3, 5, 7, 9].map((d) => sess(d, nSets(3)))); assert.equal(early.status, 'insufficient_data'); assert.match(early.reason!, /9 days ago/);
  assert.equal(insights([sess(60, nSets(3)), sess(3, nSets(3))]).status, 'insufficient_data');
});
test('muscles: weekly average, half credit for assisting muscles, and barely trained groups', () => {
  const r = insights([1, 4, 8, 11, 15, 18, 22, 25].map((d) => sess(d, nSets(6))));
  assert.equal(r.weeks, 3, 'only full weeks since the first workout are averaged');
  const full = insights([1, 4, 8, 11, 15, 18, 22, 25, 30].map((d) => sess(d, nSets(6))));
  assert.equal(of(full, 'Chest').weeklyAvg, 12); assert.equal(of(full, 'Chest').band, 'solid'); assert.equal(of(full, 'Chest').flag, null);
  assert.equal(of(full, 'Triceps').weeklyAvg, 6); assert.equal(of(full, 'Chest').daysPerWeek, 2); assert.equal(of(full, 'Chest').daysSince, 1);
  assert.equal(of(full, 'Hamstrings').flag, 'under'); assert.equal(of(full, 'Calves').flag, null, 'small groups are only pointed out when chosen as focus');
  const calves = insights([1, 4, 8, 11, 15, 18, 22, 25, 30].map((d) => sess(d, nSets(6))), ['Calves']);
  assert.equal(of(calves, 'Calves').flag, 'under'); assert.equal(calves.attention[0], 'Calves', 'focus muscles come first');
});
test('muscles: too much, and a sudden jump against the person\'s own weeks', () => {
  assert.equal(of(insights([1, 4, 8, 11, 15, 18, 22, 25, 30].map((d) => sess(d, nSets(12)))), 'Chest').flag, 'over');
  const jump = insights([sess(1, nSets(9)), sess(3, nSets(9)), sess(9, nSets(5)), sess(16, nSets(5)), sess(23, nSets(5)), sess(30, nSets(5))]);
  assert.equal(of(jump, 'Chest').flag, 'spike'); assert.match(of(jump, 'Chest').note, /18 sets in the last 7 days, up from about 5/);
});
test('muscles: warm-ups and unticked sets never count', () => {
  const days = [1, 4, 8, 11, 15, 18, 22, 25, 30];
  const r = insights(days.map((d) => sess(d, [set(20, 10, { type: 'warmup' }), set(60, 8, { completed: false }), set(60, 8)])));
  assert.equal(of(r, 'Chest').weeklyAvg, 2);
});
test('exercise ideas respect equipment, plan and favourites', () => {
  const ex = (id: string, o: Partial<Exercise> = {}) => ({ id, name: id, muscleGroup: 'Hamstrings', equipment: 'Barbell', exerciseType: 'Compound', isPro: false, ...o }) as Exercise;
  const all = [ex('a-curl', { exerciseType: 'Isolation' }), ex('b-rdl'), ex('c-pro', { isPro: true }), ex('d-fav', { exerciseType: 'Isolation' }), ex('e-machine', { equipment: 'Machine' }), ex('f-chest', { muscleGroup: 'Chest' })];
  const r = exercisesForGroup('Hamstrings', all, { canDo: (e) => e.equipment !== 'Machine', favorites: ['d-fav'], isPro: false });
  assert.deepEqual(r.map((x) => x.exerciseId), ['d-fav', 'b-rdl', 'a-curl']);
});

const trend = (sessions: WorkoutSession[], over = {}) => {
  const rec = recommendProgression({ exerciseId: 'bench', exerciseName: 'Bench Press', equipment: 'Barbell', exerciseType: 'Compound', sessions: historyFor(sessions, 'bench'), today: TODAY, goal: 'hypertrophy', repRange: { min: 8, max: 12 }, ...over });
  return buildLiftTrends({ sessions, recommendations: [rec], today: TODAY, context: () => ({ muscle: 'Chest', weeklySets: 6, swap: { exerciseId: 'db', name: 'Dumbbell Press' } }) })[0];
};
test('strength: rising lift, with change measured from the logs', () => {
  const t = trend([29, 22, 15, 8, 1].map((d, i) => sess(d, [set(60 + i * 2.5, 8)])));
  assert.equal(t.status, 'progressing'); assert.equal(t.unit, 'kg'); assert.equal(t.sessions, 5); assert.ok(t.change > 0 && t.changePct! > 2); assert.deepEqual(t.options, []);
  assert.equal(t.milestone!.target, 90); assert.ok(t.milestone!.weeks! > 0);
});
test('strength: plateau gives concrete options computed from the lift', () => {
  const t = trend([36, 29, 22, 15, 8, 1].map((d) => sess(d, [set(60, 9), set(60, 9)])));
  assert.equal(t.status, 'plateau'); assert.match(t.options[0].title, /Drop to 55 kg/);
  assert.deepEqual(t.options.map((o) => o.kind), ['reset', 'reps', 'volume', 'swap']); assert.equal(t.options[3].exerciseId, 'db');
  assert.equal(t.milestone!.weeks, null, 'no forecast without a rising trend');
});
test('strength: Free never reveals a plateau', () => {
  const t = withoutPlateau(trend([36, 29, 22, 15, 8, 1].map((d) => sess(d, [set(60, 9), set(60, 9)]))));
  assert.equal(t.status, 'steady'); assert.deepEqual(t.options, []); assert.doesNotMatch(t.note, /best/i);
});
test('strength: too few sessions, bodyweight reps, and old sessions', () => {
  assert.equal(trend([8, 1].map((d) => sess(d, [set(60, 8)]))).status, 'new');
  const bw = trend([22, 15, 8, 1].map((d, i) => sess(d, [set(0, 8 + i)]))); assert.equal(bw.unit, 'reps'); assert.equal(bw.milestone, null); assert.equal(bw.current, 11);
  assert.equal(trend([200, 190, 180].map((d) => sess(d, [set(60, 8)]))), undefined, 'outside the last 12 weeks');
});
test('milestone forecast needs a clear straight trend and never looks past half a year', () => {
  const pts = (v: number[]) => v.map((value, i) => ({ date: addDays(TODAY, (i - v.length + 1) * 7), value }));
  assert.equal(weeklySlope(pts([60, 61, 62])), null); assert.equal(weeklySlope(pts([60, 70, 58, 71, 60, 66])), null);
  assert.ok(Math.abs(weeklySlope(pts([60, 61, 62, 63, 64]))! - 1) < 1e-9);
  assert.deepEqual(nextMilestone(64, pts([60, 61, 62, 63, 64])), { target: 70, remaining: 6, weeks: 6 });
  assert.equal(nextMilestone(64, pts([63.6, 63.7, 63.8, 63.9, 64]))!.weeks, null);
});

const dates = (weekdays: string[], weeks: number) => Array.from({ length: weeks * 7 }, (_, i) => addDays(TODAY, -i - 1)).filter((d) => weekdays.includes(weekdayAbbr(d)));
test('schedule: suggests the days really trained when the plan is mostly missed', () => {
  const f = buildScheduleFit({ trainingDays: dates(['Tue', 'Sat'], 6), plannedDays: ['Mon', 'Thu'], today: TODAY })!;
  assert.deepEqual(f.suggestion!.days, ['Tue', 'Sat']); assert.equal(f.keptPlanned, 0); assert.match(f.suggestion!.reason, /Tue and Sat are the days/);
});
test('schedule: silent when the plan works, when it is new, or when there is no pattern', () => {
  assert.equal(buildScheduleFit({ trainingDays: dates(['Mon', 'Thu'], 6), plannedDays: ['Mon', 'Thu'], today: TODAY })!.suggestion, null);
  assert.equal(buildScheduleFit({ trainingDays: dates(['Tue', 'Sat'], 6), plannedDays: ['Mon'], planCreated: addDays(TODAY, -10), today: TODAY }), null);
  assert.equal(buildScheduleFit({ trainingDays: [], plannedDays: ['Mon'], today: TODAY }), null); assert.equal(buildScheduleFit({ trainingDays: dates(['Tue'], 6), plannedDays: [], today: TODAY }), null);
  assert.equal(buildScheduleFit({ trainingDays: [3, 11, 19, 27, 35, 43].map((d) => addDays(TODAY, -d)), plannedDays: ['Mon', 'Wed', 'Fri'], today: TODAY })!.suggestion, null);
});

test('coach suggestions come from the logs, follow the screen, and never leak Pro findings', () => {
  const lifts = [trend([36, 29, 22, 15, 8, 1].map((d) => sess(d, [set(60, 9), set(60, 9)])))];
  const muscles = insights([1, 4, 8, 11, 15, 18, 22, 25, 30].map((d) => sess(d, nSets(6)))).muscles;
  const base = { isPro: true, lifts, muscles, schedule: null, lastWorkout: { title: 'Push', weekday: 'Wed', daysAgo: 1 }, hasNutritionGoal: true };
  const home = coachSuggestions({ ...base, screen: 'home' }); assert.equal(home.length, MAX_SUGGESTIONS); assert.match(home[0].text, /Push workout on Wed/);
  assert.match(coachSuggestions({ ...base, screen: 'progress' })[0].text, /Bench Press has stalled/);
  assert.equal(coachSuggestions({ ...base, screen: 'nutrition' })[0].topic, 'nutrition');
  assert.ok(!coachSuggestions({ ...base, isPro: false, lifts: lifts.map(withoutPlateau) }).some((s) => /stalled/.test(s.text)));
  const fresh = coachSuggestions({ isPro: false, lifts: [], muscles: [], schedule: null, lastWorkout: null, hasNutritionGoal: false }); assert.match(fresh[0].text, /first two weeks/); assert.ok(!fresh.some((s) => /my recent|stalled/i.test(s.text)));
});

test('coach workout becomes a plan using library exercises only', async () => {
  const { planFromReply } = await import('./coachPlan.ts');
  const { blockToFence, validateWorkout } = await import('./coachBlocks.ts');
  const lib = [{ id: 'bench', name: 'Barbell Bench Press', recommendedReps: '8-12' }, { id: 'pull', name: 'Pull-Ups', recommendedReps: '6-10' }] as Exercise[];
  const block = validateWorkout({ title: 'Upper', exercises: [{ name: 'barbell bench press', sets: 4, reps: '6-8', weightKg: 60 }, { name: 'Pull-up' }, { name: 'Moon Press', sets: 3 }, { name: 'Pull-Ups' }] })!;
  const p = planFromReply(`Try this.\n\n${blockToFence('workout', block)}\n\nGood luck.`, lib)!;
  assert.equal(p.title, 'Upper'); assert.deepEqual(p.exercises.map((e) => [e.exerciseId, e.sets]), [['bench', 4], ['pull', 3]]); assert.equal(p.exercises[1].reps, '6-10'); assert.deepEqual(p.skipped, ['Moon Press']);
  assert.equal(planFromReply('No workout here.', lib), null); assert.equal(planFromReply('```repwise-workout\n{broken\n```', lib), null);
});

test('coach button tucks only when pushed clearly past the edge', async () => {
  const { tabPoint, tuckSide, TAB_WIDTH } = await import('./fabPosition.ts');
  const b = { minX: 10, maxX: 328, minY: 70, maxY: 700 };
  assert.equal(tuckSide({ x: 328 + 21, y: 300 }, b), null); assert.equal(tuckSide({ x: 328 + 22, y: 300 }, b), 'right'); assert.equal(tuckSide({ x: -12, y: 300 }, b), 'left');
  assert.deepEqual(tabPoint({ x: 328, y: 300 }, b, 52, 10), { x: 390 - TAB_WIDTH, y: 300 }); assert.deepEqual(tabPoint({ x: 10, y: 900 }, b, 52, 10), { x: 0, y: 700 });
});

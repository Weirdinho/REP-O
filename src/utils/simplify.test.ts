import assert from 'node:assert/strict';
import test from 'node:test';
import type { Celebration } from '../types/engagement.ts';
import type { LoggedSet, WorkoutSession } from '../types/repwise.ts';
import { groupCelebrations, LISTED, seenBatches } from './celebrations.ts';
import { DEFAULT_LAYOUT, normalizeLayout, visibleWidgets } from './dashboard.ts';
import { exerciseLog } from './exerciseLog.ts';
import { basicInsights, mixLine, periodTotals } from './insights.ts';
import { setUnits } from './units.ts';

const NOW = new Date('2027-01-01T12:00:00Z');
const set = (weightKg: number, reps: number, over: Partial<LoggedSet> = {}): LoggedSet => ({ setNumber: 1, weightKg, reps, completed: true, ...over });
const session = (daysAgo: number, over: Partial<WorkoutSession> = {}): WorkoutSession => ({ id: `s${daysAgo}`, userId: 'u', title: 'Pull', durationSec: 1800, totalVolumeKg: 1000, totalSets: 10, totalReps: 80, exercises: [], notes: '', newPRs: [], completedAt: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(), ...over });
const lift = (sets: LoggedSet[]) => [{ exerciseId: 'conventional-deadlift', exerciseName: 'Conventional Barbell Deadlift', muscleGroup: 'Back' as const, sets }];

test('exercise history: newest first, only sets that were done, in the person’s unit', () => {
  const log = exerciseLog([session(9, { exercises: lift([set(100, 5), set(100, 4, { completed: false })]) }), session(2, { title: 'Heavy day', exercises: lift([set(60, 5, { type: 'warmup' }), set(110, 1), set(0, 12)]) }), session(1, { exercises: lift([set(120, 5, { completed: false })]) }), session(3)], 'conventional-deadlift');
  assert.deepEqual(log.map((x) => [x.workout, x.sets]), [['Heavy day', ['60 kg × 5 (warm-up)', '110 kg × 1', '12 reps']], ['Pull', ['100 kg × 5']]]);
  setUnits({ weight: 'lb' });
  assert.deepEqual(exerciseLog([session(1, { exercises: lift([set(61.23, 5)]) })], 'conventional-deadlift')[0].sets, ['135 lb × 5']);
  setUnits({ weight: 'kg' });
});

test('summary: long periods are counted from real workouts and never compared with workouts that were not loaded', () => {
  const s = [session(1), session(80, { totalVolumeKg: 500 }), session(100), session(200), session(400)], sum = basicInsights(s, [], { daysPerWeek: 3, goal: 'Strength', weightKg: 80 }, NOW).summary;
  const q = periodTotals(sum, s, 'quarter', NOW);
  assert.deepEqual([q.cur.workouts, q.cur.volumeKg, q.prev?.workouts], [2, 1500, 1]);
  const y = periodTotals(sum, s, 'year', NOW);
  assert.deepEqual([y.cur.workouts, y.prev?.workouts], [4, 1]);
  assert.equal(periodTotals(sum, s, 'year', NOW, 5).prev, null, 'a full page that does not reach back far enough');
  assert.deepEqual(periodTotals(sum, s, 'week', NOW), { cur: sum.week, prev: sum.previousWeek });
  assert.equal(periodTotals(sum, [], 'quarter', NOW).cur.workouts, 0);
});

test('training mix is one sentence, without types that were not done', () => {
  assert.equal(mixLine({ strength: 9, circuit: 1, superset: 2, cardio: 4 }), '9 strength, 1 circuit, 4 cardio (2 with supersets).');
  assert.equal(mixLine({ strength: 0, circuit: 0, superset: 0, cardio: 2 }), '2 cardio.');
  assert.equal(mixLine({ strength: 0, circuit: 0, superset: 0, cardio: 0 }), null);
});

test('home: a shorter default, and a layout someone saved is left exactly as it was', () => {
  const shown = visibleWidgets(DEFAULT_LAYOUT);
  assert.deepEqual(shown, ['week', 'coach', 'recovery', 'nutrition', 'water', 'schedule', 'targets', 'level']);
  assert.equal(DEFAULT_LAYOUT.order.length, 11, 'the others can still be turned on');
  assert.deepEqual(normalizeLayout(undefined), DEFAULT_LAYOUT);
  const saved = { order: [...DEFAULT_LAYOUT.order], hidden: ['water'] };
  assert.ok(visibleWidgets(normalizeLayout(saved)).includes('records') && visibleWidgets(normalizeLayout(saved)).includes('drills'));
  assert.deepEqual(normalizeLayout({ order: [...DEFAULT_LAYOUT.order], hidden: [] }).hidden, []);
});

test('celebrations: the biggest first, everything listed or counted, and all marked as seen', () => {
  const c = (id: string, over: Partial<Celebration>): Celebration => ({ id, type: 'badge', title: id, message: '', xp: 10, at: '', ...over });
  const q = [c('a', { rarity: 'common' }), c('lvl', { type: 'level', xp: 0 }), c('b', { rarity: 'rare', xp: 40 }), ...Array.from({ length: 6 }, (_, i) => c(`n${i}`, { rarity: 'common' }))];
  const g = groupCelebrations(q)!;
  assert.equal(g.main.id, 'b'); assert.equal(g.others[0].id, 'lvl'); assert.equal(g.others.length, LISTED); assert.equal(g.hidden, q.length - 1 - LISTED); assert.equal(g.totalXp, 110);
  assert.equal(groupCelebrations([]), null);
  assert.deepEqual(seenBatches(Array.from({ length: 45 }, (_, i) => String(i))).map((b) => b.length), [20, 20, 5]);
});

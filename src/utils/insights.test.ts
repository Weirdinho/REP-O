import test from 'node:test';
import assert from 'node:assert/strict';
import { advancedInsights, basicInsights, exerciseProgression, weekStart } from './insights.ts';
import { calculateSessionMetrics, detectNewPersonalRecords } from './fitnessMath.ts';

const now = new Date('2026-12-27T12:00:00Z'); // Sunday
const mk = (date: string, over: any = {}): any => ({
  id: date, userId: 'u', title: 't', durationSec: 3600, totalVolumeKg: 1000, totalSets: 10, totalReps: 80, notes: '', newPRs: [],
  completedAt: `${date}T10:00:00Z`,
  exercises: [{ exerciseId: 'bp', exerciseName: 'Bench', muscleGroup: 'Chest', sets: [{ setNumber: 1, reps: 5, weightKg: 100, completed: true }] }],
  ...over,
});

test('week starts on Monday', () => {
  assert.equal(weekStart(now).toISOString().slice(0, 10), '2026-12-21');
});

test('warm-up sets are excluded from volume and PRs', () => {
  const ex: any = [{ exerciseId: 'bp', exerciseName: 'Bench', muscleGroup: 'Chest', sets: [
    { setNumber: 1, reps: 10, weightKg: 40, completed: true, type: 'warmup' },
    { setNumber: 2, reps: 5, weightKg: 100, completed: true },
  ] }];
  assert.deepEqual(calculateSessionMetrics(ex), { totalVolumeKg: 500, totalSets: 1, totalReps: 5 });
  const prs = detectNewPersonalRecords([{ ...ex[0], sets: [{ setNumber: 1, reps: 20, weightKg: 200, completed: true, type: 'warmup' }] }], [], 'x');
  assert.equal(prs.length, 0);
});

test('basic insights: week totals, streak and bodyweight progress', () => {
  const sessions = [mk('2026-12-22'), mk('2026-12-24'), mk('2026-12-15'), mk('2026-12-17'), mk('2026-12-08'), mk('2026-12-10')];
  const b = basicInsights(sessions, [{ id: 'a', date: '2026-10-01', weightKg: 80 } as any, { id: 'b', date: '2026-12-20', weightKg: 78 } as any], { daysPerWeek: 2, goal: 'Fat loss', weightKg: 78, targetWeightKg: 75 }, now);
  assert.equal(b.summary.week.workouts, 2);
  assert.equal(b.summary.previousWeek.workouts, 2);
  assert.equal(b.consistency.thisWeekWorkouts, 2);
  assert.equal(b.consistency.weekStreak, 3);
  assert.equal(b.bodyweight?.changeKg, -2);
  assert.equal(b.bodyweight?.progressPct, 40);
  assert.equal(b.bodyweight?.direction, 'lose');
});

test('advanced insights and exercise progression use real sets only', () => {
  const sessions = [mk('2026-12-20'), mk('2026-12-24')];
  const a = advancedInsights(sessions, { targetMuscles: ['Chest', 'Back'] }, now);
  assert.equal(a.muscleDistribution[0].group, 'Chest');
  assert.deepEqual(a.report.undertrained, ['Chest', 'Back']);
  assert.equal(a.report.topLifts[0].name, 'Bench');
  const p = exerciseProgression(sessions, 'bp');
  assert.equal(p.length, 2);
  assert.equal(p[0].topWeightKg, 100);
  assert.equal(exerciseProgression(sessions, 'nope').length, 0);
});

test('daysSinceLastWorkout uses the newest session even when it is outside the loaded window', () => {
  const now = new Date('2026-12-27T12:00:00Z');
  const b = basicInsights([], [], { daysPerWeek: 3, goal: 'Strength', weightKg: 70 } as any, now, '2026-12-01T12:00:00Z');
  assert.equal(b.consistency.daysSinceLastWorkout, 26);
  const none = basicInsights([], [], { daysPerWeek: 3, goal: 'Strength', weightKg: 70 } as any, now, null);
  assert.equal(none.consistency.daysSinceLastWorkout, null);
});

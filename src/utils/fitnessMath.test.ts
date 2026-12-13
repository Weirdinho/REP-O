import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSessionMetrics,
  calculateSubscriptionDisplay,
  calculateWorkoutStreak,
  detectNewPersonalRecords,
  estimateOneRepMax,
  interpolatePose,
} from './fitnessMath';
import type { LoggedExercise, PersonalRecord, StickPose, WorkoutSession } from '../types/repwise';

test('estimateOneRepMax calculates Epley 1RM accurately', () => {
  assert.equal(estimateOneRepMax(100, 1), 100);
  assert.equal(estimateOneRepMax(100, 10), 133.5);
  assert.equal(estimateOneRepMax(0, 10), 0);
});

test('calculateSessionMetrics sums only completed sets', () => {
  const logged: LoggedExercise[] = [
    {
      exerciseId: 'bench-press',
      exerciseName: 'Barbell Bench Press',
      muscleGroup: 'Chest',
      sets: [
        { setNumber: 1, reps: 10, weightKg: 80, completed: true },
        { setNumber: 2, reps: 8, weightKg: 85, completed: true },
        { setNumber: 3, reps: 8, weightKg: 85, completed: false },
      ],
    },
  ];
  const metrics = calculateSessionMetrics(logged);
  assert.equal(metrics.totalSets, 2);
  assert.equal(metrics.totalReps, 18);
  assert.equal(metrics.totalVolumeKg, 80 * 10 + 85 * 8);
});

test('detectNewPersonalRecords identifies beaten 1RM records', () => {
  const existing: PersonalRecord[] = [
    {
      exerciseId: 'squat',
      exerciseName: 'Barbell Back Squat',
      weightKg: 100,
      reps: 5,
      estimated1RM: 116.5,
      achievedAt: '2026-12-01T10:00:00Z',
    },
  ];
  const logged: LoggedExercise[] = [
    {
      exerciseId: 'squat',
      exerciseName: 'Barbell Back Squat',
      muscleGroup: 'Quadriceps',
      sets: [{ setNumber: 1, reps: 5, weightKg: 110, completed: true }],
    },
  ];
  const prs = detectNewPersonalRecords(logged, existing, '2026-12-11T10:00:00Z');
  assert.equal(prs.length, 1);
  assert.equal(prs[0].weightKg, 110);
  assert.ok(prs[0].estimated1RM > 116.5);
});

test('interpolatePose smoothly blends joint coordinates between keyframes', () => {
  const p1: StickPose = {
    label: 'Top',
    phase: 'Setup',
    head: { x: 100, y: 40 },
    neck: { x: 100, y: 60 },
    shoulderL: { x: 85, y: 65 },
    shoulderR: { x: 115, y: 65 },
    elbowL: { x: 75, y: 90 },
    elbowR: { x: 125, y: 90 },
    wristL: { x: 75, y: 115 },
    wristR: { x: 125, y: 115 },
    hip: { x: 100, y: 120 },
    kneeL: { x: 88, y: 160 },
    kneeR: { x: 112, y: 160 },
    ankleL: { x: 88, y: 200 },
    ankleR: { x: 112, y: 200 },
  };
  const p2: StickPose = { ...p1, label: 'Bottom', phase: 'Eccentric', hip: { x: 100, y: 150 } };
  const mid = interpolatePose([p1, p2], 0.25);
  assert.equal(Math.round(mid.hip.y), 135);
});

test('calculateWorkoutStreak counts consecutive training days within rest window', () => {
  const sessions = [
    { completedAt: '2026-12-11T09:00:00Z' },
    { completedAt: '2026-12-09T09:00:00Z' },
    { completedAt: '2026-12-08T09:00:00Z' },
    { completedAt: '2026-12-01T09:00:00Z' },
  ] as WorkoutSession[];
  assert.equal(calculateWorkoutStreak(sessions, '2026-12-11T12:00:00Z'), 3);
});

test('calculateSubscriptionDisplay computes annual savings for USD and NGN', () => {
  const display = calculateSubscriptionDisplay(
    { usdMonthly: 14, usdYearly: 108, ngnMonthly: 9500, ngnYearly: 78000, trialDays: 7 },
    'NGN',
    'yearly'
  );
  assert.equal(display.amount, 78000);
  assert.ok(display.savingsPct > 25);
});

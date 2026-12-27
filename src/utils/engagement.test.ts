import test from 'node:test';
import assert from 'node:assert/strict';
import { assignRanks, badgeStats, challengeProgress, indexActivity, isQualifyingWorkout, longestStreak, officialInstances, scorePeriod, unlockedBadgeIds, type CardioLite, type SessionLite } from './engagement.ts';

const sess = (date: string, o: Partial<SessionLite> = {}): SessionLite => ({
  completedAt: `${date}T10:00:00Z`, durationSec: 2400, totalSets: 12, totalReps: 100, totalVolumeKg: 3000, prCount: 0,
  exercises: [{ muscleGroup: 'Chest', sets: [{ completed: true, reps: 10 }, { completed: true, reps: 10 }, { completed: true, type: 'warmup', reps: 10 }] }], ...o,
});
const cardio = (date: string, o: Partial<CardioLite> = {}): CardioLite => ({ startedAt: `${date}T06:00:00Z`, date, durationSec: 1800, distanceKm: 5, verified: true, ...o });

test('tiny or empty sessions do not qualify', () => {
  assert.equal(isQualifyingWorkout({ durationSec: 120, totalSets: 10 }), false);
  assert.equal(isQualifyingWorkout({ durationSec: 900, totalSets: 2 }), false);
  assert.equal(isQualifyingWorkout({ durationSec: 900, totalSets: 3 }), true);
});

test('challenge progress counts only verified, qualifying activity after joining', () => {
  const sessions = [sess('2026-12-02'), sess('2026-12-05'), sess('2026-12-09', { durationSec: 60 }), sess('2026-12-12')];
  const cs = [cardio('2026-12-04'), cardio('2026-12-06', { verified: false, distanceKm: 40 }), cardio('2026-12-20', { distanceKm: 7.5 })];
  const idx = indexActivity(sessions, cs, 'UTC');
  const win = { startDate: '2026-12-01', endDate: '2026-12-31' };
  assert.equal(challengeProgress({ ...win, metric: 'workouts' }, idx, '2026-12-01'), 3);
  assert.equal(challengeProgress({ ...win, metric: 'workouts' }, idx, '2026-12-06'), 1); // joined later
  assert.equal(challengeProgress({ ...win, metric: 'cardio_distance_km' }, idx, '2026-12-01'), 12.5); // manual 40 km ignored
  assert.equal(challengeProgress({ ...win, metric: 'cardio_sessions' }, idx, '2026-12-01'), 2);
  assert.equal(challengeProgress({ ...win, metric: 'total_reps' }, idx, '2026-12-01'), 300);
  assert.equal(challengeProgress({ ...win, metric: 'muscle_sets', muscleGroup: 'Chest' }, idx, '2026-12-01'), 6); // warm-ups excluded
  assert.equal(challengeProgress({ ...win, metric: 'active_days' }, idx, '2026-12-01'), 5);
});

test('streaks and four-day weeks', () => {
  assert.equal(longestStreak(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-05']), 3);
  const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
  const idx = indexActivity(days.map((d) => sess(d)), [], 'UTC');
  assert.equal(challengeProgress({ metric: 'weeks_with_4_days', startDate: '2026-12-01', endDate: '2026-12-31' }, idx, '2026-12-01'), 2);
});

test('badges unlock from real stats only', () => {
  const sessions = Array.from({ length: 10 }, (_, i) => sess(`2026-12-${String(i + 1).padStart(2, '0')}`, { prCount: i === 0 ? 1 : 0 }));
  const stats = badgeStats(sessions, [cardio('2026-12-11')], 0, 'UTC');
  assert.equal(stats.workouts, 10);
  assert.equal(stats.streakDays, 11);
  const ids = unlockedBadgeIds(stats);
  for (const id of ['first-workout', 'workouts-10', 'streak-7', 'first-pr', 'first-cardio']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('workouts-50'));
  assert.ok(!ids.includes('challenge-first'));
});

test('early riser uses the start time in the person\'s timezone', () => {
  // completed 06:30 UTC after 30 min => started 06:00 UTC. In Lagos (UTC+1) that is 07:00 -> not early; in UTC it is 06:00 -> early.
  const s = sess('2026-12-10', { completedAt: '2026-12-10T06:30:00Z', durationSec: 1800 });
  assert.equal(badgeStats([s], [], 0, 'UTC').earlyWorkouts, 1);
  assert.equal(badgeStats([s], [], 0, 'Africa/Lagos').earlyWorkouts, 0);
});

test('leaderboard scoring is days based with a consistency bonus; ties share a rank', () => {
  const week = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];
  assert.deepEqual(scorePeriod(week, 1, '2026-12-21', '2026-12-27'), { points: 40 + 20 + 15, activeDays: 4 });
  assert.deepEqual(scorePeriod(week, 0, '2026-12-21', '2026-12-27', '2026-12-22'), { points: 20, activeDays: 2 });
  const ranked = assignRanks([{ points: 50 }, { points: 30 }, { points: 30 }, { points: 10 }]);
  assert.deepEqual(ranked.map((r) => r.rank), [1, 2, 2, 4]);
});

test('official challenges are generated per current week and month', () => {
  const list = officialInstances('2026-12-27');
  assert.ok(list.length >= 8);
  const reps = list.find((c) => c.slug.includes('reps-500'))!;
  assert.equal(reps.startDate, '2026-12-21');
  assert.equal(reps.endDate, '2026-12-27');
  const m = list.find((c) => c.slug.includes('workouts-12'))!;
  assert.deepEqual([m.startDate, m.endDate], ['2026-12-01', '2026-12-31']);
  assert.equal(new Set(list.map((c) => c.slug)).size, list.length);
});

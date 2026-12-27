import test from 'node:test';
import assert from 'node:assert/strict';
import { cardioAnalytics, cardioSummary, createGpsAccumulator, deriveMetrics, estimateCalories, formatPace, haversineKm, metFor, plausibilityError } from './cardioMath.ts';
import type { CardioSession } from '../types/cardio.ts';

const mk = (o: Partial<CardioSession>): CardioSession => ({
  id: o.id ?? 'c', activity: 'running', startedAt: `${o.date ?? '2026-12-21'}T06:00:00Z`, date: '2026-12-21', durationSec: 1800,
  durationSource: 'recorded', method: 'timer', verified: true, notes: '', createdAt: '2026-12-21T07:00:00Z', ...o,
});

test('pace and speed come from distance and moving time', () => {
  assert.deepEqual(deriveMetrics(1800, 5), { paceSecPerKm: 360, speedKmh: 10 });
  assert.deepEqual(deriveMetrics(1800, 0), {});
  assert.equal(formatPace(362), '6:02');
});

test('impossible speeds are rejected, sensible ones are not', () => {
  assert.match(plausibilityError('running', 1800, 30) ?? '', /faster than 26 km\/h/);
  assert.equal(plausibilityError('running', 1800, 5), null);
  assert.equal(plausibilityError('cycling', 3600, 35), null);
  assert.match(plausibilityError('jump_rope', 600, 2) ?? '', /does not use distance/);
});

test('calorie estimate is MET x kg x hours and needs a body weight', () => {
  // 5 km in 30 min = 10 km/h => MET 10.5 (8.4 band... 9.7 band = 9.8) ; 70 kg * 0.5 h
  assert.equal(metFor('running', 10), 9.8);
  assert.equal(estimateCalories('running', 1800, 70, 5), Math.round(9.8 * 70 * 0.5));
  assert.equal(estimateCalories('running', 1800, 0, 5), undefined);
});

test('summary buckets by local week and month and tracks goals', () => {
  const sessions = [
    mk({ id: 'a', date: '2026-12-21', durationSec: 1800, distanceKm: 5 }),
    mk({ id: 'b', date: '2026-12-23', durationSec: 1200, distanceKm: 3 }),
    mk({ id: 'c', date: '2026-12-14', durationSec: 3600, distanceKm: 8 }),
  ];
  const s = cardioSummary(sessions, { weeklyDistanceKm: 16 }, '2026-12-27');
  assert.equal(s.week.sessions, 2);
  assert.equal(s.week.distanceKm, 8);
  assert.equal(s.previousWeek.distanceKm, 8);
  assert.equal(s.goalProgress.distance, 0.5);
  assert.equal(s.weekly.length, 12);
  assert.equal(s.weekly[11].sessions, 2);
});

test('analytics: personal bests ignore efforts under 10 minutes', () => {
  const sessions = [
    mk({ id: 'long', date: '2026-12-10', durationSec: 3000, distanceKm: 8, paceSecPerKm: 375, speedKmh: 9.6 }),
    mk({ id: 'sprint', date: '2026-12-12', durationSec: 240, distanceKm: 1, paceSecPerKm: 240, speedKmh: 15 }),
  ];
  const a = cardioAnalytics(sessions, '2026-12-27');
  const pace = a.personalBests.find((p) => p.unit === 'min/km')!;
  assert.equal(pace.sessionId, 'long');
  assert.equal(a.personalBests.find((p) => p.unit === 'km')!.sessionId, 'long');
});

test('GPS accumulator ignores poor fixes, drift and teleporting jumps', () => {
  const acc = createGpsAccumulator(26);
  const t0 = 1_700_000_000_000;
  acc.add({ lat: 6.5, lon: 3.3, accuracy: 5, at: t0 });
  assert.equal(acc.add({ lat: 6.5, lon: 3.3001, accuracy: 60, at: t0 + 5000 }), false); // inaccurate
  assert.equal(acc.add({ lat: 6.50001, lon: 3.3, accuracy: 10, at: t0 + 5000 }), false); // drift
  assert.equal(acc.add({ lat: 7.5, lon: 3.3, accuracy: 5, at: t0 + 10_000 }), false); // teleport
  assert.equal(acc.add({ lat: 6.5009, lon: 3.3, accuracy: 5, at: t0 + 20_000 }), true); // ~100 m
  assert.ok(Math.abs(acc.distanceKm - haversineKm({ lat: 6.5, lon: 3.3 }, { lat: 6.5009, lon: 3.3 })) < 1e-9);
});

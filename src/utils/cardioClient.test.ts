import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatClock, formatDurationShort, movingSec, pace, parseDurationFields, parseOptionalNumber, parseStoredActive,
  pauseActive, pausedSec, resumeActive, splitDuration, startActive, toLocalInputValue, gpsErrorMessage,
} from './cardioClient.ts';

test('moving time comes from timestamps and excludes pauses', () => {
  let s = startActive('running', 'timer', 1_000_000);
  assert.equal(movingSec(s, 1_000_000 + 600_000), 600);
  s = pauseActive(s, 1_000_000 + 300_000);
  // while paused, time stands still even if a long time passes (background tab)
  assert.equal(movingSec(s, 1_000_000 + 900_000), 300);
  assert.equal(pausedSec(s, 1_000_000 + 900_000), 600);
  s = resumeActive(s, 1_000_000 + 900_000);
  assert.equal(movingSec(s, 1_000_000 + 1_200_000), 600);
  assert.equal(pausedSec(s, 1_000_000 + 1_200_000), 600);
});

test('pause and resume are idempotent', () => {
  const s = startActive('walking', 'timer', 0);
  assert.equal(resumeActive(s, 10), s);
  const p = pauseActive(s, 5000);
  assert.equal(pauseActive(p, 9000).pausedAtMs, 5000);
});

test('clock formatting', () => {
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(3725), '1:02:05');
  assert.equal(formatClock(-4), '00:00');
  assert.equal(formatDurationShort(45), '45 s');
  assert.equal(formatDurationShort(3900), '1 h 05 min');
  assert.equal(formatDurationShort(1800), '30 min');
});

test('duration and number parsing', () => {
  assert.equal(parseDurationFields('1', '30', ''), 5400);
  assert.equal(parseDurationFields('', '', '90'), 90);
  assert.equal(parseDurationFields('x', '', ''), null);
  assert.equal(parseDurationFields('', '-5', ''), null);
  assert.deepEqual(splitDuration(3725), { h: '1', m: '2', s: '5' });
  assert.equal(parseOptionalNumber(''), undefined);
  assert.equal(parseOptionalNumber('5,5'), 5.5);
  assert.equal(parseOptionalNumber('abc'), null);
  assert.equal(parseOptionalNumber('-1'), null);
});

test('pace helper', () => {
  assert.equal(pace(1800, 5), '6:00');
  assert.equal(pace(1800, undefined), null);
  assert.equal(pace(0, 5), null);
});

test('stored session validation rejects junk and stale data', () => {
  const now = 10_000_000_000;
  const good = { activity: 'running', method: 'gps', startedAtMs: now - 1000, pausedAtMs: null, pausedTotalMs: 0, distanceKm: 1.2, elevationGainM: 5 };
  assert.equal(parseStoredActive(JSON.stringify(good), now)?.distanceKm, 1.2);
  assert.equal(parseStoredActive(null, now), null);
  assert.equal(parseStoredActive('{bad', now), null);
  assert.equal(parseStoredActive(JSON.stringify({ ...good, method: 'manual' }), now), null);
  assert.equal(parseStoredActive(JSON.stringify({ ...good, startedAtMs: now - 30 * 3_600_000 }), now), null);
  assert.equal(parseStoredActive(JSON.stringify({ ...good, startedAtMs: now + 3_600_000 }), now), null);
  assert.equal(parseStoredActive(JSON.stringify({ ...good, distanceKm: -3 }), now)?.distanceKm, 0);
});

test('local datetime input value and gps errors', () => {
  assert.equal(toLocalInputValue(new Date(2026, 11, 27, 7, 5)), '2026-12-27T07:05');
  assert.equal(gpsErrorMessage(1).fatal, true);
  assert.equal(gpsErrorMessage(2).fatal, false);
  assert.equal(gpsErrorMessage(3).fatal, false);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CACHE, chunkDays, cleanSteps, eachDay, isStale, mergeCache, planSync, summariseSteps, zoneChanged } from './stepSync.ts';

const T = '2026-12-28';
test('first sync reaches back 30 days; later syncs re-read only the last three', () => {
  const first = planSync(T, EMPTY_CACHE);
  assert.equal(first.length, 30);
  assert.equal(first[29], T);
  const cache = mergeCache(EMPTY_CACHE, [{ date: T, steps: 100 }], { today: T, now: 1, source: 'healthkit', tz: 'UTC' });
  assert.deepEqual(planSync('2026-12-29', cache), ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29']);
  // a long absence still never reaches past 90 days
  const old = { ...cache, lastSyncedDate: '2026-01-01' };
  assert.equal(planSync(T, old).length, 90);
});
test('history requests are chunked and capped', () => {
  assert.equal(planSync(T, EMPTY_CACHE, 500).length, 90);
  assert.deepEqual(chunkDays(eachDay('2026-10-01', '2026-12-28')).map((c) => c.length), [31, 31, 27]);
});
test('a re-read replaces the stored total instead of adding to it', () => {
  let c = mergeCache(EMPTY_CACHE, [{ date: T, steps: 4000 }], { today: T, now: 1, source: 'health_connect', tz: 'UTC' });
  c = mergeCache(c, [{ date: T, steps: 6500 }], { today: T, now: 2, source: 'health_connect', tz: 'UTC' });
  assert.equal(c.days[T], 6500);
});
test('bad values are cleaned and the cache is trimmed to 90 days', () => {
  assert.equal(cleanSteps(-5), 0);
  assert.equal(cleanSteps('abc'), 0);
  assert.equal(cleanSteps(250000), 100000);
  assert.equal(cleanSteps(1234.6), 1235);
  const c = mergeCache({ ...EMPTY_CACHE, days: { '2026-06-01': 5 } }, [{ date: T, steps: 1 }], { today: T, now: 1, source: 'healthkit', tz: 'UTC' });
  assert.equal(c.days['2026-06-01'], undefined);
});
test('staleness and zone changes', () => {
  assert.equal(isStale(EMPTY_CACHE, 0), true);
  assert.equal(isStale({ ...EMPTY_CACHE, lastSyncedAt: 1000 }, 1000 + 5 * 60_000), false);
  assert.equal(isStale({ ...EMPTY_CACHE, lastSyncedAt: 1000 }, 1000 + 11 * 60_000), true);
  assert.equal(zoneChanged({ ...EMPTY_CACHE, tz: 'Africa/Lagos' }, 'Europe/London'), true);
  assert.equal(zoneChanged(EMPTY_CACHE, 'Europe/London'), false);
});
test('summary: today, remaining, averages, and no records without two weeks of data', () => {
  const days: Record<string, number> = {};
  for (let i = 0; i < 5; i++) days[`2026-12-${String(28 - i).padStart(2, '0')}`] = 8000 + i * 1000;
  const s = summariseSteps(days, 10000, T);
  assert.equal(s.today.steps, 8000);
  assert.equal(s.remaining, 2000);
  assert.equal(s.fraction, 0.8);
  assert.equal(s.avg7, 10000);
  assert.equal(s.bestDay, null);
  assert.equal(s.bestWeek, null);
  assert.equal(s.week.filter((d) => d.steps === null).length, 2, 'missing days are null, not zero');
  assert.equal(summariseSteps({}, 8000, T).today.steps, null);
  assert.equal(summariseSteps({ [T]: 20000 }, 8000, T).fraction, 1);
});
test('records appear with two weeks of data', () => {
  const days: Record<string, number> = {};
  for (const d of eachDay('2026-12-01', T)) days[d] = 5000;
  days['2026-12-10'] = 21000;
  const s = summariseSteps(days, 8000, T);
  assert.deepEqual(s.bestDay, { date: '2026-12-10', steps: 21000 });
  assert.ok(s.bestWeek && s.bestWeek.steps === 21000 + 5000 * 6);
});

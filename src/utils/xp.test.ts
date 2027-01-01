import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGE_XP, MAX_LEVEL, levelForXp, levelInfo, levelTitle, prXp, xpToReachLevel } from './xp.ts';
import { activityAwards } from './xpAwards.ts';
import { EMPTY_NUTRITION, type CardioLite, type SessionLite } from './engagement.ts';

const sess = (date: string, o: Partial<SessionLite> = {}): SessionLite => ({
  completedAt: `${date}T10:00:00Z`, durationSec: 2400, totalSets: 12, totalReps: 100, totalVolumeKg: 3000, prCount: 0, exercises: [], ...o,
});
const cardio = (date: string, o: Partial<CardioLite> = {}): CardioLite => ({ startedAt: `${date}T06:00:00Z`, date, durationSec: 1800, distanceKm: 5, verified: true, ...o });

test('level curve is strictly increasing and levelForXp inverts it', () => {
  assert.equal(xpToReachLevel(1), 0);
  assert.equal(xpToReachLevel(2), 100);
  assert.equal(xpToReachLevel(3), 250);
  for (let l = 2; l <= MAX_LEVEL; l++) assert.ok(xpToReachLevel(l) > xpToReachLevel(l - 1));
  for (const l of [1, 2, 5, 17, 60, 100]) {
    assert.equal(levelForXp(xpToReachLevel(l)), l);
    if (l > 1) assert.equal(levelForXp(xpToReachLevel(l) - 1), l - 1);
  }
  assert.equal(levelForXp(-50), 1);
  assert.equal(levelForXp(Number.NaN), 1);
  assert.equal(levelForXp(10 ** 9), MAX_LEVEL);
});

test('levelInfo reports progress toward the next level', () => {
  const i = levelInfo(175);
  assert.equal(i.level, 2);
  assert.equal(i.levelStartXp, 100);
  assert.equal(i.nextLevelXp, 250);
  assert.equal(i.xpIntoLevel, 75);
  assert.equal(i.xpForLevel, 150);
  assert.equal(i.fraction, 0.5);
  assert.equal(levelInfo(10 ** 9).maxed, true);
  assert.equal(levelInfo(0).title, 'Rookie');
  assert.equal(levelTitle(20), 'Veteran');
});

test('personal record XP is capped at three records a day', () => {
  assert.equal(prXp(0), 0);
  assert.equal(prXp(1), 20);
  assert.equal(prXp(3), 40);
  assert.equal(prXp(50), 40);
});

test('badge XP rises with rarity', () => {
  const v = Object.values(BADGE_XP);
  assert.deepEqual([...v].sort((a, b) => a - b), v);
});

test('a workout of three sets or more earns XP once per day, however many are logged and however quickly they were entered', () => {
  const sessions = [sess('2026-12-20'), sess('2026-12-20', { completedAt: '2026-12-20T18:00:00Z' }), sess('2026-12-21', { durationSec: 60 }), sess('2026-12-22', { totalSets: 2 })];
  const awards = activityAwards(sessions, [], EMPTY_NUTRITION, 'UTC', '2026-12-23', 7);
  const w = awards.filter((a) => a.source === 'workout');
  assert.deepEqual(w.map((a) => a.key), ['workout:2026-12-20', 'workout:2026-12-21']);
  assert.equal(new Set(awards.map((a) => a.key)).size, awards.length, 'keys are unique');
});

test('the same activity yields identical keys on every run, so replaying cannot pay twice', () => {
  const sessions = [sess('2026-12-20', { prCount: 2 })];
  const a = activityAwards(sessions, [cardio('2026-12-20')], EMPTY_NUTRITION, 'UTC', '2026-12-21', 7).map((x) => x.key).sort();
  const b = activityAwards(sessions, [cardio('2026-12-20')], EMPTY_NUTRITION, 'UTC', '2026-12-21', 7).map((x) => x.key).sort();
  assert.deepEqual(a, b);
  assert.ok(a.includes('pr:2026-12-20') && a.includes('cardio:2026-12-20') && a.includes('workout:2026-12-20'));
});

test('unverified or very short cardio earns nothing', () => {
  const awards = activityAwards([], [cardio('2026-12-20', { verified: false }), cardio('2026-12-21', { durationSec: 300 })], EMPTY_NUTRITION, 'UTC', '2026-12-22', 7);
  assert.equal(awards.filter((a) => a.source === 'cardio').length, 0);
});

test('activity older than the window earns nothing, but counts when backfilling all history', () => {
  const old = [sess('2026-11-01')];
  assert.equal(activityAwards(old, [], EMPTY_NUTRITION, 'UTC', '2026-12-23', 7).length, 0);
  assert.ok(activityAwards(old, [], EMPTY_NUTRITION, 'UTC', '2026-12-23', null).some((a) => a.key === 'workout:2026-11-01'));
});

test('weekly consistency pays once per week at three active days, with no bonus for more', () => {
  const three = ['2026-12-21', '2026-12-23', '2026-12-25'].map((d) => sess(d));
  const six = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map((d) => sess(d));
  const a = activityAwards(three, [], EMPTY_NUTRITION, 'UTC', '2026-12-27', 7).filter((x) => x.source === 'consistency');
  const b = activityAwards(six, [], EMPTY_NUTRITION, 'UTC', '2026-12-27', 7).filter((x) => x.source === 'consistency');
  assert.equal(a.length, 1);
  assert.equal(b.length, 1);
  assert.equal(a[0].amount, b[0].amount);
  assert.equal(a[0].key, 'week3:2026-12-21');
});

test('food-log XP only covers today and yesterday and never the backfill', () => {
  const n = { logged: new Set(['2026-12-23', '2026-12-22', '2026-12-10']), protein: new Set<string>(), macro: new Set<string>() };
  const keys = activityAwards([], [], n, 'UTC', '2026-12-23', 7).map((a) => a.key).sort();
  assert.deepEqual(keys, ['nutrition:2026-12-22', 'nutrition:2026-12-23']);
  assert.equal(activityAwards([], [], n, 'UTC', '2026-12-23', null).length, 0);
});

test('a daily total stays bounded however much is logged', () => {
  const heavy = Array.from({ length: 10 }, (_, i) => sess('2026-12-22', { completedAt: `2026-12-22T${String(8 + i).padStart(2, '0')}:00:00Z`, prCount: 5 }));
  const awards = activityAwards(heavy, Array.from({ length: 5 }, () => cardio('2026-12-22')), EMPTY_NUTRITION, 'UTC', '2026-12-23', 7);
  assert.ok(awards.filter((a) => a.date === '2026-12-22').reduce((n, a) => n + a.amount, 0) <= 50 + 30 + 40);
});

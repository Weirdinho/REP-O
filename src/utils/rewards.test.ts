import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Celebration, RewardSummary } from '../types/engagement.ts';
import { badgeStats, indexActivity, isQualifyingWorkout, type SessionLite } from './engagement.ts';
import { detectNewPersonalRecords } from './fitnessMath.ts';
import { KEPT, NOTHING, markCelebrated, minimumWarning, missedMinimums, notYetCelebrated, pollRewards, recordsTitle, rewardView } from './rewards.ts';
import { setUnits } from './units.ts';
import { levelInfo } from './xp.ts';
import { activityAwards } from './xpAwards.ts';

const sess = (id: string, at: string, over: Partial<SessionLite> = {}): SessionLite => ({ id, completedAt: at, durationSec: 1800, totalSets: 4, totalReps: 32, totalVolumeKg: 1000, prCount: 0, exercises: [], ...over });
const NONE = { logged: new Set<string>(), protein: new Set<string>(), calories: new Set<string>(), mobility: [] } as any;
const done = (over: Partial<RewardSummary> = {}): RewardSummary => ({ status: 'done', xpGained: 60, items: [], xpTotal: 60, level: levelInfo(60), levelBefore: 1, levelAfter: 1, badges: [], challengesCompleted: [], note: null, next: null, celebrations: [], ...over });

/** The rule as it was asked for: minutes, completed sets, counts. */
const TABLE: Array<[number, number, boolean]> = [[4, 3, false], [5, 3, true], [10, 2, false], [10, 3, true], [4, 2, false], [5, 5, true]];
test('the minimum: five minutes and three completed sets, both', () => {
  for (const [min, n, counts] of TABLE) {
    const w = sess('a', '2026-12-20T10:00:00Z', { durationSec: min * 60, totalSets: n, prCount: 1 }), tag = `${min} min, ${n} sets`;
    assert.equal(isQualifyingWorkout(w), counts, tag); assert.equal(missedMinimums(w).length === 0, counts, `${tag}: a reason exactly when it does not count`); assert.equal(minimumWarning(w) === null, counts, `${tag}: and a question before finishing`);
    assert.equal(activityAwards([w], [], NONE, 'UTC', '2026-12-20', 7).length, counts ? 2 : 0, `${tag}: XP for the workout and its record`);
    const b = badgeStats([w], [], 0, 'UTC'); assert.deepEqual([b.workouts, b.streakDays, b.prs, b.liftedKg], counts ? [1, 1, 1, 1000] : [0, 0, 0, 0], `${tag}: badges`); assert.equal(indexActivity([w], [], 'UTC').workouts.length, counts ? 1 : 0, `${tag}: challenges, by the same rule`);
  }
  assert.equal(isQualifyingWorkout({ durationSec: 299, totalSets: 3 }), false); assert.equal(isQualifyingWorkout({ durationSec: 300, totalSets: 3 }), true);
});
test('the reasons: each one on its own, both together, and never rounded up to the minimum', () => {
  assert.deepEqual(missedMinimums({ durationSec: 240, totalSets: 3 }), ['It lasted 4 min. A workout needs at least 5 minutes.']);
  assert.deepEqual(missedMinimums({ durationSec: 600, totalSets: 2 }), ['It has 2 completed sets, warm-ups not counted. A workout needs at least 3.']);
  assert.deepEqual(missedMinimums({ durationSec: 299, totalSets: 1 }), ['It lasted 4 min 59 s. A workout needs at least 5 minutes.', 'It has 1 completed set, warm-ups not counted. A workout needs at least 3.']);
  assert.match(missedMinimums({ durationSec: 42.9, totalSets: 3 })[0], /^It lasted 42 s\./);
  const q = (durationSec: number, totalSets: number) => minimumWarning({ durationSec, totalSets })!.body;
  assert.match(q(130, 5), /needs at least 5 minutes \(so far 2 min 10 s\)\. Keep going/); assert.match(q(900, 2), /needs at least 3 completed sets \(so far 2\)\./); assert.match(q(60, 1), /5 minutes \(so far 1 min\) and at least 3 completed sets \(so far 1\)/);
});
test('every award knows the session that earned it', () => {
  const a = activityAwards([sess('a', '2026-12-21T10:00:00Z'), sess('a2', '2026-12-21T18:00:00Z', { prCount: 1 }), sess('b', '2026-12-22T10:00:00Z'), sess('c', '2026-12-23T10:00:00Z', { durationSec: 300 }), sess('short', '2026-12-23T09:00:00Z', { durationSec: 299 })], [{ id: 'run', startedAt: '2026-12-23T07:00:00Z', date: '2026-12-23', durationSec: 1200, verified: true } as any], NONE, 'UTC', '2026-12-23', 7);
  assert.deepEqual(Object.fromEntries(a.map((x) => [x.key, x.sessionId])), { 'workout:2026-12-21': 'a', 'workout:2026-12-22': 'b', 'workout:2026-12-23': 'c', 'pr:2026-12-21': 'a2', 'cardio:2026-12-23': 'run', 'week3:2026-12-21': 'c' });
});
test('a workout near midnight is paid once, also when the time zone changes; another one on the new day is paid', () => {
  const late = sess('late', '2026-12-31T23:06:00Z', { prCount: 1 }), first = activityAwards([late], [], NONE, 'UTC', '2026-12-31', 7); assert.deepEqual(first.map((a) => a.key), ['workout:2026-12-31', 'pr:2026-12-31']);
  const paid = new Map(first.map((a) => [`${a.source}|${a.sessionId}`, a.key])); assert.deepEqual(activityAwards([late], [], NONE, 'Africa/Lagos', '2027-01-01', 7, paid), []); assert.equal(activityAwards([late], [], NONE, 'UTC', '2026-12-31', 7, paid).length, 2, 'the same key again is what it always was');
  assert.deepEqual(activityAwards([late, sess('next', '2027-01-01T17:00:00Z')], [], NONE, 'Africa/Lagos', '2027-01-01', 7, paid).map((a) => `${a.key} ${a.sessionId}`), ['workout:2027-01-01 next']);
});
test('the finish screen: what was earned, where the bar starts, and the level', () => {
  let v = rewardView(done())!; assert.equal(v.headline, '+60 XP'); assert.equal(v.from, 0); assert.equal(v.levelUp, null); assert.equal(v.toNext, '40 XP to level 2'); assert.deepEqual([v.reasons, v.kept, v.next], [[], null, null]);
  v = rewardView(done({ xpGained: 20, xpTotal: 80, level: levelInfo(80) }))!; assert.equal(v.from, 0.6);
  v = rewardView(done({ xpGained: 60, xpTotal: 120, level: levelInfo(120), levelAfter: 2 }))!; assert.match(v.levelUp!, /level 2/); assert.equal(v.from, 0);
  v = rewardView(done({ xpGained: 0, note: 'Because.' }))!; assert.equal(v.headline, 'No XP this time'); assert.deepEqual([v.reasons, v.kept], [['Because.'], null]); assert.equal(rewardView(done({ status: 'pending', level: null })), null);
  v = rewardView(done({ xpGained: 0, missed: ['Time.', 'Sets.'] }))!; assert.equal(v.headline, NOTHING); assert.deepEqual([v.reasons, v.kept], [['Time.', 'Sets.'], KEPT]);
});
test('the next badge, in the units the person uses', () => {
  const next = { kind: 'badge', id: 'volume-10t', name: 'Volume Rookie', detail: '', fraction: 0.5, progress: 5000, target: 10_000, unit: 'kg' } as const, n = (x: number) => String(x);
  assert.equal(rewardView(done({ next }), { number: n })!.next!.count, '5000 of 10000 kg'); setUnits({ weight: 'lb', length: 'in' } as any); assert.equal(rewardView(done({ next }), { number: n })!.next!.count, '11023 of 22046 lb'); setUnits({ weight: 'kg', length: 'cm' } as any);
  assert.equal(rewardView(done({ next: { ...next, unit: undefined, progress: 1, target: 3 } }))!.next!.count, '1 of 3');
});
test('a first lift is a starting point, not a record', () => {
  const lift = (id: string, kg: number) => ({ exerciseId: id, exerciseName: id, muscleGroup: 'Chest', sets: [{ setNumber: 1, reps: 5, weightKg: kg, completed: true }] }) as any, a = detectNewPersonalRecords([lift('bench', 60)], [], 'x'); assert.equal(a[0].first, true);
  const b = detectNewPersonalRecords([lift('bench', 70), lift('row', 50)], a, 'x'); assert.deepEqual(b.map((p) => !!p.first), [false, true]); assert.equal(recordsTitle(a), 'Your first number to beat'); assert.equal(recordsTitle(b), 'New personal record! And 1 first number to beat.'); assert.equal(recordsTitle([{}, {}]), '2 new personal records!');
});
test('what a finish screen has shown is not celebrated again', () => {
  const c = { id: 'badge:x' } as Celebration; assert.equal(notYetCelebrated(c), true); markCelebrated(['badge:x']); assert.equal(notYetCelebrated(c), false);
});
test('rewards that are still owed are asked for a few times', async () => {
  const seen: string[] = []; let n = 0;
  await new Promise<void>((res) => { pollRewards(async () => { n += 1; if (n === 1) throw new Error('offline'); return { rewards: n === 2 ? done({ status: 'pending' }) : done() }; }, (r) => { seen.push(r.status); res(); }, res, [1, 1, 1, 1]); }); assert.deepEqual([n, ...seen], [3, 'done']);
  let gaveUp = false; await new Promise<void>((res) => { pollRewards(async () => ({ rewards: null }), () => res(), () => { gaveUp = true; res(); }, [1, 1]); }); assert.equal(gaveUp, true);
  let called = false; const stop = pollRewards(async () => ({ rewards: done() }), () => { called = true; }, () => { called = true; }, [5]); stop(); await new Promise((r) => setTimeout(r, 20)); assert.equal(called, false);
});

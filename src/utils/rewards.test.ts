import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Celebration, RewardSummary } from '../types/engagement.ts';
import { badgeStats, countWorkSets, indexActivity, rewardableWorkouts, type SessionLite } from './engagement.ts';
import { detectNewPersonalRecords } from './fitnessMath.ts';
import { competitionNote, fewSetsWarning, markCelebrated, notYetCelebrated, pollRewards, recordsTitle, rewardNote, rewardView } from './rewards.ts';
import { setUnits } from './units.ts';
import { levelInfo } from './xp.ts';
import { activityAwards } from './xpAwards.ts';

const sess = (id: string, at: string, over: Partial<SessionLite> = {}): SessionLite => ({ id, completedAt: at, durationSec: 1800, totalSets: 4, totalReps: 32, totalVolumeKg: 1000, prCount: 0, exercises: [], ...over });
const NONE = { logged: new Set<string>(), protein: new Set<string>(), calories: new Set<string>(), mobility: [] } as any;
const done = (over: Partial<RewardSummary> = {}): RewardSummary => ({ status: 'done', xpGained: 60, items: [], xpTotal: 60, level: levelInfo(60), levelBefore: 1, levelAfter: 1, badges: [], challengesCompleted: [], note: null, next: null, celebrations: [], ...over });

test('which workouts count: three working sets, and a quick one only on a day without a longer one', () => {
  const ids = (l: SessionLite[]) => rewardableWorkouts(l, 'UTC').map((s) => s.id).join();
  assert.equal(ids([sess('a', '2026-12-20T10:00:00Z', { durationSec: 60 })]), 'a'); assert.equal(ids([sess('a', '2026-12-20T10:00:00Z', { totalSets: 2 })]), ''); assert.equal(ids([sess('a', '2026-12-20T10:00:00Z', { totalSets: 5, workSets: 2 })]), '');
  assert.equal(ids([sess('a', '2026-12-20T10:00:00Z', { durationSec: 60 }), sess('b', '2026-12-20T11:00:00Z', { durationSec: 60 }), sess('c', '2026-12-21T11:00:00Z', { durationSec: 60 })]), 'a,c');
  assert.equal(ids([sess('a', '2026-12-20T10:00:00Z', { durationSec: 60 }), sess('b', '2026-12-20T18:00:00Z')]), 'b', 'the full workout is the one that counts'); assert.equal(ids([sess('a', '2026-12-20T10:00:00Z'), sess('b', '2026-12-20T18:00:00Z')]), 'a,b');
});
test('badges follow that rule; challenges keep the five minutes', () => {
  const quick = [sess('a', '2026-12-20T10:00:00Z', { durationSec: 60 })]; assert.equal(badgeStats(quick, [], 0, 'UTC').workouts, 1); assert.equal(indexActivity(quick, [], 'UTC').workouts.length, 0);
  // Two exercises logged as two quick workouts: one workout, but everything that was lifted.
  const both = badgeStats([...quick, sess('b', '2026-12-20T10:05:00Z', { durationSec: 60, prCount: 1 }), sess('c', '2026-12-20T10:07:00Z', { durationSec: 60, totalSets: 2 })], [], 0, 'UTC'); assert.deepEqual([both.workouts, both.liftedKg, both.prs], [1, 2000, 1]);
});
test('working sets: no warm-ups, nothing unfinished, nothing empty; time and distance count', () => {
  assert.equal(countWorkSets([{ sets: [{ completed: true, reps: 5 }, { completed: true, type: 'warmup', reps: 5 }, { completed: false, reps: 5 }, { completed: true, reps: 0 }, { completed: true, reps: 0, durationSec: 30 }, { completed: true, distanceM: 100 }] }, {}]), 3); assert.equal(countWorkSets(undefined), 0);
});
test('every award knows the session that earned it', () => {
  const a = activityAwards([sess('a', '2026-12-21T10:00:00Z'), sess('a2', '2026-12-21T18:00:00Z', { prCount: 1 }), sess('b', '2026-12-22T10:00:00Z'), sess('c', '2026-12-23T10:00:00Z', { durationSec: 60 })], [{ id: 'run', startedAt: '2026-12-23T07:00:00Z', date: '2026-12-23', durationSec: 1200, verified: true } as any], NONE, 'UTC', '2026-12-23', 7);
  assert.deepEqual(Object.fromEntries(a.map((x) => [x.key, x.sessionId])), { 'workout:2026-12-21': 'a', 'workout:2026-12-22': 'b', 'workout:2026-12-23': 'c', 'pr:2026-12-21': 'a2', 'cardio:2026-12-23': 'run', 'week3:2026-12-21': 'c' });
});
test('a record set in the second quick workout of the day earns its XP', () => {
  const a = activityAwards([sess('a', '2026-12-21T10:00:00Z', { durationSec: 60 }), sess('b', '2026-12-21T10:05:00Z', { durationSec: 60, prCount: 1 })], [], NONE, 'UTC', '2026-12-21', 7); assert.deepEqual(a.map((x) => `${x.key} ${x.sessionId}`), ['workout:2026-12-21 a', 'pr:2026-12-21 b']);
});
test('asked before finishing only when one or two sets would not count', () => {
  assert.equal(fewSetsWarning(0), null); assert.equal(fewSetsWarning(3), null); assert.match(fewSetsWarning(1)!.title, /1 working set\?/); assert.match(fewSetsWarning(2)!.body, /Do 1 more/); assert.match(rewardNote('few_sets', 1), /has 1 working set\./); assert.equal(competitionNote(300), null); assert.match(competitionNote(299)!, /5 minutes/);
});
test('the finish screen: what was earned, where the bar starts, and the level', () => {
  let v = rewardView(done(), { durationSec: 60 })!; assert.equal(v.headline, '+60 XP'); assert.equal(v.from, 0); assert.equal(v.levelUp, null); assert.equal(v.toNext, '40 XP to level 2'); assert.equal(v.notes.length, 1); assert.equal(v.next, null);
  v = rewardView(done({ xpGained: 20, xpTotal: 80, level: levelInfo(80) }), { durationSec: 900 })!; assert.equal(v.from, 0.6); assert.deepEqual(v.notes, []);
  v = rewardView(done({ xpGained: 60, xpTotal: 120, level: levelInfo(120), levelAfter: 2 }))!; assert.match(v.levelUp!, /level 2/); assert.equal(v.from, 0);
  v = rewardView(done({ xpGained: 0, note: 'Because.' }), { durationSec: 60 })!; assert.equal(v.headline, 'No XP this time'); assert.deepEqual(v.notes, ['Because.'], 'one reason is enough'); assert.equal(rewardView(done({ status: 'pending', level: null })), null);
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

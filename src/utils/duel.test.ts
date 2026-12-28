import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DUEL_FORMATS } from '../data/duelFormats.ts';
import { PR_SCORE_CAP, VOLUME_SCORE_CAP, countedSessions, decideWinner, eligibility, scoreDuel, type DuelBaseline, type DuelWindow } from './duel.ts';
import type { SessionLite } from './engagement.ts';

const START = new Date('2027-03-01T08:00:00Z');
const W: DuelWindow = { startDate: '2027-03-01', endDate: '2027-03-07', startedAt: START, tz: 'UTC', now: Date.parse('2027-03-10T00:00:00Z') };
const base: DuelBaseline = { volumePerDay: 1000, baselineWorkouts: 8, plannedPerWeek: 4, experience: 'Beginner', recentWorkouts: 12 };
const sess = (day: string, over: Partial<SessionLite> = {}): SessionLite => ({ completedAt: `${day}T10:00:00Z`, savedAt: `${day}T10:05:00Z`, durationSec: 2400, totalSets: 12, totalReps: 96, totalVolumeKg: 5000, prCount: 0, exercises: [], ...over });
// Sessions in the past relative to "now" are fine for pure tests: countedSessions only rejects completions in the future.

test('formats are described and each states how it stays fair', () => {
  assert.equal(DUEL_FORMATS.length, 4);
  for (const f of DUEL_FORMATS) assert.ok(f.scoring.length > 30 && f.fairness.length > 20 && f.requires.length > 3);
});

test('only real workouts inside the window, saved by the server in time, count', () => {
  const good = sess('2027-03-02');
  const tooShort = sess('2027-03-03', { durationSec: 60 });
  const fewSets = sess('2027-03-03', { totalSets: 1 });
  const before = sess('2027-02-28');
  const after = sess('2027-03-09');
  const noSavedAt = sess('2027-03-04', { savedAt: undefined });
  const backfilled = sess('2027-03-02', { completedAt: '2027-03-02T09:00:00Z', savedAt: '2027-03-06T09:00:00Z' }); // logged days later
  const savedBeforeStart = sess('2027-03-01', { completedAt: '2027-03-01T06:00:00Z', savedAt: '2027-03-01T06:05:00Z' });
  const offlineSync = sess('2027-03-05', { completedAt: '2027-03-05T09:00:00Z', savedAt: '2027-03-05T20:00:00Z' }); // phone was offline for hours
  const kept = countedSessions([good, tooShort, fewSets, before, after, noSavedAt, backfilled, savedBeforeStart, offlineSync], W);
  assert.deepEqual(kept.map((s) => s.completedAt), [good.completedAt, offlineSync.completedAt]);
});

test('most workouts counts a day once however many sessions are logged', () => {
  const s = scoreDuel('workouts', [sess('2027-03-02'), sess('2027-03-02', { completedAt: '2027-03-02T18:00:00Z', savedAt: '2027-03-02T18:05:00Z' }), sess('2027-03-04')], W, base, 7);
  assert.equal(s.score, 2);
  assert.equal(s.sessions, 3, 'all three sessions are real, but only two days count');
});

test('stick to your plan is measured against your own plan and capped at 100%', () => {
  const four = ['02', '03', '04', '05'].map((d) => sess(`2027-03-${d}`));
  assert.equal(scoreDuel('schedule', four, W, { ...base, plannedPerWeek: 4 }, 7).score, 100);
  assert.equal(scoreDuel('schedule', four.slice(0, 2), W, { ...base, plannedPerWeek: 4 }, 7).score, 50);
  // Someone with a lighter plan scores the same share for the same effort ratio.
  assert.equal(scoreDuel('schedule', four.slice(0, 1), W, { ...base, plannedPerWeek: 2 }, 7).score, 50);
  assert.equal(scoreDuel('schedule', [...four, sess('2027-03-06'), sess('2027-03-07')], W, { ...base, plannedPerWeek: 3 }, 7).score, 100, 'training more than planned does not exceed 100');
});

test('beat your usual compares with your own history and stops at the cap', () => {
  const week = ['02', '03', '04'].map((d) => sess(`2027-03-${d}`, { totalVolumeKg: 3500 }));
  assert.equal(scoreDuel('volume', week, W, { ...base, volumePerDay: 1500 }, 7).score, 100); // 10500 vs 1500*7
  const small = scoreDuel('volume', week, W, { ...base, volumePerDay: 500 }, 7).score; // 10500 vs 3500
  assert.equal(small, VOLUME_SCORE_CAP);
  assert.ok(scoreDuel('volume', [], W, base, 7).score === 0);
  // A lighter lifter who beats their own normal outscores a heavier lifter who only matches theirs.
  const light = scoreDuel('volume', week, W, { ...base, volumePerDay: 1000 }, 7).score; // 150
  const heavy = scoreDuel('volume', week, W, { ...base, volumePerDay: 1500 }, 7).score; // 100
  assert.ok(light > heavy);
});

test('personal records are capped', () => {
  const s = scoreDuel('prs', [sess('2027-03-02', { prCount: 4 }), sess('2027-03-04', { prCount: 4 })], W, base, 7);
  assert.equal(s.score, PR_SCORE_CAP);
});

test('winner: needs real activity, near-equal is a draw', () => {
  const sc = (score: number, sessions: number) => ({ score, sessions, workoutDays: sessions, detail: '' });
  assert.deepEqual(decideWinner({ id: 'a', score: sc(0, 0) }, { id: 'b', score: sc(0, 0) }), { winnerId: null, reason: 'no-activity' });
  assert.deepEqual(decideWinner({ id: 'a', score: sc(3, 3) }, { id: 'b', score: sc(3, 3) }), { winnerId: null, reason: 'draw' });
  assert.deepEqual(decideWinner({ id: 'a', score: sc(100, 4) }, { id: 'b', score: sc(99.8, 4) }), { winnerId: null, reason: 'draw' });
  assert.deepEqual(decideWinner({ id: 'a', score: sc(4, 4) }, { id: 'b', score: sc(2, 2) }), { winnerId: 'a', reason: 'win' });
  assert.equal(decideWinner({ id: 'a', score: sc(2, 2) }, { id: 'b', score: sc(5, 0) }).winnerId, null, 'a score with no real workout cannot win');
});

test('eligibility explains itself', () => {
  assert.equal(eligibility('workouts', { ...base, baselineWorkouts: 0, recentWorkouts: 0 }).ok, true);
  const v = eligibility('volume', { ...base, baselineWorkouts: 1 });
  assert.ok(!v.ok && /3 logged workouts/.test(v.reason));
  assert.ok(!eligibility('volume', base, { ...base, baselineWorkouts: 2 }).ok);
  const p = eligibility('prs', base, { ...base, experience: 'Advanced' });
  assert.ok(!p.ok && /same experience/.test(p.reason));
  assert.equal(eligibility('prs', base, { ...base }).ok, true);
  assert.ok(!eligibility('prs', { ...base, recentWorkouts: 1 }).ok);
});

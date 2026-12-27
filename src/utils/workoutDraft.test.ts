import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addRest, clearDraft, completeSet, draftKey, draftProgress, elapsedSec, endRest, loadDraft, markNextSetStarted, newTimers,
  pauseTimers, restRemainingSec, resumeTimers, saveDraft, startRest, timersOnResume, validateDraft,
  type StorageLike, type WorkoutDraft,
} from './workoutDraft.ts';

const memStorage = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

const draft = (userId = 'u1'): WorkoutDraft => ({
  version: 1,
  userId,
  savedAt: 1000,
  plan: { id: 'p1', title: 'Push', exercises: [] } as never,
  exIndex: 1,
  notes: 'felt good',
  exercises: [{
    key: 'ex-1', restSec: 90, exerciseId: 'bench', exerciseName: 'Bench', muscleGroup: 'Chest',
    sets: [{ setNumber: 1, type: 'normal', reps: 8, weightKg: 60, completed: true, rir: 2, tempo: '3-1-1-0' }],
  }],
  timers: newTimers(500),
});

test('save / load round trip, keyed per user', () => {
  const st = memStorage();
  assert.equal(saveDraft(st, draft('u1')), true);
  assert.ok(st.data.has(draftKey('u1')));
  assert.deepEqual(loadDraft(st, 'u1')?.exercises[0].sets[0], draft().exercises[0].sets[0]);
  assert.equal(loadDraft(st, 'u2'), null);
  assert.equal(loadDraft(st, undefined), null);
  assert.deepEqual(draftProgress(loadDraft(st, 'u1')!), { completedSets: 1, totalSets: 1 });
  clearDraft(st, 'u1');
  assert.equal(loadDraft(st, 'u1'), null);
});

test('corrupt, wrong-version and foreign-user drafts are ignored', () => {
  const st = memStorage();
  st.setItem(draftKey('u1'), '{nope');
  assert.equal(loadDraft(st, 'u1'), null);
  st.setItem(draftKey('u1'), JSON.stringify({ ...draft(), version: 99 }));
  assert.equal(loadDraft(st, 'u1'), null);
  st.setItem(draftKey('u1'), JSON.stringify(draft('someone-else')));
  assert.equal(loadDraft(st, 'u1'), null);
  assert.equal(validateDraft({ ...draft(), exercises: [] }, 'u1'), null);
  const bad = draft(); (bad.exercises[0].sets[0] as { reps: unknown }).reps = 'x';
  assert.equal(validateDraft(JSON.parse(JSON.stringify(bad)), 'u1'), null);
});

test('storage that throws never throws out', () => {
  const boom: StorageLike = { getItem() { throw new Error('x'); }, setItem() { throw new Error('quota'); }, removeItem() { throw new Error('x'); } };
  assert.equal(saveDraft(boom, draft()), false);
  assert.equal(loadDraft(boom, 'u1'), null);
  assert.doesNotThrow(() => clearDraft(boom, 'u1'));
  assert.equal(saveDraft(null, draft()), false);
});

test('elapsed time is timestamp based and survives pause', () => {
  let t = newTimers(10_000);
  assert.equal(elapsedSec(t, 10_000 + 65_000), 65);
  t = pauseTimers(t, 40_000);
  assert.equal(elapsedSec(t, 400_000), 30); // frozen while paused
  t = resumeTimers(t, 100_000);
  assert.equal(t.pausedTotalMs, 60_000);
  assert.equal(elapsedSec(t, 130_000), 60);
  assert.equal(pauseTimers(pauseTimers(t, 1), 2).pausedAtMs, 1);
});

test('rest countdown is wall-clock, freezes on pause, +15s works', () => {
  let t = startRest(newTimers(0), 1000, 90);
  assert.equal(restRemainingSec(t, 1000), 90);
  assert.equal(restRemainingSec(t, 61_000), 30);
  assert.equal(restRemainingSec(t, 500_000), 0);
  t = addRest(t, 61_000, 15);
  assert.equal(restRemainingSec(t, 61_000), 45);
  t = pauseTimers(t, 61_000);
  assert.equal(restRemainingSec(t, 9_000_000), 45);
  t = resumeTimers(t, 100_000);
  assert.equal(restRemainingSec(t, 100_000), 45);
  assert.equal(restRemainingSec(addRest(newTimers(0), 5000, 15), 5000), 15);
});

test('actual rest: recorded on the next completed set', () => {
  let t = newTimers(0);
  let r = completeSet(t, 10_000, 90);
  assert.equal(r.actualRestSec, undefined); // first set: no rest before it
  t = r.timers;
  r = completeSet(t, 10_000 + 125_000, 90);
  assert.equal(r.actualRestSec, 125);
  assert.equal(r.timers.lastSetDoneAtMs, 135_000);
});

test('actual rest ends when the next set is started or rest skipped', () => {
  let t = completeSet(newTimers(0), 0, 90).timers;
  t = markNextSetStarted(t, 70_000);
  assert.equal(completeSet(t, 100_000, 90).actualRestSec, 70);
  let s = completeSet(newTimers(0), 0, 90).timers;
  s = endRest(s, 45_000);
  assert.equal(s.restEndsAtMs, null);
  assert.equal(completeSet(s, 80_000, 90).actualRestSec, 45);
  // first end wins
  assert.equal(markNextSetStarted(s, 60_000).restEndedAtMs, 45_000);
});

test('very long gaps are not recorded as rest', () => {
  const t = completeSet(newTimers(0), 0, 0).timers;
  assert.equal(t.restEndsAtMs, null);
  assert.equal(completeSet(t, 31 * 60_000, 0).actualRestSec, undefined);
  assert.equal(completeSet(t, 30 * 60_000, 0).actualRestSec, 1800);
});

test('resume: quick reload keeps running, long gap pauses at last save', () => {
  const t = newTimers(0);
  assert.equal(timersOnResume(t, 100_000, 130_000).pausedAtMs, null);
  const paused = timersOnResume(t, 100_000, 100_000 + 10 * 60_000);
  assert.equal(paused.pausedAtMs, 100_000);
  assert.equal(elapsedSec(paused, 100_000 + 10 * 60_000), 100);
});

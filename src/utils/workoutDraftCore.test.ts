import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENT_ID_RE, DRAFT_VERSION, NO_REST, actualRestSince, addRest, buildWorkoutBody, draftKey, elapsedSec, hasWorkingSet, localSummary,
  makeClientId, normalizeTempo, parseDraft, parseRir, pauseRest, pauseTimer, restLeftSec, resumeRest, resumeTimer, serializeDraft,
  startRest, type DraftItem, type TimerState, type WorkoutDraft,
} from './workoutDraftCore.ts';
import type { WorkoutPlan } from '../types/repwise.ts';

const item = (over: Partial<DraftItem['sets'][number]> = {}): DraftItem => ({
  key: 'ex1', restSec: 90, exerciseId: 'bench', exerciseName: 'Bench', muscleGroup: 'Chest',
  sets: [{ setNumber: 1, reps: 8, weightKg: 60, completed: true, type: 'normal', ...over }],
});
const plan = { id: 'p1', title: 'Push', exercises: [] } as unknown as WorkoutPlan;
const draft = (): WorkoutDraft => ({
  v: DRAFT_VERSION, userId: 'u1', planId: 'p1', plan, startedAt: 1, savedAt: 2, items: [item()], exIndex: 0, notes: 'n',
  timer: { baseSec: 10, runningSince: 1000 }, rest: NO_REST, lastSetDoneAt: null, detailsOpen: [],
});

test('timer is a Date.now delta: pause freezes, resume continues, restart keeps time', () => {
  let t: TimerState = { baseSec: 0, runningSince: 1_000 };
  assert.equal(elapsedSec(t, 11_000), 10);
  t = pauseTimer(t, 11_000);
  assert.equal(elapsedSec(t, 999_999), 10);
  t = resumeTimer(t, 50_000);
  assert.equal(elapsedSec(t, 55_500), 15);
  assert.equal(elapsedSec({ baseSec: 5, runningSince: 100 }, 50), 5); // clock went back: never negative
});

test('rest timer: countdown, +15s, pause and resume', () => {
  let r = startRest(90, 0);
  assert.equal(restLeftSec(r, 30_000), 60);
  r = addRest(r, 15, 30_000);
  assert.equal(restLeftSec(r, 30_000), 75);
  r = pauseRest(r, 30_000);
  assert.equal(restLeftSec(r, 500_000), 75);
  r = resumeRest(r, 500_000);
  assert.equal(restLeftSec(r, 510_000), 65);
  assert.equal(restLeftSec(r, 9_999_999), 0);
});

test('actualRestSince', () => {
  assert.equal(actualRestSince(null, 5000), undefined);
  assert.equal(actualRestSince(1000, 91_400), 90);
  assert.equal(actualRestSince(0, 1_801_000), undefined);
  assert.equal(actualRestSince(5000, 1000), undefined);
});

test('tempo normalisation', () => {
  assert.deepEqual(normalizeTempo('3-1-1-0'), { ok: true, value: '3-1-1-0' });
  assert.deepEqual(normalizeTempo('3110'), { ok: true, value: '3-1-1-0' });
  assert.deepEqual(normalizeTempo('3 1 x 0'), { ok: true, value: '3-1-X-0' });
  assert.deepEqual(normalizeTempo(' '), { ok: true });
  assert.equal(normalizeTempo('3-1-1').ok, false);
  assert.equal(normalizeTempo('10-1-1-0').ok, false);
  assert.equal(normalizeTempo('a-b-c-d').ok, false);
});

test('parseRir', () => {
  assert.equal(parseRir('2'), 2);
  assert.equal(parseRir('0'), 0);
  assert.equal(parseRir(''), undefined);
  assert.equal(parseRir('11'), undefined);
  assert.equal(parseRir('-1'), undefined);
});

test('clientId matches the server pattern and differs between calls', () => {
  const a = makeClientId();
  assert.match(a, CLIENT_ID_RE);
  assert.notEqual(a, makeClientId(Date.now() + 1));
  assert.match(makeClientId(0, () => 0), CLIENT_ID_RE);
});

test('buildWorkoutBody includes new set detail and drops junk', () => {
  const items = [item({ rpe: 8, rir: 2, tempo: '3110', actualRestSec: 88, type: 'restpause' })];
  const { body, errors } = buildWorkoutBody({ planId: 'p1', title: 'Push', items, notes: '', durationSec: 5, clientId: 'rw-abcdefgh', completedAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(errors.length, 0);
  assert.equal(body.durationSec, 60);
  const s = (body.exercises as Array<{ sets: Array<Record<string, unknown>> }>)[0].sets[0];
  assert.deepEqual(
    { type: s.type, rpe: s.rpe, rir: s.rir, tempo: s.tempo, actualRestSec: s.actualRestSec },
    { type: 'restpause', rpe: 8, rir: 2, tempo: '3-1-1-0', actualRestSec: 88 },
  );
  assert.equal((body.exercises as Array<Record<string, unknown>>)[0].key, undefined);
  assert.equal(body.clientId, 'rw-abcdefgh');
});

test('buildWorkoutBody reports bad tempo and omits empty details', () => {
  const bad = buildWorkoutBody({ planId: 'p', title: 't', items: [item({ tempo: '3-1' })], notes: '', durationSec: 100, clientId: 'rw-abcdefgh', completedAt: 'x' });
  assert.equal(bad.errors.length, 1);
  const ok = buildWorkoutBody({ planId: 'p', title: 't', items: [item({ rpe: 0 })], notes: '', durationSec: 100, clientId: 'rw-abcdefgh', completedAt: 'x' });
  const s = (ok.body.exercises as Array<{ sets: Array<Record<string, unknown>> }>)[0].sets[0];
  assert.equal('rpe' in s, false);
  assert.equal('rir' in s, false);
  assert.equal('tempo' in s, false);
});

test('hasWorkingSet / localSummary ignore warm-ups', () => {
  assert.equal(hasWorkingSet([item({ type: 'warmup' })]), false);
  assert.equal(hasWorkingSet([item()]), true);
  assert.deepEqual(localSummary([item(), item({ type: 'warmup' })]), { sets: 1, reps: 8, volumeKg: 480 });
});

test('draft round-trips and is scoped by user and version', () => {
  const d = draft();
  const back = parseDraft(serializeDraft(d), 'u1');
  assert.equal(back?.planId, 'p1');
  assert.equal(back?.items[0].sets[0].weightKg, 60);
  assert.equal(parseDraft(serializeDraft(d), 'someone-else'), null);
  assert.equal(parseDraft(JSON.stringify({ ...d, v: 99 }), 'u1'), null);
  assert.equal(parseDraft('{oops', 'u1'), null);
  assert.equal(parseDraft(null, 'u1'), null);
  assert.equal(parseDraft(JSON.stringify({ ...d, items: [] }), 'u1'), null);
  assert.notEqual(draftKey('a'), draftKey('b'));
});

import { settleRestored } from './workoutDraftCore.ts';
test('settleRestored freezes a stale running clock at the save time', () => {
  const d = { ...draft(), savedAt: 61_000, timer: { baseSec: 10, runningSince: 1_000 }, rest: startRest(120, 1_000) };
  const s = settleRestored(d, 61_000 + 3 * 3600_000);
  assert.equal(s.timer.runningSince, null);
  assert.equal(elapsedSec(s.timer, 999_999_999), 70);
  assert.equal(restLeftSec(s.rest, 999_999_999), 60);
  const fresh = settleRestored(d, 61_000 + 60_000);
  assert.equal(fresh.timer.runningSince, 1_000);
});

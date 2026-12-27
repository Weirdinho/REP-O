import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlanBody, buildWorkoutPayload, circuitReducer, circuitSessionLabel, completedRounds, createRunnerState,
  doneCount, estimateCircuitSeconds, moveItem, stationFromPlanned, upNext, validateCircuitDraft,
  type RunnerAction, type RunnerState, type Station,
} from './circuitLogic.ts';

const st = (over: Partial<Station> = {}): Station => ({
  exerciseId: 'e1', name: 'Squat', mode: 'reps', targetReps: 10, durationSec: 0, distanceM: 0, weightKg: 0, ...over,
});
const stations: Station[] = [
  st({ exerciseId: 'a', name: 'Burpee', targetReps: 10 }),
  st({ exerciseId: 'b', name: 'Plank', mode: 'time', durationSec: 5 }),
  st({ exerciseId: 'c', name: 'Run', mode: 'distance', distanceM: 200 }),
];
const cfg = { rounds: 2, restBetweenExercisesSec: 3, restBetweenRoundsSec: 4, intensity: 'hard' as const };
const run = (s: RunnerState, ...actions: RunnerAction[]) => actions.reduce(circuitReducer, s);
const started = () => run(createRunnerState(stations, cfg), { type: 'start' });

test('estimate: reps 3s each, timed seconds, rests between exercises and rounds', () => {
  const two = [st({ targetReps: 10 }), st({ mode: 'time', durationSec: 30 })];
  // work 30+30=60, +rest 15 between = 75 per round, x3 = 225, + 2 round rests of 60
  assert.equal(estimateCircuitSeconds(two, { rounds: 3, restBetweenExercisesSec: 15, restBetweenRoundsSec: 60 }), 345);
  assert.equal(estimateCircuitSeconds([], { rounds: 3, restBetweenExercisesSec: 15, restBetweenRoundsSec: 60 }), 0);
});

test('start moves ready to work on first station', () => {
  const s = createRunnerState(stations, cfg);
  assert.equal(s.phase, 'ready');
  const w = circuitReducer(s, { type: 'start' });
  assert.equal(w.phase, 'work');
  assert.deepEqual([w.round, w.index], [1, 0]);
});

test('done on a rep station records reps and goes to exercise rest, which counts down to the next station', () => {
  let s = run(started(), { type: 'done', reps: 8, weightKg: 12.5 });
  assert.equal(s.phase, 'rest');
  assert.equal(s.restKind, 'exercise');
  assert.equal(s.remaining, 3);
  assert.deepEqual(s.results['1:0'], { status: 'done', reps: 8, weightKg: 12.5 });
  s = run(s, { type: 'tick', seconds: 3 });
  assert.equal(s.phase, 'work');
  assert.equal(s.index, 1);
  assert.equal(s.remaining, 5);
});

test('timed station auto-advances when its countdown ends and logs the full duration', () => {
  let s = run(started(), { type: 'done' }, { type: 'skipRest' });
  assert.equal(s.index, 1);
  s = run(s, { type: 'tick', seconds: 4 });
  assert.equal(s.phase, 'work');
  assert.equal(s.remaining, 1);
  s = run(s, { type: 'tick' });
  assert.equal(s.phase, 'rest');
  assert.equal(s.results['1:1'].durationSec, 5);
  assert.equal(s.results['1:1'].status, 'done');
});

test('finishing a timed station early logs elapsed seconds', () => {
  let s = run(started(), { type: 'skip' }, { type: 'skipRest' }, { type: 'tick', seconds: 2 }, { type: 'done' });
  assert.equal(s.results['1:1'].durationSec, 2);
});

test('skip logs a skipped slot and does not count as done', () => {
  const s = run(started(), { type: 'skip' });
  assert.equal(s.results['1:0'].status, 'skipped');
  assert.equal(doneCount(s), 0);
});

test('paused ticks do nothing and active time only counts unpaused seconds', () => {
  let s = run(started(), { type: 'tick', seconds: 2 }, { type: 'pause' }, { type: 'tick', seconds: 10 });
  assert.equal(s.activeSec, 2);
  s = run(s, { type: 'resume' }, { type: 'tick' });
  assert.equal(s.activeSec, 3);
});

test('repeat restarts the current timed station and, in rest, the one just finished', () => {
  let s = run(started(), { type: 'skip' }, { type: 'skipRest' }, { type: 'tick', seconds: 3 });
  assert.equal(s.remaining, 2);
  s = run(s, { type: 'repeat' });
  assert.equal(s.remaining, 5);
  assert.equal(s.index, 1);
  s = run(s, { type: 'done' }, { type: 'repeat' });
  assert.equal(s.phase, 'work');
  assert.equal(s.index, 1);
  assert.equal(s.results['1:1'], undefined);
});

test('rest can be extended and skipped', () => {
  let s = run(started(), { type: 'done' }, { type: 'addRest', seconds: 15 });
  assert.equal(s.remaining, 18);
  s = run(s, { type: 'skipRest' });
  assert.equal(s.phase, 'work');
  assert.equal(s.index, 1);
});

test('full run: rounds advance with round rest, and finishing counts completed rounds', () => {
  let s = started();
  for (let r = 1; r <= 2; r++) {
    s = run(s, { type: 'done' }, { type: 'skipRest' }, { type: 'done' }, { type: 'skipRest' }, { type: 'done' });
    if (r === 1) {
      assert.equal(s.phase, 'rest');
      assert.equal(s.restKind, 'round');
      assert.equal(s.remaining, 4);
      assert.deepEqual(upNext(s), { round: 2, indices: [0, 1, 2] });
      s = run(s, { type: 'skipRest' });
      assert.deepEqual([s.round, s.index], [2, 0]);
    }
  }
  assert.equal(s.phase, 'finished');
  assert.equal(completedRounds(s), 2);
  assert.equal(doneCount(s), 6);
});

test('skipped station means the round is not completed', () => {
  const s = run(started(), { type: 'skip' }, { type: 'skipRest' }, { type: 'done' }, { type: 'skipRest' }, { type: 'done' });
  assert.equal(completedRounds(s), 0);
  assert.equal(doneCount(s), 2);
});

test('nextRound skips the remaining stations of this round and moves to the round rest', () => {
  let s = run(started(), { type: 'done' }, { type: 'skipRest' }, { type: 'nextRound' });
  assert.equal(s.phase, 'rest');
  assert.equal(s.restKind, 'round');
  assert.equal(s.results['1:1'].status, 'skipped');
  assert.equal(s.results['1:2'].status, 'skipped');
  s = run(s, { type: 'skipRest' });
  assert.deepEqual([s.round, s.index, s.phase], [2, 0, 'work']);
});

test('nextRound in the last round finishes', () => {
  const s = run(started(), { type: 'nextRound' }, { type: 'skipRest' }, { type: 'nextRound' });
  assert.equal(s.phase, 'finished');
});

test('zero rest values go straight to the next station / round', () => {
  const s0 = run(createRunnerState(stations, { ...cfg, restBetweenExercisesSec: 0, restBetweenRoundsSec: 0 }), { type: 'start' });
  let s = run(s0, { type: 'done' });
  assert.equal(s.phase, 'work');
  assert.equal(s.index, 1);
  s = run(s, { type: 'done' }, { type: 'done' });
  assert.deepEqual([s.round, s.index, s.phase], [2, 0, 'work']);
});

test('finish early keeps what was done', () => {
  const s = run(started(), { type: 'done' }, { type: 'finish' });
  assert.equal(s.phase, 'finished');
  assert.equal(doneCount(s), 1);
  assert.equal(completedRounds(s), 0);
});

test('payload: one set per attempted round, skipped completed:false, timed/distance fields, round counts', () => {
  const s = run(
    started(),
    { type: 'done', reps: 9, weightKg: 5 }, { type: 'skipRest' },
    { type: 'tick', seconds: 5 }, { type: 'skipRest' },
    { type: 'done', distanceM: 180 }, { type: 'skipRest' },
    { type: 'skip' }, { type: 'finish' },
    { type: 'tick', seconds: 3 }
  );
  const p = buildWorkoutPayload(s, { planId: 'p1', title: 'Blast', muscleGroupOf: () => 'Full Body' });
  assert.equal(p.kind, 'circuit');
  assert.equal(p.planId, 'p1');
  assert.deepEqual(p.circuit, { plannedRounds: 2, completedRounds: 1, intensity: 'hard' });
  assert.equal(p.exercises.length, 3);
  const [burpee, plank, run_] = p.exercises;
  assert.deepEqual(burpee.sets, [
    { setNumber: 1, round: 1, type: 'normal', reps: 9, weightKg: 5, completed: true },
    { setNumber: 2, round: 2, type: 'normal', reps: 0, weightKg: 0, completed: false },
  ]);
  assert.equal(plank.sets[0].durationSec, 5);
  assert.equal(plank.sets[0].reps, 0);
  assert.equal(run_.sets[0].distanceM, 180);
  assert.equal(p.durationSec, 60);
});

test('payload: skipped station keeps a completed:false set and zero done means nothing to save', () => {
  const s = run(started(), { type: 'skip' }, { type: 'finish' });
  const p = buildWorkoutPayload(s, { title: 'x' });
  assert.equal(p.exercises[0].sets[0].completed, false);
  assert.equal(doneCount(s), 0);
});

test('stationFromPlanned reads timed, distance and rep stations', () => {
  const base = { exerciseId: 'x', exerciseName: 'X', targetMuscles: ['Abs & Core' as const], sets: 3, restSec: 15 };
  assert.equal(stationFromPlanned({ ...base, reps: '30s', durationSec: 30 }).mode, 'time');
  assert.equal(stationFromPlanned({ ...base, reps: '200m', distanceM: 200 }).mode, 'distance');
  const r = stationFromPlanned({ ...base, reps: '8-12', suggestedWeightKg: 10 });
  assert.deepEqual([r.mode, r.targetReps, r.weightKg], ['reps', 8, 10]);
});

test('buildPlanBody matches the API contract', () => {
  const body = buildPlanBody({
    title: ' Blast ',
    stations: stations.map((s) => ({ ...s, weightKg: s.exerciseId === 'a' ? 10 : 0 })),
    circuit: { rounds: 2, restBetweenExercisesSec: 3, restBetweenRoundsSec: 4, intensity: 'easy' },
    scheduledDays: ['Mon'],
  });
  assert.equal(body.title, 'Blast');
  assert.equal(body.kind, 'circuit');
  assert.equal(body.exercises[1].durationSec, 5);
  assert.equal(body.exercises[1].reps, '5s');
  assert.equal(body.exercises[2].distanceM, 200);
  assert.equal(body.exercises[0].suggestedWeightKg, 10);
  assert.equal(body.exercises[0].durationSec, undefined);
  assert.ok(body.durationMin >= 5);
});

test('validateCircuitDraft', () => {
  assert.match(validateCircuitDraft({ title: '', stations, rounds: 3 }) ?? '', /name/);
  assert.match(validateCircuitDraft({ title: 'a', stations: [stations[0]], rounds: 3 }) ?? '', /at least 2/);
  assert.equal(validateCircuitDraft({ title: 'a', stations, rounds: 3 }), null);
  assert.match(validateCircuitDraft({ title: 'a', stations, rounds: 21 }) ?? '', /Rounds/);
});

test('moveItem and circuitSessionLabel', () => {
  assert.deepEqual(moveItem([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 0, -1), [1, 2, 3]);
  assert.equal(circuitSessionLabel({ kind: 'strength' }), null);
  assert.equal(circuitSessionLabel({ kind: 'circuit', circuit: { plannedRounds: 4, completedRounds: 3 } }), 'Circuit · 3 rounds');
  assert.equal(circuitSessionLabel({ kind: 'circuit', circuit: { plannedRounds: 4, completedRounds: 1 } }), 'Circuit · 1 round');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlannedExercise } from '../types/repwise.ts';
import { readEntry, showEntry, stepEntry } from './numberEntry.ts';
import { bodyOnly, firstNumber, guideText, isTimed, openingWeight, planMinutes, planName, plannedSets, readPlanDraft, repsText, repsUnit, resizeRows, setsLine, setsProblem, weightsLine, withSets } from './setPlan.ts';
import { buildWorkoutBody, missingInSet, type DraftItem } from './workoutDraftCore.ts';
import { validateDraft } from './workoutDraft.ts';
import { setUnits } from './units.ts';

const REPS = { max: 999, integer: true }, KG = { max: 1000 };
const ex = (o: Partial<PlannedExercise> = {}): PlannedExercise => ({ exerciseId: 'bench', exerciseName: 'Bench Press', targetMuscles: ['Chest', 'Triceps'], sets: 3, reps: '8-12', restSec: 90, ...o });

/** Presses Backspace until the box is empty, saving after every key like the real boxes do. */
const erase = (text: string, rule: { max: number; integer?: boolean }) => { const saved: Array<number | undefined> = []; for (let t = text; t; ) { t = t.slice(0, -1); saved.push(readEntry(t, rule)!.value); } return saved; };

test('erasing a number ends empty, not at 1', () => {
  assert.deepEqual(erase('100', KG), [10, 1, undefined]);
  assert.deepEqual(erase('12', REPS), [1, undefined]);
  assert.equal(showEntry(erase('12', REPS).at(-1)), '');
});

test('empty, zero and a number are three different answers', () => {
  assert.deepEqual(readEntry('', KG), { text: '', value: undefined });
  assert.deepEqual(readEntry('0', KG), { text: '0', value: 0 });
  assert.equal(showEntry(0), '0');
  assert.equal(showEntry(undefined), ''); assert.equal(showEntry(null), ''); assert.equal(showEntry(NaN), '');
});

test('decimals work with a point or a comma and half-typed numbers are kept', () => {
  assert.equal(readEntry('62,5', KG)?.value, 62.5); assert.equal(readEntry('62.', KG)?.text, '62.'); assert.equal(readEntry('.5', KG)?.value, 0.5); assert.equal(readEntry('.', KG)?.value, undefined);
  for (const bad of ['-5', '1e3', 'abc', '1.234', '1001', '5 0']) assert.equal(readEntry(bad, KG), null, bad);
  assert.equal(readEntry('7.5', REPS), null); assert.equal(readEntry('1000', REPS), null);
  assert.equal(readEntry('0', { max: 10, min: 1 }), null, 'RPE has no 0, and it must not become 1');
});

test('the − and + buttons: + on an empty box starts from a real value, − leaves it empty', () => {
  assert.equal(stepEntry(undefined, 1, { step: 1, max: 999, from: 8 }), 8); assert.equal(stepEntry(undefined, -1, { step: 1, max: 999, from: 8 }), undefined); assert.equal(stepEntry(undefined, -1, { step: 2.5, max: 999, floor: 0 }), 0);
  assert.equal(stepEntry(60, 1, { step: 2.5, max: 1000 }), 62.5); assert.equal(stepEntry(1, -1, { step: 2.5, max: 1000 }), 0); assert.equal(stepEntry(0, -1, { step: 1, max: 9 }), 0); assert.equal(stepEntry(0.1, 1, { step: 0.2, max: 9 }), 0.3);
});

test('three sets make three entries that can be changed one by one', () => {
  let rows = resizeRows(plannedSets(ex({ sets: 1, reps: '10', suggestedWeightKg: 60 })), 3, (l) => ({ ...l }));
  assert.deepEqual(rows, [{ reps: 10, weightKg: 60 }, { reps: 10, weightKg: 60 }, { reps: 10, weightKg: 60 }]);
  rows = rows.map((r, i) => (i === 2 ? { reps: 6, weightKg: 70 } : r));
  assert.deepEqual(rows[0], { reps: 10, weightKg: 60 }); assert.deepEqual(rows[2], { reps: 6, weightKg: 70 });
  assert.deepEqual(resizeRows(rows, 4, (l) => ({ ...l }))[3], { reps: 6, weightKg: 70 }); assert.equal(resizeRows(rows, 2, (l) => ({ ...l })).length, 2); assert.equal(resizeRows(rows, 99, (l) => ({ ...l })).length, 20);
});

test('a plan keeps what was typed for each set, with the older fields derived from it', () => {
  const p = withSets(ex(), [{ reps: 12, weightKg: 50 }, { reps: 10, weightKg: 52.5 }, { reps: 8, weightKg: 0 }]);
  assert.equal(p.sets, 3); assert.equal(p.reps, '12, 10, 8'); assert.equal(p.suggestedWeightKg, 50);
  assert.deepEqual(plannedSets(p), p.setTargets); assert.equal(setsLine(p), '3 sets: 12, 10, 8'); assert.equal(weightsLine(p), '50, 52.5, 0 kg');
  assert.equal(repsText([{ reps: 5 }, { reps: 5 }]), '5'); assert.equal(repsText([{ reps: 5 }, {}]), undefined);
  assert.equal(repsText(Array.from({ length: 20 }, (_, i) => ({ reps: 10 + i }))), '10-29');
});

test('an empty set stays empty and the range is the guide, never a made-up number', () => {
  const p = withSets(ex(), [{ reps: 12 }, {}, {}]); assert.equal(p.reps, '8-12'); assert.deepEqual(plannedSets(p), [{ reps: 12 }, {}, {}]);
  const full = withSets(ex(), [{ reps: 5 }, { reps: 5 }, { reps: 5 }]); assert.equal(full.reps, '5');
  const cleared = withSets(full, [{}, {}, {}], '8-12'); assert.equal(cleared.reps, '8-12'); assert.deepEqual(plannedSets(cleared), [{}, {}, {}]); assert.equal('suggestedWeightKg' in cleared, false);
  const old = withSets(ex({ reps: '10' }), [{}, {}, {}], '10'); assert.deepEqual(plannedSets(old), [{}, {}, {}], 'a cleared 10 does not come back');
});

test('words after the number stay: seconds and "per side"', () => {
  assert.equal(repsUnit('45 sec'), 'sec'); assert.equal(repsUnit('8-12'), ''); assert.equal(repsUnit('6-8 per side'), 'per side'); assert.equal(repsUnit('AMRAP'), ''); assert.equal(isTimed('45 sec'), true); assert.equal(isTimed('30s'), true); assert.equal(isTimed('10 per side'), false);
  const plank = withSets(ex({ reps: '45 sec' }), [{ reps: 30 }, { reps: 45 }, { reps: 60 }], '45 sec'); assert.equal(plank.reps, '30, 45, 60 sec'); assert.deepEqual(plannedSets(ex({ sets: 2, reps: '45 sec' })), [{ reps: 45 }, { reps: 45 }]);
  assert.equal(withSets(ex({ reps: '6-8 per side' }), [{ reps: 8 }, { reps: 8 }]).reps, '8 per side'); assert.equal(guideText('6 – 8 per side'), '6-8'); assert.equal(guideText('AMRAP'), '');
});

test('taking sets away and back again brings their numbers back', () => {
  const three = [{ reps: 12 }, { reps: 10 }, { reps: 8 }], copy = (l?: { reps?: number }) => ({ ...l });
  const one = resizeRows(three, 1, copy); assert.deepEqual(one, [{ reps: 12 }]); assert.deepEqual(resizeRows(one, 3, copy, three), three); assert.deepEqual(resizeRows(one, 4, copy, three)[3], { reps: 8 });
});

test('plans from the generator and older plans open as they are', () => {
  assert.deepEqual(plannedSets(ex({ sets: 2, suggestedWeightKg: 40 })), [{ weightKg: 40 }, { weightKg: 40 }]);
  assert.deepEqual(plannedSets(ex({ sets: 2, reps: '10' })), [{ reps: 10 }, { reps: 10 }]);
  assert.deepEqual(plannedSets(ex({ sets: 4, setTargets: [{ reps: 8, weightKg: 60 }, { reps: 6, weightKg: 65 }] })).map((r) => r.reps), [8, 6, 6, 6], 'a week with more sets repeats the last one');
});

test('numbers in words, problems and starting weights', () => {
  assert.equal(firstNumber('8-12'), 8); assert.equal(firstNumber('AMRAP'), undefined); assert.equal(firstNumber('0'), undefined); assert.equal(firstNumber(undefined), undefined);
  assert.match(setsProblem('Bench', [{ reps: 10 }, { reps: 0 }])!, /Bench, set 2/); assert.equal(setsProblem('Bench', [{}, { reps: 1, weightKg: 0 }]), null);
  assert.equal(openingWeight(0, 60, 'Dumbbell'), 0, 'a planned 0 wins'); assert.equal(openingWeight(undefined, 0, 'Dumbbell'), 0); assert.equal(openingWeight(undefined, undefined, 'Dumbbell'), undefined); assert.equal(openingWeight(undefined, undefined, 'Barbell'), 20); assert.equal(openingWeight(undefined, undefined, 'Bodyweight'), 0);
  assert.equal(bodyOnly('Bodyweight & Weight Plate'), false); assert.equal(bodyOnly('Resistance Band'), true);
  setUnits({ weight: 'lb' }); assert.equal(weightsLine(withSets(ex(), [{ weightKg: 20.41 }])), '45 lb'); setUnits({ weight: 'kg' });
  assert.equal(setsLine({ sets: 5, reps: '12, 10, 8' }), '5 sets: 12, 10, 8, 8, 8'); assert.equal(setsLine({ sets: 2, reps: '30, 45, 60 sec' }), '2 sets: 30, 45 sec'); assert.equal(setsLine({ sets: 1, reps: '' }), '1 set');
  assert.equal(planName([ex(), ex({ targetMuscles: ['Back'], sets: 4 })]), 'Back and Chest'); assert.equal(planName([]), 'My workout');
  assert.ok(planMinutes([ex(), ex(), ex()]) >= 15); assert.equal(planMinutes([]), 5);
});

test('a workout knows a missing weight from 0, and never saves a done set without numbers', () => {
  assert.equal(missingInSet({ reps: 8, weightKg: 0 }), null); assert.equal(missingInSet({ reps: 8 })?.field, 'weight'); assert.equal(missingInSet({ weightKg: 50 })?.field, 'reps'); assert.equal(missingInSet({ reps: 0, weightKg: 50 })?.field, 'reps');
  const item: DraftItem = { key: 'a', restSec: 90, exerciseId: 'bench', exerciseName: 'Bench', muscleGroup: 'Chest', sets: [{ setNumber: 1, completed: true, reps: 8, weightKg: 0 }, { setNumber: 2, completed: true, reps: 8 }, { setNumber: 3, completed: false }] };
  const r = buildWorkoutBody({ planId: 'p', title: 't', items: [item], notes: '', durationSec: 60, clientId: 'abcdefgh', completedAt: '2027-01-01T00:00:00Z' });
  assert.deepEqual(r.errors.map((e) => [e.setIndex, /weight, or 0/.test(e.message)]), [[1, true]]);
});

test('unfinished work survives a reload with its empty boxes', () => {
  const raw = JSON.parse(JSON.stringify({ version: 1, userId: 'u', savedAt: 1, plan: { id: 'p', exercises: [] }, exIndex: 0, notes: '', timers: { startedAtMs: 1 }, exercises: [{ key: 'k', exerciseId: 'b', sets: [{ setNumber: 1, reps: undefined, weightKg: 0, completed: false }] }] }));
  const d = validateDraft(raw, 'u'); assert.ok(d); assert.equal(d.exercises[0].sets[0].reps, undefined); assert.equal(d.exercises[0].sets[0].weightKg, 0);
  const now = Date.now(), plan = { v: 1, title: '', days: ['Mon'], items: [withSets(ex(), [{ reps: 12 }, {}, { weightKg: 0 }])], savedAt: now };
  assert.deepEqual(readPlanDraft(JSON.stringify(plan), now)?.items[0].setTargets, [{ reps: 12 }, {}, { weightKg: 0 }]);
  for (const bad of [null, '', '{', '{"v":2}', JSON.stringify({ ...plan, items: [] }), JSON.stringify({ ...plan, savedAt: now - 40 * 86_400_000 })]) assert.equal(readPlanDraft(bad, now), null);
});

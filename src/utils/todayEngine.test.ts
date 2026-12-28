import test from 'node:test';
import assert from 'node:assert/strict';
import { decideToday, type TodayInput, type TodayPlan } from './todayEngine.ts';

// 2026-12-28 is a Monday.
const MON = '2026-12-28';
const push: TodayPlan = { id: 'push', title: 'Push', scheduledDays: ['Mon', 'Thu'], exerciseCount: 5, durationMin: 50, muscles: ['Chest', 'Shoulders', 'Triceps'] };
const pull: TodayPlan = { id: 'pull', title: 'Pull', scheduledDays: ['Tue', 'Fri'], exerciseCount: 5, durationMin: 50, muscles: ['Back', 'Biceps'] };
const legs: TodayPlan = { id: 'legs', title: 'Legs', scheduledDays: ['Wed', 'Sat'], exerciseCount: 5, durationMin: 55, muscles: ['Quadriceps', 'Hamstrings', 'Glutes'] };
const base = (o: Partial<TodayInput> = {}): TodayInput => ({ today: MON, profileComplete: true, targetDaysPerWeek: 3, plans: [push, pull, legs], sessions: [], readiness: null, programme: null, ...o });
const sess = (localDate: string, planId?: string) => ({ localDate, planId });

test('no finished profile or no plan -> set up, with no workout invented', () => {
  let d = decideToday(base({ profileComplete: false }));
  assert.equal(d.action, 'set_up'); assert.equal(d.workout, null);
  d = decideToday(base({ plans: [] }));
  assert.equal(d.action, 'set_up'); assert.equal(d.workout, null);
  d = decideToday(base({ plans: [{ ...push, exerciseCount: 0 }] }));
  assert.equal(d.action, 'set_up');
});

test('the plan scheduled today is recommended, with the week counted', () => {
  const d = decideToday(base({ sessions: [sess('2026-12-22', 'push')] }));
  assert.equal(d.action, 'train'); assert.equal(d.workout?.planId, 'push'); assert.equal(d.workout?.lighter, false);
  assert.deepEqual(d.weekly, { done: 0, target: 3, remaining: 3, weekStart: '2026-12-28' });
  assert.ok(d.reasons.length >= 1 && d.reasons.length <= 3);
  assert.ok(d.alternatives.every((a) => a.planId !== 'push'));
});

test('already trained today -> done, nothing more is pushed', () => {
  const d = decideToday(base({ sessions: [sess(MON, 'push')] }));
  assert.equal(d.action, 'done'); assert.equal(d.workout, null);
  assert.equal(d.weekly.done, 1);
});

test('next scheduled day looks forward from tomorrow', () => {
  const d = decideToday(base({ sessions: [sess(MON, 'push')] }));
  assert.equal(d.next?.weekday, 'Tue'); assert.equal(d.next?.title, 'Pull');
});

test('two plans scheduled today: the one trained longest ago wins, so there is no back-to-back repeat', () => {
  const both = [{ ...push, scheduledDays: ['Mon'] }, { ...pull, scheduledDays: ['Mon'] }];
  let d = decideToday(base({ plans: both, sessions: [sess('2026-12-21', 'push'), sess('2026-12-22', 'pull')] }));
  assert.equal(d.workout?.planId, 'push');
  d = decideToday(base({ plans: both, sessions: [sess('2026-12-27', 'push'), sess('2026-12-20', 'pull')] }));
  assert.equal(d.workout?.planId, 'pull', 'push was yesterday');
});

test('same single plan two days running is kept but made lighter', () => {
  const d = decideToday(base({ plans: [{ ...push, scheduledDays: ['Sun', 'Mon'] }], sessions: [sess('2026-12-27', 'push')] }));
  assert.equal(d.action, 'train_lighter'); assert.equal(d.workout?.lighter, true);
});

test('readiness: rest suggested -> rest, but the planned workout stays available as a lighter option', () => {
  const d = decideToday(base({ readiness: { status: 'rest_suggested', guidance: 'rest_day', reasons: ['Severe soreness reported.'] } }));
  assert.equal(d.action, 'rest'); assert.equal(d.workout?.lighter, true); assert.match(d.reasons.join(' '), /Severe soreness/);
});

test('readiness: caution -> lighter session with the reason', () => {
  const d = decideToday(base({ readiness: { status: 'caution', guidance: 'reduce_volume', reasons: ['Quads still sore.'] } }));
  assert.equal(d.action, 'train_lighter'); assert.match(d.reasons.join(' '), /Quads still sore/);
});

test('readiness: train other muscles swaps to an existing plan that fits, and never invents one', () => {
  const rd = { status: 'caution' as const, guidance: 'train_other_muscle_group', reasons: ['Chest was hit hard.'], suggestedMuscles: ['Back', 'Biceps'] };
  let d = decideToday(base({ readiness: rd }));
  assert.equal(d.workout?.planId, 'pull');
  d = decideToday(base({ plans: [push], readiness: rd }));
  assert.equal(d.workout?.planId, 'push', 'no alternative plan exists, so it stays and is lighter');
  assert.equal(d.workout?.lighter, true);
});

test('insufficient readiness data does not change the plan', () => {
  const d = decideToday(base({ readiness: { status: 'insufficient_data', guidance: 'train_as_planned', reasons: [] } }));
  assert.equal(d.action, 'train');
});

test('a missed session is mentioned but never doubled up', () => {
  // Sat (Legs) was missed; today Mon is Push.
  const d = decideToday(base({ sessions: [sess('2026-12-24', 'push')] }));
  assert.equal(d.missed?.weekday, 'Sat'); assert.equal(d.missed?.title, 'Legs');
  assert.equal(d.action, 'train'); assert.equal(d.workout?.planId, 'push');
  assert.match(d.reasons.join(' '), /No need to catch up/);
});

test('a plan created after the scheduled day is never reported as missed', () => {
  const d = decideToday(base({ plans: [{ ...push, createdDate: '2025-12-27' }, { ...legs, createdDate: '2026-12-27' }] }));
  assert.equal(d.missed, null, 'Legs (Sat the 26th) did not exist yet');
});

test('three days in a row -> rest', () => {
  const d = decideToday(base({ sessions: [sess('2026-12-27'), sess('2026-12-26'), sess('2026-12-25')] }));
  assert.equal(d.action, 'rest');
});

test('nothing scheduled: weekly target met -> rest', () => {
  const tue = '2026-12-29';
  const d = decideToday(base({ today: tue, plans: [{ ...push, scheduledDays: ['Mon'] }], targetDaysPerWeek: 1, sessions: [sess('2026-12-28', 'push')] }));
  assert.equal(d.action, 'rest');
});

test('nothing scheduled and trained yesterday -> rest', () => {
  const d = decideToday(base({ today: '2026-12-31', plans: [{ ...push, scheduledDays: ['Mon'] }], sessions: [sess('2026-12-30', 'push')] }));
  assert.equal(d.action, 'rest');
});

test('nothing scheduled, behind on the week, rested yesterday -> one optional session, never forced', () => {
  const d = decideToday(base({ today: '2026-12-31', plans: [{ ...push, scheduledDays: ['Mon'] }, { ...pull, scheduledDays: ['Tue'] }], targetDaysPerWeek: 4, sessions: [sess('2026-12-28', 'push')] }));
  assert.equal(d.action, 'optional'); assert.equal(d.workout?.planId, 'pull');
  assert.match(d.reasons.join(' '), /Skipping is fine/);
});

test('programme: the plan carries the week note, and a deload week is lighter', () => {
  const prog = { planId: 'push', week: 4, phase: 'deload' as const, label: 'Deload', guidance: 'An easier week.' };
  const d = decideToday(base({ programme: prog }));
  assert.equal(d.workout?.lighter, true); assert.match(d.workout?.programmeNote ?? '', /Deload/);
  const other = decideToday(base({ programme: { ...prog, planId: 'legs' } }));
  assert.equal(other.workout?.programmeNote, undefined);
});

test('weekly target is clamped and counts distinct days', () => {
  const d = decideToday(base({ targetDaysPerWeek: 99, sessions: [sess('2026-12-28', 'a'), sess('2026-12-28', 'b')] }));
  assert.equal(d.weekly.target, 7);
  assert.equal(d.weekly.done, 1);
});

test('the same inputs always give the same answer', () => {
  const i = base({ sessions: [sess('2026-12-24', 'push')] });
  assert.deepEqual(decideToday(i), decideToday(i));
});

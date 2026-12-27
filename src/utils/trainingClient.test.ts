import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCheckIn, effectiveWeight, formatTarget, nudgeWeight, parseStoredCheckIn, parseWeightInput, topChanges, canRespond, type RecItem } from './trainingClient.ts';

const rec = (o: Partial<RecItem>): RecItem => ({
  recommendationId: 'r1', status: 'pending', exerciseId: 'e', action: 'hold', nextWeightKg: 60, targetReps: 8, targetRepRange: { min: 6, max: 10 },
  targetSets: 3, confidence: 'medium', reasons: [], evidence: [], sessionsAnalysed: 3, incrementKg: 2.5, ...o,
});

test('formatTarget covers weight, bodyweight and no data', () => {
  assert.equal(formatTarget(rec({ nextWeightKg: 62.5 })), '62.5 kg × 8 reps × 3 sets');
  assert.equal(formatTarget(rec({ nextWeightKg: null, targetReps: 12 })), '12 reps × 3 sets');
  assert.match(formatTarget(rec({ action: 'insufficient_data', nextWeightKg: null, targetReps: null, targetSets: null })), /2 sessions/);
});

test('modified weight wins', () => {
  assert.equal(effectiveWeight(rec({ status: 'modified', userNextWeightKg: 61 })), 61);
  assert.equal(effectiveWeight(rec({ status: 'accepted', userNextWeightKg: 61 })), 60);
});

test('weight input parsing and nudging', () => {
  assert.deepEqual(parseWeightInput('62,5'), { ok: true, value: 62.5 });
  assert.equal(parseWeightInput('').ok, false);
  assert.equal(parseWeightInput('-1').ok, false);
  assert.equal(parseWeightInput('1001').ok, false);
  assert.equal(nudgeWeight('60', 2.5, 1), '62.5');
  assert.equal(nudgeWeight('1', 2.5, -1), '0');
});

test('topChanges ranks, filters and limits', () => {
  const items = [
    rec({ exerciseId: 'a', action: 'hold' }),
    rec({ exerciseId: 'b', action: 'increase_reps' }),
    rec({ exerciseId: 'c', action: 'increase_weight' }),
    rec({ exerciseId: 'd', action: 'reduce', status: 'dismissed' }),
    rec({ exerciseId: 'e', action: 'deload' }),
    rec({ exerciseId: 'f', action: 'increase_weight' }),
  ];
  assert.deepEqual(topChanges(items, 3).map((i) => i.exerciseId), ['e', 'c', 'f']);
});

test('canRespond', () => {
  assert.equal(canRespond(rec({})), true);
  assert.equal(canRespond(rec({ recommendationId: null })), false);
  assert.equal(canRespond(rec({ status: 'superseded' })), false);
  assert.equal(canRespond(rec({ action: 'insufficient_data' })), false);
});

test('buildCheckIn validates', () => {
  assert.equal(buildCheckIn({ fatigue: null, soreness: {}, sleepHours: '' }).ok, false);
  const ok = buildCheckIn({ fatigue: 3, soreness: { Chest: 2, Back: 0 }, sleepHours: '7,5' });
  assert.deepEqual(ok, { ok: true, body: { fatigue: 3, soreness: { Chest: 2, Back: 0 }, sleepHours: 7.5 } });
  assert.equal(buildCheckIn({ fatigue: 3, soreness: {}, sleepHours: '30' }).ok, false);
  const noSleep = buildCheckIn({ fatigue: 2, soreness: {}, sleepHours: '' });
  assert.ok(noSleep.ok && !('sleepHours' in noSleep.body));
});

test('parseStoredCheckIn is defensive', () => {
  assert.equal(parseStoredCheckIn(null), null);
  assert.equal(parseStoredCheckIn('{bad'), null);
  assert.deepEqual(parseStoredCheckIn('{"fatigue":4,"soreness":{"Chest":9,"Back":2},"sleepHours":"6"}'), { fatigue: 4, soreness: { Back: 2 }, sleepHours: '6' });
});

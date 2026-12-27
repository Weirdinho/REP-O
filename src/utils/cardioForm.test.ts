import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCardioPayload, emptyDetails, gpsFixFromLocation, gpsProblemMessage, parseLocalDateTime, toHm, toYmd } from './cardioForm.ts';
import { buildDuplicateBody } from './planDuplicate.ts';
import { createGpsAccumulator } from './cardioMath.ts';
import type { WorkoutPlan } from '../types/repwise.ts';

const vals = (p: Partial<ReturnType<typeof emptyDetails>>) => ({ ...emptyDetails(), ...p });
const started = new Date('2026-03-01T08:00:00Z');

test('buildCardioPayload builds a timer payload with optional fields only when present', () => {
  const r = buildCardioPayload({ activity: 'running', method: 'gps', startedAt: started, values: vals({ m: '30', distance: '5,2', elevation: '40' }), pausedSec: 90, timezone: 'Europe/Paris' });
  assert.ok('payload' in r);
  assert.deepEqual(r.payload, {
    activity: 'running', method: 'gps', startedAt: started.toISOString(), durationSec: 1800, pausedSec: 90,
    distanceKm: 5.2, elevationGainM: 40, notes: '', timezone: 'Europe/Paris',
  });
});

test('buildCardioPayload ignores fields the activity does not use and validates ranges', () => {
  const jr = buildCardioPayload({ activity: 'jump_rope', method: 'manual', startedAt: started, values: vals({ m: '10', distance: '3', incline: '5' }) });
  assert.ok('payload' in jr);
  assert.equal('distanceKm' in jr.payload, false);
  assert.equal('inclinePercent' in jr.payload, false);
  assert.ok('error' in buildCardioPayload({ activity: 'treadmill', method: 'manual', startedAt: started, values: vals({ m: '10', incline: '55' }) }));
  assert.ok('error' in buildCardioPayload({ activity: 'running', method: 'manual', startedAt: started, values: vals({ s: '30' }) }));
  assert.ok('error' in buildCardioPayload({ activity: 'running', method: 'manual', startedAt: started, values: vals({ h: '25' }) }));
  assert.ok('error' in buildCardioPayload({ activity: 'running', method: 'manual', startedAt: started, values: vals({ m: '10', distance: 'abc' }) }));
  assert.ok('error' in buildCardioPayload({ activity: 'running', method: 'manual', startedAt: new Date('x'), values: vals({ m: '10' }) }));
});

test('parseLocalDateTime accepts real past moments and rejects the rest', () => {
  const now = new Date(2026, 2, 28, 12, 0);
  const ok = parseLocalDateTime('2026-03-28', '07:30', now);
  assert.ok('date' in ok);
  assert.equal(toYmd(ok.date), '2026-03-28');
  assert.equal(toHm(ok.date), '07:30');
  assert.ok('date' in parseLocalDateTime(' 2026-3-5 ', '7:05', now));
  for (const [d, t] of [['2026-02-31', '10:00'], ['2026-03-28', '24:00'], ['2026-03-28', '10:60'], ['28/03/2026', '10:00'], ['2026-03-28', '1000'], ['2026-03-29', '10:00'], ['2024-01-01', '10:00']]) {
    assert.ok('error' in parseLocalDateTime(d, t, now), `${d} ${t}`);
  }
});

test('gpsFixFromLocation maps expo-location values and treats null/negative accuracy as unknown', () => {
  const f = gpsFixFromLocation({ latitude: 1, longitude: 2, accuracy: 8, altitude: 12 }, 1000, 5);
  assert.deepEqual(f, { lat: 1, lon: 2, accuracy: 8, altitude: 12, at: 1000 });
  const g = gpsFixFromLocation({ latitude: 1, longitude: 2, accuracy: null, altitude: null }, 0, 5);
  assert.deepEqual(g, { lat: 1, lon: 2, accuracy: undefined, altitude: null, at: 5 });
  assert.equal(gpsFixFromLocation({ latitude: 1, longitude: 2, accuracy: -1 }, 7, 5).accuracy, undefined);
});

test('mapped fixes feed the accumulator; a poor-accuracy fix is dropped', () => {
  const acc = createGpsAccumulator(26);
  const t0 = 1_700_000_000_000;
  acc.add(gpsFixFromLocation({ latitude: 48.0, longitude: 2.0, accuracy: 5 }, t0));
  assert.equal(acc.add(gpsFixFromLocation({ latitude: 48.001, longitude: 2.0, accuracy: 80 }, t0 + 30_000)), false);
  assert.equal(acc.add(gpsFixFromLocation({ latitude: 48.001, longitude: 2.0, accuracy: 5 }, t0 + 60_000)), true);
  assert.ok(acc.distanceKm > 0.1 && acc.distanceKm < 0.12);
});

test('gpsProblemMessage marks permission and services problems fatal and signal problems not', () => {
  for (const p of ['denied', 'blocked', 'services_off', 'unavailable'] as const) assert.equal(gpsProblemMessage(p).fatal, true);
  assert.equal(gpsProblemMessage('weak', 42.4).fatal, false);
  assert.match(gpsProblemMessage('weak', 42.4).text, /±42 m/);
  assert.equal(gpsProblemMessage('no_fix').fatal, false);
});

test('buildDuplicateBody copies a circuit, clears the schedule and keeps the title within 120 chars', () => {
  const plan = {
    id: 'p1', title: 'x'.repeat(120), split: 'Full Body', goal: 'general fitness', experience: 'beginner', location: 'home', durationMin: 20,
    scheduledDays: ['Mon'], kind: 'circuit', circuit: { rounds: 3, restBetweenExercisesSec: 15, restBetweenRoundsSec: 60, intensity: 'moderate' },
    exercises: [{ exerciseId: 'a', exerciseName: 'A', targetMuscles: [], sets: 3, reps: '30s', restSec: 15, durationSec: 30 }],
    source: 'custom', createdAt: 'now',
  } as unknown as WorkoutPlan;
  const b = buildDuplicateBody(plan);
  assert.equal(b.title.length, 120);
  assert.ok(b.title.endsWith(' (copy)'));
  assert.deepEqual(b.scheduledDays, []);
  assert.equal(b.kind, 'circuit');
  assert.notEqual(b.circuit, plan.circuit);
  assert.equal(b.exercises[0].durationSec, 30);
  assert.equal('id' in b, false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { assessReadiness, classifyLoad, muscleLoadFromSessions, readinessFromSessions, type MuscleLoadInput } from './recoveryEngine.ts';

const load = (muscle: string, daysSince: number | null, recentHardSets = 0, lastSessionHardSets = recentHardSets, avgRpe: number | null = null): MuscleLoadInput => ({ muscle: muscle as any, daysSince, recentHardSets, lastSessionHardSets, avgRpe });
const ex = (id: string, g: string, sec: string[] = []): any => ({ id, name: id, muscleGroup: g, secondaryMuscles: sec });
const mk = (date: string, exId: string, g: string, sets: any[]): any => ({ id: date + exId, kind: 'strength', completedAt: `${date}T10:00:00Z`, exercises: [{ exerciseId: exId, exerciseName: exId, muscleGroup: g, sets: sets.map((s, i) => ({ setNumber: i + 1, completed: true, weightKg: 50, reps: 8, ...s })) }] });

test('no history and no check-in is insufficient_data', () => {
  const r = assessReadiness({ muscleLoad: [], plannedMuscles: ['Chest'] });
  assert.equal(r.status, 'insufficient_data');
  assert.equal(r.guidance, 'train_as_planned');
  assert.equal(r.suggestedMuscles.length, 0);
  assert.match(r.reasons[0], /nothing to base guidance on/);
  assert.equal(r.perMuscle.length, 11);
  assert.match(r.disclaimer, /not a measurement of physiological recovery/);
});

test('history only: ready with an honest "no check-in" note', () => {
  const r = assessReadiness({ muscleLoad: [load('Chest', 5, 4), load('Back', 3, 6)], plannedMuscles: ['Chest'] });
  assert.equal(r.status, 'ready');
  assert.equal(r.guidance, 'train_as_planned');
  assert.equal(r.basis.hasCheckIn, false);
  assert.match(r.reasons.join(' '), /training log only/);
});

test('check-in only: fresh and rested is ready', () => {
  const r = assessReadiness({ muscleLoad: [], checkIn: { soreness: { Chest: 0 }, fatigue: 1, sleepHours: 8 } });
  assert.equal(r.status, 'ready');
  assert.equal(r.basis.hasHistory, false);
  assert.match(r.reasons.join(' '), /check-in only/);
});

test('severe soreness (3) in a planned muscle = rest with generic safety text, no diagnosis', () => {
  const r = assessReadiness({ muscleLoad: [load('Chest', 2, 6)], checkIn: { soreness: { Chest: 3 }, fatigue: 2 }, plannedMuscles: ['Chest'] });
  assert.equal(r.status, 'rest_suggested');
  assert.equal(r.guidance, 'rest_day');
  const text = r.reasons.join(' ');
  assert.match(text, /severe \(3\) for Chest/);
  assert.match(text, /sharp, sudden or does not settle/);
  assert.match(text, /health professional/);
  assert.doesNotMatch(text, /strain|tear|sprain|injur|diagnos/i);
  assert.equal(r.perMuscle.find((p) => p.muscle === 'Chest')?.sorenessReported, 3);
});

test('severe soreness in a muscle that is not planned only cautions', () => {
  const r = assessReadiness({ muscleLoad: [], checkIn: { soreness: { Quadriceps: 3 }, fatigue: 2 }, plannedMuscles: ['Chest'] });
  assert.equal(r.status, 'caution');
  assert.match(r.reasons.join(' '), /health professional/);
  assert.ok(!r.suggestedMuscles.includes('Quadriceps'));
});

test('severe soreness with nothing planned suggests rest', () => {
  const r = assessReadiness({ muscleLoad: [], checkIn: { soreness: { Back: 3 }, fatigue: 1 } });
  assert.equal(r.status, 'rest_suggested');
});

test('sore planned muscle with other fresh muscles: train another muscle group', () => {
  const r = assessReadiness({ muscleLoad: [load('Chest', 2, 8), load('Back', 4, 6)], checkIn: { soreness: { Chest: 2 }, fatigue: 2 }, plannedMuscles: ['Chest'] });
  assert.equal(r.status, 'caution');
  assert.equal(r.guidance, 'train_other_muscle_group');
  assert.ok(r.suggestedMuscles.length > 0 && !r.suggestedMuscles.includes('Chest'));
  assert.match(r.reasons.join(' '), /Chest soreness is moderate \(2 of 3\)/);
});

test('muscle trained yesterday with 6 hard sets and planned today is flagged', () => {
  const r = assessReadiness({ muscleLoad: [load('Quadriceps', 1, 6, 6)], checkIn: { soreness: {}, fatigue: 2 }, plannedMuscles: ['Quadriceps'] });
  assert.equal(r.status, 'caution');
  assert.match(r.reasons.join(' '), /Quadriceps had 6 hard sets yesterday/);
});

test('high fatigue and short sleep push toward a lighter session or rest', () => {
  const light = assessReadiness({ muscleLoad: [load('Chest', 4, 3)], checkIn: { soreness: {}, fatigue: 4, sleepHours: 7 }, plannedMuscles: ['Chest'] });
  assert.equal(light.status, 'caution');
  assert.equal(light.guidance, 'lighter_session');
  const rest = assessReadiness({ muscleLoad: [load('Chest', 4, 3)], checkIn: { soreness: {}, fatigue: 5, sleepHours: 4 }, plannedMuscles: ['Chest'] });
  assert.equal(rest.status, 'rest_suggested');
  assert.equal(rest.guidance, 'rest_day');
  assert.match(rest.reasons.join(' '), /4 hours of sleep/);
});

test('moderate fatigue alone reduces nothing; sleep is optional', () => {
  const r = assessReadiness({ muscleLoad: [load('Chest', 4, 3)], checkIn: { soreness: {}, fatigue: 2 }, plannedMuscles: ['Chest'] });
  assert.equal(r.status, 'ready');
});

test('load classes and per-muscle rows', () => {
  assert.equal(classifyLoad(0, null), 'low');
  assert.equal(classifyLoad(5, null), 'moderate');
  assert.equal(classifyLoad(12, null), 'high');
  assert.equal(classifyLoad(8, 9), 'high');
  assert.equal(classifyLoad(8, 7), 'moderate');
  const r = assessReadiness({ muscleLoad: [load('Chest', 1, 12)], checkIn: { soreness: { Chest: 1 }, fatigue: 1 } });
  const chest = r.perMuscle.find((p) => p.muscle === 'Chest')!;
  assert.deepEqual(chest, { muscle: 'Chest', daysSince: 1, recentHardSets: 12, sorenessReported: 1, load: 'high' });
  assert.equal(r.perMuscle.find((p) => p.muscle === 'Back')?.sorenessReported, null);
  assert.ok(!r.suggestedMuscles.includes('Chest'));
});

test('muscleLoadFromSessions derives days since and hard sets (secondary 0.5, warm-ups out, 14/7 day windows)', () => {
  const exercises = [ex('bench', 'Chest', ['Triceps'])];
  const sessions = [
    mk('2026-12-26', 'bench', 'Chest', [{ type: 'warmup' }, { rpe: 8 }, { rpe: 9 }, {}]),
    mk('2026-12-20', 'bench', 'Chest', [{ rpe: 8 }]),
    mk('2026-12-01', 'bench', 'Chest', [{ rpe: 8 }]),
  ];
  const l = Object.fromEntries(muscleLoadFromSessions(sessions, exercises, '2026-12-27').map((m) => [m.muscle, m]));
  assert.equal(l.Chest.daysSince, 1);
  assert.equal(l.Chest.recentHardSets, 3); // 12-26 only (12-20 is 7 days ago)
  assert.equal(l.Chest.lastSessionHardSets, 3);
  assert.equal(l.Chest.avgRpe, 8.5);
  assert.equal(l.Triceps.recentHardSets, 1.5);
  assert.equal(l.Back.daysSince, null);
  const r = readinessFromSessions({ today: '2026-12-27', sessions, exercises, checkIn: { soreness: {}, fatigue: 2 }, plannedMuscles: ['Chest'] });
  assert.equal(r.status, 'ready'); // 3 hard sets yesterday is below the 4-set flag threshold
});

test('deterministic', () => {
  const input = { muscleLoad: [load('Chest', 1, 9, 5, 9)], checkIn: { soreness: { Chest: 2 }, fatigue: 3, sleepHours: 6 }, plannedMuscles: ['Chest', 'Back'] };
  assert.deepEqual(assessReadiness(input), assessReadiness(JSON.parse(JSON.stringify(input))));
});

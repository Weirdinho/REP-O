import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_EXERCISES as LIB } from '../data/exercises.ts';
import type { UserProfile, WorkoutSession } from '../types/repwise.ts';
import {
  buildHistory, canDoAtHome, defaultsFromProfile, eligibleExercises, equipmentFromProfile, exerciseMeta, FOCUSES, GEN_GOALS, generateWorkouts, GeneratorError, generatorInputFrom, LADDERS, LEVEL_RULES, levelRank, LEVELS,
  parseLimitations, replaceExercise, resolveParams, setupOptions, swapOptions, validateSession, type EquipItem, type GeneratorInput, type SessionDraft,
} from './workoutGen/index.ts';

const TODAY = '2026-12-31', byId = new Map(LIB.map((e) => [e.id, e])), get = (id: string) => byId.get(id)!;
const ago = (d: number) => new Date(Date.parse(`${TODAY}T12:00:00Z`) - d * 86_400_000).toISOString();
const log = (d: number, list: Array<[string, number, number[], number?]>, kind?: 'circuit'): WorkoutSession => ({
  id: `s${d}`, userId: 'u', title: 'W', durationSec: 1800, totalVolumeKg: 0, totalSets: 0, totalReps: 0, completedAt: ago(d), newPRs: [], notes: '', ...(kind ? { kind } : {}),
  exercises: list.map(([id, kg, reps, rpe]) => ({ exerciseId: id, exerciseName: get(id).name, muscleGroup: get(id).muscleGroup, sets: reps.map((r, i) => ({ setNumber: i + 1, reps: r, weightKg: kg, completed: true, ...(rpe ? { rpe } : {}) })) })),
}) as WorkoutSession;
const gen = (input: GeneratorInput, profile: Partial<UserProfile> = {}, hist: Partial<Parameters<typeof buildHistory>[0]> = {}) => {
  const p = resolveParams({ environment: 'home_none', level: 'Beginner', goal: 'Muscle building', durationMin: 30, daysPerWeek: 3, ...input }, profile, { pro: true });
  const h = buildHistory({ exercises: LIB, today: TODAY, ...hist });
  return { p, h, ...generateWorkouts(p, LIB, h) };
};
const idsOf = (s: SessionDraft) => s.exercises.map((e) => e.exerciseId);
const steady = (level = 3) => Array.from({ length: level }, (_, i) => log(20 - i * 5, [['dead-bug', 0, [8, 8]]]));

test('every library exercise has equipment needs, a tier, a movement pattern and a readable rep range', () => {
  for (const e of LIB) {
    const m = exerciseMeta(e);
    assert.ok(m.setups.length >= 1 && m.tier >= 1 && m.tier <= 5 && m.pattern, e.id);
    assert.ok(m.range.min > 0 && m.range.max >= m.range.min, e.id);
  }
  for (const id of LADDERS.flat()) assert.ok(byId.has(id), `ladder ${id}`);
  for (const l of LADDERS) for (let i = 1; i < l.length; i++) assert.ok(exerciseMeta(get(l[i])).tier >= exerciseMeta(get(l[i - 1])).tier - 1, `${l[i - 1]} -> ${l[i]}`);
});

test('equipment is read precisely: bars, benches and chairs are not body weight', () => {
  const none = canDoAtHome([]), db = canDoAtHome(['Dumbbells']), bar = canDoAtHome(['Pull-Up Bar']);
  for (const id of ['inverted-row', 'pull-up', 'dead-hang', 'ab-wheel-rollout', 'chest-dip', 'captains-chair-knee-raise', 'bent-over-dumbbell-row', 'trap-bar-deadlift', 'pallof-press']) assert.equal(none(get(id)), false, id);
  assert.equal(db(get('flat-dumbbell-press')), false); assert.equal(db(get('dumbbell-floor-press')), true); assert.equal(bar(get('pull-up')), true);
  assert.equal(canDoAtHome(['Cables & Machines'])(get('leg-press')), false, 'machines are never assumed at home');
  assert.deepEqual(setupOptions({ id: 'x', equipment: 'Some New Contraption' }), [{ items: [], gym: true }], 'unknown equipment is gym-only');
  assert.deepEqual(equipmentFromProfile(['Bodyweight', 'Dumbbells', 'Pull-Up Bar', 'Bench', 'Resistance Bands', 'Cables & Machines']), ['dumbbell', 'band', 'pullup_bar', 'bench']);
});

test('limitations: understood words become rules, healthy phrases do not, the rest is handed back', () => {
  assert.deepEqual(parseLimitations('None'), { joints: [], noImpact: false, medical: false, unread: null });
  assert.deepEqual(parseLimitations('Bad knees, sore lower back').joints, ['knee', 'lower_back']);
  assert.deepEqual(parseLimitations('no knee pain').joints, []);
  assert.deepEqual(parseLimitations('no deep knee bends').joints, ['knee']);
  assert.equal(parseLimitations('no jumping, downstairs neighbours').noImpact, true);
  assert.equal(parseLimitations('I am pregnant').medical, true);
  assert.equal(parseLimitations('allergic to chalk').unread, 'allergic to chalk');
});

test('bad requests are refused with the field that needs fixing', () => {
  const bad = (i: any, field: string) => assert.throws(() => resolveParams(i, {}), (e) => e instanceof GeneratorError && e.field === field, field);
  bad({ environment: 'moon' }, 'environment'); bad({ environment: 'home_equipment', equipment: [] }, 'equipment'); bad({ environment: 'home_equipment', equipment: ['leg_press'] }, 'equipment'); bad({ environment: 'home_equipment', equipment: ['mat'] }, 'equipment');
  bad({ level: 'Pro' }, 'level'); bad({ goal: 'Fame' }, 'goal'); bad({ focus: 'Arms' }, 'focus'); bad({ focus: 'Custom', targetMuscles: [] }, 'targetMuscles'); bad({ durationMin: 5 }, 'durationMin'); bad({ durationMin: 'x' }, 'durationMin'); bad({ daysPerWeek: 9 }, 'daysPerWeek'); bad({ days: ['Funday'] }, 'days');
});

test('beginner and advanced with identical choices get different exercises, not just different reps', () => {
  const b = gen({}).sessions[0], a = gen({ level: 'Advanced' }).sessions[0];
  assert.equal(idsOf(b).filter((id) => idsOf(a).includes(id)).length, 0, `${idsOf(b)} vs ${idsOf(a)}`);
  const tier = (s: SessionDraft) => s.exercises.reduce((n, e) => n + exerciseMeta(get(e.exerciseId)).tier, 0) / s.exercises.length;
  assert.ok(tier(a) >= tier(b) + 1.5, `${tier(b)} ${tier(a)}`);
  assert.ok(a.exercises.length <= b.exercises.length + 1, 'advanced is harder, not just longer');
  assert.ok(Math.max(...a.exercises.map((e) => e.restSec)) > Math.max(...b.exercises.map((e) => e.restSec)));
});

test('holds are timed: never a main squat when squats are possible, never told to leave reps', () => {
  for (const level of LEVELS) for (const targetMuscles of [['Quadriceps'], ['Back'], []] as const) for (const e of gen({ level, targetMuscles: [...targetMuscles], durationMin: 45 }).sessions[0].exercises) {
    assert.notEqual(e.exerciseId, 'wall-sit'); if (/sec/.test(e.reps)) { assert.equal(e.rir, undefined); assert.ok(!/reps? left/.test(e.notes ?? '')); }
  }
});

test('goals change the structure', () => {
  const at = (goal: GeneratorInput['goal'], environment: GeneratorInput['environment'] = 'gym') => gen({ goal, environment, level: 'Intermediate', durationMin: 45 }).sessions[0];
  const [muscle, strength, fat, endurance, athletic] = (['Muscle building', 'Strength', 'Fat loss', 'Endurance', 'Athletic performance'] as const).map((g) => at(g));
  assert.equal(endurance.kind, 'circuit'); assert.ok(endurance.circuit!.rounds >= 2 && endurance.exercises.every((e) => e.durationSec! >= 30)); assert.equal(muscle.kind, undefined);
  assert.ok(strength.exercises.length < fat.exercises.length); assert.equal(strength.exercises[0].reps, '3-6'); assert.equal(strength.exercises[0].restSec, 180); assert.ok(fat.exercises[0].restSec < 90);
  assert.ok(fat.exercises.some((e) => e.role === 'conditioning')); assert.ok(!muscle.exercises.some((e) => e.role === 'conditioning'));
  assert.equal(athletic.exercises[0].role, 'power');
});

/** Every combination people can pick. Each result must satisfy the rules re-checked here from the raw library, not from generator flags. */
test('all combinations of place, equipment, level, goal, focus and time respect the choices', () => {
  const places: Array<[GeneratorInput['environment'], EquipItem[]]> = [['home_none', []], ['home_equipment', ['dumbbell']], ['home_equipment', ['band']], ['home_equipment', ['kettlebell']], ['home_equipment', ['pullup_bar']], ['home_equipment', ['barbell', 'rack', 'bench']], ['home_equipment', ['dumbbell', 'band', 'pullup_bar', 'incline_bench']], ['gym', []]];
  const allowed: Record<string, RegExp> = { dumbbell: /dumbbell/i, band: /band/i, kettlebell: /kettlebell/i, pullup_bar: /pull-?up bar/i, barbell: /barbell/i };
  let made = 0, refused = 0;
  for (const [environment, equipment] of places) for (const level of LEVELS) for (const goal of GEN_GOALS) for (const focus of FOCUSES) for (const durationMin of [15, 30, 60, 90]) {
    const tag = [environment, equipment, level, goal, focus, durationMin].join(' ');
    let r;
    try { r = gen({ environment, equipment, level, goal, focus, durationMin, targetMuscles: ['Chest', 'Quadriceps'] }); } catch (e) { assert.ok(e instanceof GeneratorError, `${tag}: ${e}`); refused++; continue; }
    for (const s of r.sessions) {
      made++;
      assert.equal(new Set(idsOf(s)).size, s.exercises.length, `${tag} repeats`);
      assert.ok(s.generation.estimate.totalMin <= durationMin + 1, `${tag} takes ${s.generation.estimate.totalMin}`);
      assert.ok(s.exercises.every((e) => e.why && e.sets >= 1 && e.sets <= 9 && e.restSec >= 10), tag);
      assert.ok(s.generation.checks.every((c) => c.ok), tag);
      for (const e of s.exercises) {
        const x = get(e.exerciseId);
        assert.ok(levelRank(x.difficulty) <= levelRank(level), `${tag}: ${x.name} is ${x.difficulty}`);
        assert.equal(e.suggestedWeightKg, undefined, `${tag}: no history, so no invented weight`);
        if (environment === 'gym') continue;
        assert.ok(!/machine|cable|smith|landmine|captain|preacher/i.test(x.equipment), `${tag}: ${x.name} needs ${x.equipment}`);
        const needs = Object.entries(allowed).filter(([, re]) => re.test(x.equipment)).map(([k]) => k);
        assert.ok(!needs.length || needs.some((n) => equipment.includes(n as EquipItem)), `${tag}: ${x.name} needs ${x.equipment}`);
        if (/bench|chair|\bwall\b|step|box/i.test(x.equipment) && !equipment.some((q) => /bench/.test(q))) assert.ok(e.surface, `${tag}: ${x.name} must tell the person about the household surface`);
        if (environment === 'home_none') assert.ok(/^bodyweight/i.test(x.equipment) || x.id === 'tricep-bench-dip', `${tag}: ${x.name}`);
      }
      if (s.split === 'Full Body') {
        const muscles = new Set(s.exercises.flatMap((e) => e.targetMuscles));
        assert.ok(['Quadriceps', 'Hamstrings', 'Glutes', 'Full Body'].some((m) => muscles.has(m as never)), `${tag} legs`); assert.ok(['Chest', 'Shoulders'].some((m) => muscles.has(m as never)), `${tag} push`); assert.ok(muscles.has('Back'), `${tag} back`);
      }
    }
  }
  assert.ok(made > 5000, String(made)); assert.equal(refused, 0, `${refused} ordinary requests were refused`);
});

test('turning household surfaces off removes them', () => {
  for (const level of LEVELS) for (const s of gen({ level, surfaces: false, durationMin: 60 }).sessions) assert.ok(s.exercises.every((e) => !e.surface && !/chair|wall|step|bench/i.test(get(e.exerciseId).equipment)));
});

test('no equipment: the lack of real pulling is said out loud, and impossible requests are refused', () => {
  assert.match(gen({ focus: 'Pull', level: 'Intermediate' }).sessions[0].generation.limitations.join(), /something to pull against/);
  assert.throws(() => gen({ focus: 'Custom', targetMuscles: ['Biceps'] }), (e) => e instanceof GeneratorError && e.suggestions.some((s) => /band|dumbbell/i.test(s)));
  assert.ok(!gen({ environment: 'home_equipment', equipment: ['band'], durationMin: 60 }).sessions[0].generation.limitations.some((l) => /pull against/.test(l)));
});

test('limitations, age, avoided exercises and recent discomfort remove conflicting movements', () => {
  for (const [text, joint] of [['bad knee', 'knee'], ['lower back pain', 'lower_back'], ['wrist pain', 'wrist'], ['shoulder impingement', 'shoulder']] as const) for (const level of LEVELS) for (const environment of ['home_none', 'gym'] as const)
    for (const s of gen({ level, environment, durationMin: 45, goal: 'Fat loss' }, { limitations: text }).sessions) assert.ok(s.exercises.every((e) => exerciseMeta(get(e.exerciseId)).stress(joint) < 2), `${text} ${level} ${environment}`);
  const older = gen({ level: 'Intermediate', goal: 'Fat loss', durationMin: 45 }, { age: 66 }).sessions[0];
  assert.ok(older.exercises.every((e) => !exerciseMeta(get(e.exerciseId)).impact)); assert.match(older.generation.highlights.join(), /No jumping/);
  const first = idsOf(gen({}).sessions[0])[0];
  assert.ok(!idsOf(gen({}, { workoutPrefs: { autoRest: true, defaultRestSec: null, avoidExerciseIds: [first] } }).sessions[0]).includes(first));
  assert.ok(gen({ level: 'Intermediate' }, {}, { painAreas: ['Knee'] }).sessions[0].exercises.every((e) => exerciseMeta(get(e.exerciseId)).stress('knee') < 2));
  const teen = gen({ level: 'Intermediate', goal: 'Strength', environment: 'gym', durationMin: 60 }, { age: 15 }).sessions[0];
  assert.ok(teen.exercises.filter((e) => exerciseMeta(get(e.exerciseId)).loadable).every((e) => Number(e.reps.match(/\d+/)![0]) >= 6), 'no very heavy low-rep sets under 18');
});

test('bodyweight progression: two sessions at the top move up, one does not, two short ones step back', () => {
  const pushIds = (h: WorkoutSession[], level: GeneratorInput['level'] = 'Intermediate') => { const s = gen({ level, durationMin: 45 }, {}, { sessions: h }).sessions[0]; return s.exercises.find((e) => LADDERS[0].includes(e.exerciseId))!; };
  const top = [log(9, [['push-up', 0, [15, 15, 15]]]), log(5, [['push-up', 0, [16, 15, 15]]])];
  const up = pushIds(top); assert.equal(up.exerciseId, 'wide-grip-push-up'); assert.match(up.why!, /next step up/);
  const once = pushIds([log(9, [['push-up', 0, [12, 11, 10]]]), log(5, [['push-up', 0, [15, 15, 15]]])]); assert.equal(once.exerciseId, 'push-up', 'one good session is not enough');
  const hard = pushIds([log(9, [['push-up', 0, [15, 15, 15], 10]]), log(5, [['push-up', 0, [15, 15, 15], 10]])]); assert.equal(hard.exerciseId, 'push-up', 'maximal effort does not move up');
  const down = pushIds([log(9, [['push-up', 0, [7, 6, 5]]]), log(5, [['push-up', 0, [7, 6, 6]]])]); assert.equal(down.exerciseId, 'knee-push-up'); assert.match(down.why!, /easier version/);
  assert.equal(pushIds(top, 'Beginner').exerciseId, 'push-up', 'a beginner is never moved past beginner level');
});

test('loaded progression uses the logged weights and never invents one', () => {
  const run = (h: WorkoutSession[]) => gen({ environment: 'gym', level: 'Intermediate', durationMin: 60 }, {}, { sessions: h }).sessions[0].exercises.find((e) => e.exerciseId === 'barbell-back-squat')!;
  const up = run([log(12, [['barbell-back-squat', 80, [10, 10, 10], 8]]), log(8, [['barbell-back-squat', 80, [10, 10, 10], 8]]), log(4, [['barbell-back-squat', 80, [10, 10, 10], 8]])]);
  assert.equal(up.suggestedWeightKg, 82.5); assert.match(up.why!, /goes up one step/);
  const stay = run([log(8, [['barbell-back-squat', 80, [8, 7, 7], 8]]), log(4, [['barbell-back-squat', 80, [8, 8, 7], 8]])]); assert.equal(stay.suggestedWeightKg, 80);
  const once = run([log(4, [['barbell-back-squat', 60, [8, 8, 8]]])]); assert.equal(once.suggestedWeightKg, 60);
});

test('recovery and experience change the volume', () => {
  const sets = (s: SessionDraft) => s.exercises.reduce((n, e) => n + e.sets, 0);
  const tired = { date: TODAY, soreness: {}, fatigue: 5 };
  const base = gen({ level: 'Advanced', environment: 'gym', durationMin: 60 }, {}, { sessions: steady() }).sessions[0], low = gen({ level: 'Advanced', environment: 'gym', durationMin: 60 }, {}, { sessions: steady(), checkIn: tired }).sessions[0];
  assert.ok(sets(low) < sets(base)); assert.ok(low.exercises[0].rir! > base.exercises[0].rir!); assert.match(low.generation.highlights.join(), /fatigue/);
  assert.match(gen({ level: 'Advanced' }).sessions[0].generation.highlights.join(), /no recent logged/); assert.match(gen({}, {}, { sessions: [log(40, [['push-up', 0, [10]]])] }).sessions[0].generation.highlights.join(), /40 days/);
  const chest = gen({ focus: 'Push', environment: 'gym', level: 'Intermediate', durationMin: 45 }, {}, { sessions: [...steady(), log(1, [['barbell-bench-press', 80, [8, 8, 8, 8, 8]], ['barbell-overhead-press', 40, [8, 8, 8, 8]]])] });
  assert.match(chest.notes.join(), /last day/); assert.ok(chest.sessions[0].exercises.filter((e) => e.targetMuscles[0] === 'Chest').every((e) => e.sets <= 3));
});

test('weekly schedule leaves recovery time between sessions for the same muscles', () => {
  const days = (i: GeneratorInput) => gen({ environment: 'gym', durationMin: 45, ...i }).sessions.map((s) => s.scheduledDays);
  assert.deepEqual(days({ daysPerWeek: 5 }), [['Mon', 'Wed', 'Fri']]); assert.deepEqual(days({ days: ['Mon', 'Tue', 'Wed'] }), [['Mon', 'Wed']]);
  assert.deepEqual(days({ focus: 'Push/Pull/Legs', daysPerWeek: 6 }), [['Mon', 'Thu'], ['Tue', 'Fri'], ['Wed', 'Sat']]); assert.deepEqual(days({ focus: 'Upper/Lower', daysPerWeek: 4 }), [['Mon', 'Thu'], ['Tue', 'Fri']]);
  const ppl = gen({ environment: 'gym', focus: 'Push/Pull/Legs', level: 'Intermediate', durationMin: 60 }).sessions; assert.equal(new Set(ppl.flatMap(idsOf)).size, ppl.flatMap(idsOf).length, 'no exercise repeats across the split');
});

test('swaps follow the same rules and keep the session length honest', () => {
  for (const level of LEVELS) {
    const { p, h, sessions: [s] } = gen({ level, environment: 'home_equipment', equipment: ['dumbbell'], durationMin: 45 });
    for (const e of s.exercises) {
      const opts = swapOptions(p, LIB, h, s.exercises, e.exerciseId);
      for (const o of opts) { assert.ok(!idsOf(s).includes(o.exercise.exerciseId)); assert.ok(eligibleExercises(p, LIB, h).some((x) => x.id === o.exercise.exerciseId)); assert.equal(o.exercise.sets, e.sets); }
      if (!opts.length) continue;
      const next = replaceExercise(s, e.exerciseId, opts[0].exercise, LIB);
      assert.equal(next.exercises.length, s.exercises.length); assert.equal(next.durationMin, next.generation.estimate.totalMin); assert.equal(next.exercises.filter((x) => !idsOf(s).includes(x.exerciseId)).length, 1);
    }
  }
});

test('the quality check rejects bad sessions on its own', () => {
  const { p, h, sessions: [s] } = gen({});
  const check = (ids: string[], over: object = {}) => validateSession({ ...s, exercises: ids.map((id) => ({ ...s.exercises[0], exerciseId: id, exerciseName: get(id).name, ...over })) }, p, byId, h, { limitations: [] }).filter((c) => !c.ok).map((c) => c.id);
  assert.ok(check(['push-up', 'leg-press']).includes('equipment')); assert.ok(check(['push-up', 'pistol-squat']).includes('level')); assert.ok(check(['push-up', 'push-up']).includes('repeats')); assert.ok(check(['push-up', 'knee-push-up', 'wall-push-up']).includes('balance'));
  assert.ok(check(idsOf(s), { sets: 9 }).includes('volume')); assert.ok(check(idsOf(s), { sets: 9 }).includes('duration'));
});

test('another version stays valid and changes something; the same request is repeatable', () => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 25; seed++) for (const environment of ['home_none', 'gym'] as const) { const s = gen({ seed, environment, level: 'Intermediate', durationMin: 45 }).sessions[0]; assert.ok(s.generation.checks.every((c) => c.ok)); if (environment === 'gym') seen.add(idsOf(s).join()); }
  assert.ok(seen.size > 8, String(seen.size)); assert.deepEqual(idsOf(gen({ seed: 3 }).sessions[0]), idsOf(gen({ seed: 3 }).sessions[0]));
});

test('AI preferences are only preferences; older app requests still work; profile fills the form', () => {
  const p = resolveParams({ environment: 'home_none', level: 'Beginner', goal: 'Muscle building', durationMin: 45 }, {}, {}), h = buildHistory({ exercises: LIB, today: TODAY });
  const s = generateWorkouts(p, LIB, h, { prefer: ['barbell-back-squat', 'pistol-squat', 'knee-push-up'] }).sessions[0];
  assert.ok(idsOf(s).includes('knee-push-up')); assert.ok(!idsOf(s).includes('barbell-back-squat') && !idsOf(s).includes('pistol-squat'));
  assert.deepEqual(generatorInputFrom({ location: 'Home', split: 'Upper/Lower', experience: 'Beginner', availableEquipment: ['Dumbbells'], durationMin: 25 }, {}), { environment: 'home_equipment', equipment: ['dumbbell'], level: 'Beginner', focus: 'Upper/Lower', durationMin: 25 });
  assert.equal(resolveParams({ focus: 'Home Bodyweight' as never }, {}).focus, 'Full Body');
  const d = defaultsFromProfile({ location: 'Home', availableEquipment: ['Bodyweight'], experience: 'Advanced', goal: 'Strength', sessionDurationMin: 150 }); assert.equal(d.environment, 'home_none'); assert.equal(d.durationMin, 90); assert.equal(d.level, 'Advanced');
  assert.ok(LEVEL_RULES.Beginner.sessionSets < LEVEL_RULES.Advanced.sessionSets);
});

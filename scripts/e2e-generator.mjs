/** Workout generator over HTTP: node scripts/e2e-generator.mjs http://127.0.0.1:3055 (fresh test database). */
const B = `${process.argv[2] ?? 'http://127.0.0.1:3055'}/api`;
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('PASS', m); } else { fail++; console.log('FAIL', m, JSON.stringify(x ?? '').slice(0, 500)); } };
const sfx = Date.now().toString(36);
async function person(name, profile) {
  let cookie = '', token = '';
  const call = async (method, path, body) => {
    const res = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', 'X-Timezone': 'UTC', ...(cookie ? { Cookie: cookie } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.getSetCookie?.() ?? []; if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
    const j = await res.json().catch(() => ({})); if (j.token) token = j.token; return { s: res.status, j };
  };
  const r = await call('POST', '/auth/signup', { name, email: `${name.toLowerCase()}-${sfx}@example.com`, password: 'Gen3rator!pass', confirmPassword: 'Gen3rator!pass', acceptTerms: true });
  if (r.s >= 300) console.log('signup', r);
  const p = await call('PUT', '/profile', { age: 30, heightCm: 175, weightKg: 75, daysPerWeek: 3, sessionDurationMin: 45, targetMuscles: ['Chest'], limitations: '', onboardingCompleted: true, ...profile });
  if (p.s !== 200) console.log('profile', p);
  return call;
}
const lib = new Map((await (await fetch(`${B}/exercises`)).json()).exercises.map((e) => [e.id, e]));
ok(lib.has('burpee') && lib.has('band-bent-over-row') && lib.size >= 288, 'new home exercises are in the library', lib.size);
const anon = await fetch(`${B}/plans/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' }, body: '{}' }); ok(anon.status === 401, 'signed-out people cannot generate', anon.status);

const beg = await person('Bea', { experience: 'Beginner', goal: 'Muscle building', location: 'Home', availableEquipment: ['Bodyweight'] });
const adv = await person('Adam', { experience: 'Advanced', goal: 'Muscle building', location: 'Home', availableEquipment: ['Bodyweight'] });
let r = await beg('GET', '/plans'); const starter = r.j.plans?.[0];
ok(starter?.generation && starter.exercises.every((e) => /^bodyweight|^bench or dip/i.test(lib.get(e.exerciseId).equipment) && lib.get(e.exerciseId).difficulty === 'Beginner' && !e.suggestedWeightKg), 'onboarding starter plan follows the rules (home, no equipment, beginner, no invented weights)', starter);
const same = { environment: 'home_none', goal: 'Muscle building', focus: 'Full Body', durationMin: 30 };
const b = (await beg('POST', '/plans/generate', same)).j.sessions?.[0], a = (await adv('POST', '/plans/generate', same)).j.sessions?.[0];
ok(b && a && b.experience === 'Beginner' && a.experience === 'Advanced', 'level comes from the profile'); ok(!b.exercises.some((e) => a.exercises.some((x) => x.exerciseId === e.exerciseId)), 'same choices, different levels, no shared exercises', [b?.title, a?.title]);
ok(b.generation.estimate.totalMin <= 31 && a.generation.estimate.totalMin <= 31, 'both fit 30 minutes'); ok(b.generation.checks.length >= 9 && b.generation.checks.every((c) => c.ok), 'every quality check passed'); ok(b.exercises.every((e) => e.why), 'every exercise has a reason');

r = await beg('POST', '/plans/generate', { environment: 'home_equipment', equipment: ['dumbbell'], durationMin: 45 }); ok(r.s === 200 && r.j.sessions[0].exercises.some((e) => /dumbbell/i.test(lib.get(e.exerciseId).equipment)) && r.j.sessions[0].exercises.every((e) => !/bench$|barbell|cable|machine|band/i.test(lib.get(e.exerciseId).equipment) || e.surface), 'dumbbells only: dumbbells are used and nothing else is assumed', r.j.sessions?.[0]?.exercises?.map((e) => e.exerciseName));
for (const [body, field] of [[{ environment: 'home_equipment', equipment: [] }, 'equipment'], [{ environment: 'home_equipment', equipment: ['cable_machine'] }, 'equipment'], [{ environment: 'space' }, 'environment'], [{ level: 'God' }, 'level'], [{ durationMin: 500 }, 'durationMin'], [{ focus: 'Custom', targetMuscles: [] }, 'targetMuscles'], [{ environment: 'home_none', focus: 'Custom', targetMuscles: ['Biceps'] }, 'focus'], [{ days: 'Mon' }, 'days'], [{ equipment: { a: 1 }, environment: 'home_equipment' }, 'equipment']]) { r = await beg('POST', '/plans/generate', body); ok(r.s === 422 && r.j.field === field && r.j.error, `refused with a reason: ${JSON.stringify(body)}`, r); }

// ---------- swap ----------
const target = b.exercises.find((e) => /push/i.test(e.exerciseName)) ?? b.exercises[1];
r = await beg('POST', '/plans/swap-options', { input: b.generation.input, exercises: b.exercises, replaceId: target.exerciseId }); const opts = r.j.options ?? [];
ok(r.s === 200 && opts.length > 0 && opts.every((o) => !b.exercises.some((e) => e.exerciseId === o.exercise.exerciseId) && /bodyweight|bench or dip/i.test(lib.get(o.exercise.exerciseId).equipment) && lib.get(o.exercise.exerciseId).difficulty === 'Beginner'), 'swap options obey the same rules', opts.map((o) => o.name));
ok((await beg('POST', '/plans/swap-options', { input: b.generation.input, exercises: b.exercises, replaceId: 'leg-press' })).s === 422, 'swapping something that is not in the workout is refused'); ok((await beg('POST', '/plans/swap-options', { input: b.generation.input, replaceId: 'x' })).s === 400, 'swap without a workout is refused');

// ---------- save ----------
const swapped = { ...b, exercises: b.exercises.map((e) => (e.exerciseId === target.exerciseId ? opts[0].exercise : e)) };
r = await beg('POST', '/plans/batch', { plans: [swapped] }); const saved = r.j.plans?.[0]; ok(r.s === 201 && saved.generation.input.environment === 'home_none' && saved.exercises.every((e) => e.why && e.role) && saved.generation.estimate.totalMin > 5, 'saved with reasons, settings and estimate', r);
const cheat = { ...b, exercises: [...b.exercises, { exerciseId: 'barbell-bench-press', sets: 3, reps: '8', restSec: 60 }] }; r = await beg('POST', '/plans', cheat); ok(r.s === 422 && /needs equipment/.test(r.j.error), 'the server refuses gym equipment in a no-equipment plan', r);
r = await beg('POST', '/plans', { ...b, exercises: [{ exerciseId: 'pistol-squat', sets: 3, reps: '5', restSec: 60 }] }); ok(r.s === 422 && /too advanced/.test(r.j.error), 'the server refuses an advanced exercise in a beginner plan', r);
r = await beg('PUT', `/plans/${saved.id}`, { exercises: [...saved.exercises, { exerciseId: 'barbell-bench-press', sets: 3, reps: '8', restSec: 60 }] }); ok(r.s === 200 && !r.j.plan.generation && r.j.plan.exercises.length === saved.exercises.length + 1, 'people can still edit their own plan; it stops being labelled as generated', r);
r = await beg('POST', '/plans', { title: 'By hand', exercises: [{ exerciseId: 'barbell-bench-press', sets: 3, reps: '8', restSec: 60 }] }); ok(r.s === 201 && !r.j.plan.generation, 'plans built by hand are unchanged', r);
const ppl = (await beg('POST', '/plans/generate', { environment: 'gym', focus: 'Push/Pull/Legs', durationMin: 45, daysPerWeek: 6 })).j; ok(ppl.sessions?.length === 3 && new Set(ppl.sessions.flatMap((s) => s.scheduledDays)).size === 6, 'push/pull/legs gives three workouts over six days', ppl);
const before = (await beg('GET', '/plans')).j.plans.length; r = await beg('POST', '/plans/batch', { plans: ppl.sessions }); ok(r.s === 403 && r.j.upgradeRequired && (await beg('GET', '/plans')).j.plans.length === before, 'over the free limit nothing is half-saved', r);
ok((await beg('POST', '/plans/batch', { plans: [] })).s === 400 && (await beg('POST', '/plans/batch', { plans: Array(4).fill(b) })).s === 400, 'batch size is limited');

// ---------- circuit, history, limits ----------
const run = await person('Rhea', { experience: 'Intermediate', goal: 'Endurance', location: 'Home', availableEquipment: ['Bodyweight', 'Pull-Up Bar'], limitations: 'bad left knee' });
r = await run('GET', '/plans'); ok(r.j.plans?.[0]?.kind === 'circuit' && r.j.plans[0].circuit.rounds >= 2, 'endurance starter is a real circuit', r.j.plans?.[0]);
r = await run('POST', '/plans/generate', {}); const c = r.j.sessions?.[0]; ok(c?.kind === 'circuit' && c.exercises.every((e) => e.durationSec) && !c.exercises.some((e) => /jump|pistol|wall-sit|high-knees|burpee|skater/.test(e.exerciseId)), 'knee note keeps jumps and deep knee work out', c?.exercises?.map((e) => e.exerciseId));
r = await run('POST', '/plans/batch', { plans: [c] }); ok(r.s === 201 && r.j.plans[0].kind === 'circuit' && r.j.plans[0].exercises[0].durationSec, 'circuit saves and stays a circuit', r);

const ago = (d) => new Date(Date.now() - d * 86_400_000).toISOString(), work = (id, reps, kg = 0) => ({ exerciseId: id, exerciseName: lib.get(id).name, muscleGroup: lib.get(id).muscleGroup, sets: reps.map((n) => ({ reps: n, weightKg: kg, completed: true })) });
const hist = await person('Hana', { experience: 'Intermediate', goal: 'Muscle building', location: 'Home', availableEquipment: ['Bodyweight'] });
for (const d of [9, 5]) { r = await hist('POST', '/workouts', { clientId: `g-${d}-${sfx}`, title: 'Home', durationSec: 1500, completedAt: ago(d), exercises: [work('push-up', [15, 15, 15]), work('dead-bug', [12, 12])] }); ok(r.s === 201, `log workout ${d} days ago`, r); }
r = await hist('POST', '/plans/generate', { environment: 'home_none', durationMin: 45 }); const up = r.j.sessions?.[0]?.exercises.find((e) => e.exerciseId === 'wide-grip-push-up'); ok(up && /next step up/.test(up.why), 'logged push-ups at the top twice lead to the harder version', r.j.sessions?.[0]?.exercises?.map((e) => e.exerciseName));
r = await hist('PUT', '/profile', { workoutPrefs: { avoidExerciseIds: ['wide-grip-push-up'], trainingDays: ['Tue', 'Fri'] } }); ok(r.s === 200 && r.j.user.profile.workoutPrefs.avoidExerciseIds.length === 1 && r.j.user.profile.workoutPrefs.autoRest === true, 'avoid list and training days saved with other preferences kept', r);
r = await hist('POST', '/plans/generate', { environment: 'home_none', durationMin: 45 }); ok(!r.j.sessions[0].exercises.some((e) => e.exerciseId === 'wide-grip-push-up') && r.j.sessions[0].scheduledDays.join() === 'Tue,Fri', 'avoided exercise stays out and training days are used', r.j.sessions?.[0]);
ok((await hist('PUT', '/profile', { workoutPrefs: { trainingDays: ['Someday'] } })).s === 400, 'invalid training days refused'); ok((await hist('PUT', '/profile', { goal: 'Athletic performance' })).s === 200, 'athletic performance is a valid goal');
r = await hist('POST', '/ai/workout-plan', { location: 'Home', split: 'Full Body' }); ok([200, 503].includes(r.s), `AI planner answers cleanly (${r.s})`, r);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

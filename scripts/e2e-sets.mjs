/** Plans with their own repetitions and weight for every set, over the real API: saving, reopening, editing, older apps, older plans, bad input. */
const B = process.env.BASE || process.argv[2] || 'http://127.0.0.1:3055'; let bad = 0;
const ok = (c, m, x) => { if (!c) { bad++; process.exitCode = 1; } console.log(c ? 'ok  ' : 'FAIL', m, c ? '' : JSON.stringify(x)?.slice(0, 600)); };
let token = ''; const call = async (method, path, body) => { const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
token = (await call('POST', '/api/auth/signup', { name: 'Sets Test', email: `sets${Date.now()}@t.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift', startTrial: true })).token;
await call('PUT', '/api/profile', { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, onboardingCompleted: true });
const bench = (x) => ({ exerciseId: 'barbell-bench-press', restSec: 90, ...x }), plan = (ex, o = {}) => ({ title: 'Mine', split: 'Custom', scheduledDays: ['Mon'], exercises: ex, ...o });
const make = async (x) => call('POST', '/api/plans', plan([bench(x)]));

const sets = [{ reps: 12, weightKg: 0 }, { reps: 10, weightKg: 62.5 }, { reps: 8 }];
const a = await make({ setTargets: sets }); const e = a.plan?.exercises[0];
ok(a.status === 201 && same(e.setTargets, sets), 'three sets are stored as sent: 0 stays 0, a missing weight stays missing', a); ok(e.sets === 3 && e.reps === '12, 10, 8' && e.suggestedWeightKg === 62.5, 'the older fields follow from them', e);
ok(same((await call('GET', '/api/plans')).plans.find((p) => p.id === a.plan.id).exercises[0], e), 'and come back the same');
const blank = (await make({ sets: 3, reps: '', setTargets: [{}, {}, {}] })).plan?.exercises[0]; ok(same(blank?.setTargets, [{}, {}, {}]) && /\d-\d/.test(blank.reps), 'empty sets stay empty, with the library’s range as the guide', blank);
const nothing = (await make({ sets: 3 })).plan?.exercises[0]; ok(nothing?.setTargets === undefined && nothing.sets === 3 && /\d-\d/.test(nothing.reps), 'no repetitions at all is the library’s range, not 10', nothing);

const older = (await make({ sets: 4, reps: '8-12', suggestedWeightKg: 60 })).plan; ok(older.exercises[0].setTargets === undefined && older.exercises[0].reps === '8-12' && older.exercises[0].suggestedWeightKg === 60, 'a plan from an older app is stored as before', older);
const ren = await call('PUT', `/api/plans/${a.plan.id}`, { title: 'Renamed' }); ok(ren.plan?.title === 'Renamed' && same(ren.plan.exercises[0].setTargets, sets), 'renaming a plan keeps its sets', ren);
const more = await call('PUT', `/api/plans/${a.plan.id}`, { exercises: [{ ...e, sets: 5 }] }); ok(more.plan?.exercises[0].sets === 5 && more.plan.exercises[0].setTargets === undefined, 'an older app that changes the number of sets gets what it asked for', more);
const ten = await call('PUT', `/api/plans/${a.plan.id}`, { exercises: [{ ...e, reps: '10' }] }); ok(ten.plan?.exercises[0].reps === '10' && ten.plan.exercises[0].setTargets === undefined, 'and so does one that changes the repetitions', ten);
const back = await call('PUT', `/api/plans/${a.plan.id}`, { exercises: [bench({ setTargets: [{ reps: 5, weightKg: 80 }] })] }); ok(same(back.plan?.exercises[0].setTargets, [{ reps: 5, weightKg: 80 }]) && back.plan.exercises[0].sets === 1 && back.plan.exercises[0].reps === '5', 'editing replaces the sets', back);

for (const [name, x] of [['0 repetitions', { setTargets: [{ reps: 0 }] }], ['a negative weight', { setTargets: [{ reps: 5, weightKg: -5 }] }], ['1001 kg', { setTargets: [{ weightKg: 1001 }] }], ['words', { setTargets: [{ reps: 'ten' }] }], ['21 sets', { setTargets: Array.from({ length: 21 }, () => ({ reps: 5 })) }], ['no number of sets', { reps: '10' }]]) { const r = await make(x); ok(r.status === 400 && r.error, `${name} is refused with a reason (${r.error})`, r); }
const plank = (await call('POST', '/api/plans', plan([{ exerciseId: 'barbell-bench-press', restSec: 60, reps: '8 per side', setTargets: [{ reps: 8 }, { reps: 8 }] }]))).plan?.exercises[0]; ok(plank?.reps === '8 per side' && plank.setTargets?.length === 2, 'words after the number are kept', plank);

// The plan feeds the multi-week programme and the next-weight suggestions, which read only the older fields.
const p = (await make({ setTargets: [{ reps: 12, weightKg: 50 }, { reps: 10, weightKg: 55 }, { reps: 8, weightKg: 60 }] })).plan, prog = await call('POST', '/api/training/programme', { planId: p.id, weeks: 4 }); ok(prog.programme?.id && prog.currentWeek?.exercises?.[0]?.sets === 3, 'a multi-week programme works with such a plan', prog);
const done = await call('POST', '/api/workouts', { planId: p.id, title: p.title, durationSec: 600, exercises: [{ exerciseId: 'barbell-bench-press', exerciseName: 'Barbell Bench Press', muscleGroup: 'Chest', sets: [{ reps: 12, weightKg: 50, completed: true }, { reps: 10, weightKg: 55, completed: true }, { reps: 0, weightKg: 0, completed: false }] }] }); ok(done.status === 201, 'a workout with a set left undone is saved', done);
const rec = await call('GET', '/api/training/recommendations'); ok(rec.recommendations?.length === 1, 'and is followed by a suggestion', rec);
console.log(bad ? `${bad} FAILED` : 'ALL OK');

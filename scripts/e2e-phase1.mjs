// End-to-end checks: back-off sets, exercise notes, remembered rest, workout summary, dashboard data and layout.
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL', m, x !== undefined ? JSON.stringify(x).slice(0, 500) : ''); } };
const mk = () => { let cookie = ''; return async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { s: r.status, j };
}; };
const A = mk(), B = mk(), anon = mk(), sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const ago = (h) => new Date(Date.now() - h * 3600_000).toISOString();
let r;
for (const [c, n] of [[A, 'a'], [B, 'b']]) { r = await c('POST', '/auth/signup', { name: 'Phase One', email: `p1${n}${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup ' + n, r.j); }
await A('PUT', '/profile', { experience: 'Beginner', goal: 'Muscle building', location: 'Gym', daysPerWeek: 2, sessionDurationMin: 45, onboardingCompleted: true });
const ex = (await A('GET', '/exercises')).j.exercises.find((e) => e.id === 'barbell-back-squat') ?? (await A('GET', '/exercises')).j.exercises[0];
const plan = (await A('GET', '/plans')).j.plans[0];

// remembered rest
r = await anon('PUT', `/exercises/${ex.id}/rest`, { restSec: 120 }); ok(r.s === 401, 'rest needs sign-in', r.s);
for (const bad of [5, 901, 90.5, '90', undefined]) { r = await A('PUT', `/exercises/${ex.id}/rest`, { restSec: bad }); ok(r.s === 400, `rest ${bad} refused`, r.s); }
r = await A('PUT', '/exercises/not-real/rest', { restSec: 90 }); ok(r.s === 404, 'unknown exercise refused', r.s);
r = await A('PUT', `/exercises/${ex.id}/rest`, { restSec: 180 }); ok(r.s === 200 && r.j.rest[ex.id] === 180, 'rest remembered', r.j);
await A('PUT', `/exercises/${ex.id}/rest`, { restSec: 150 });
r = await A('GET', '/exercises/prefs'); ok(r.j.rest[ex.id] === 150 && Array.isArray(r.j.favorites), 'latest rest kept once', r.j);
r = await B('GET', '/exercises/prefs'); ok(Object.keys(r.j.rest).length === 0, 'rest is private to each person', r.j);
r = await A('PUT', `/exercises/${ex.id}/rest`, { restSec: null }); ok(r.s === 200 && !(ex.id in r.j.rest), 'null goes back to the plan', r.j);

// workouts with note and back-off set
const work = (id, reps, when, note) => ({ clientId: `p1-${id}-${sfx}`, planId: plan.id, title: plan.title, durationSec: 2400, completedAt: ago(when), exercises: [{ exerciseId: ex.id, exerciseName: ex.name, muscleGroup: ex.muscleGroup, ...(note ? { note } : {}), sets: [
  { weightKg: 20, reps: 10, completed: true, type: 'warmup' }, ...[1, 2, 3].map(() => ({ weightKg: 60, reps, completed: true, type: 'normal' })), { weightKg: 50, reps: 12, completed: true, type: 'backoff' }] }] });
r = await A('POST', '/workouts', work('one', 8, 50, '  Heels on plates ')); ok(r.s === 201 && r.j.session.exercises[0].note === 'Heels on plates' && r.j.session.exercises[0].sets[4].type === 'backoff', 'note and back-off set stored', r.j?.session?.exercises);
const first = r.j.session.id;
r = await A('GET', `/workouts/previous?exerciseIds=${ex.id}`); ok(r.j.previous[ex.id].note === 'Heels on plates' && r.j.previous[ex.id].topSet.weightKg === 60, 'last note comes back with last performance', r.j);
r = await A('POST', '/workouts', work('two', 10, 0)); const second = r.j.session.id;
ok(r.j.session.totalSets === 4, 'warm-up not counted, back-off counted', r.j.session.totalSets);
r = await A('GET', `/workouts/${second}/summary`); const s = r.j.summary;
ok(r.s === 200 && s.exercises[0].trend === 'up' && /60 kg × 10, up from 60 kg × 8/.test(s.exercises[0].note), 'summary compares with last time', s);
ok(s.previousSession.repsChange === 6 && s.previousSession.volumeChangeKg === 360, 'same workout compared', s.previousSession);
ok(s.muscles.length > 0 && s.muscles[0].sets > 0 && s.consistency.weeklyTarget === 2, 'muscles and consistency', s);
r = await A('GET', `/workouts/${first}/summary`); ok(r.j.summary.exercises[0].trend === 'first' && r.j.summary.previousSession === null, 'an older workout is not compared with a newer one', r.j.summary);
r = await B('GET', `/workouts/${second}/summary`); ok(r.s === 404, "someone else's workout is not visible", r.s);

// dashboard
r = await A('GET', '/today'); const t = r.j;
ok(t.week.days.length === 7 && t.week.days.filter((d) => d.isToday).length === 1 && t.week.days.find((d) => d.isToday).workouts === 1, 'week strip has today\'s workout', t.week);
ok(t.week.streakDays >= 1 && t.records.length === 1 && t.records[0].previousE1RM < t.records[0].estimated1RM, 'streak and an improved record', { w: t.week.streakDays, r: t.records });
ok(t.water && t.water.ml === 0 && t.water.goalMl > 0 && Array.isArray(t.schedule) && t.layout.order[0] === 'week', 'water, schedule, default layout', { w: t.water, l: t.layout });
r = await B('GET', '/today'); ok(r.j.records.length === 0 && r.j.week.streakDays === 0 && r.j.coach === null, 'a new person sees no invented records, streak or advice', r.j);
r = await A('PUT', '/today/layout', { order: ['water', 'week', 'bogus'], hidden: ['level', 'bogus'] }); ok(r.s === 200 && r.j.layout.order[0] === 'water' && r.j.layout.hidden.join() === 'level' && !r.j.layout.order.includes('bogus'), 'layout saved and cleaned', r.j);
r = await A('GET', '/today'); ok(r.j.layout.order[0] === 'water' && r.j.layout.hidden.includes('level'), 'layout comes back');
r = await A('PUT', '/today/layout', { order: 'x' }); ok(r.s === 400, 'bad layout refused', r.s);
r = await anon('PUT', '/today/layout', { order: [], hidden: [] }); ok(r.s === 401, 'layout needs sign-in');
console.log(`e2e-phase1: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

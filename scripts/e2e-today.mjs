// End-to-end checks for GET /today (decision, setup states, done-after-workout, isolation between people).
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); } };
const mk = () => { let cookie = ''; return async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { s: r.status, j };
}; };
const A = mk(), B = mk(), anon = mk();
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const todayDay = DAYS[new Date().getUTCDay()]; // UTC is fine for a new account whose timezone defaults to UTC
const otherDay = DAYS[(new Date().getUTCDay() + 3) % 7];

let r = await anon('GET', '/today'); ok(r.s === 401, 'needs sign-in', r.s);
r = await A('POST', '/auth/signup', { name: 'Today A', email: `ta${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup A', r.j);
r = await B('POST', '/auth/signup', { name: 'Today B', email: `tb${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup B');

r = await A('GET', '/today'); ok(r.s === 200 && r.j.decision.action === 'set_up' && r.j.decision.workout === null, 'new account is asked to set up, no invented workout', r.j?.decision);
await A('PUT', '/profile', { experience: 'Beginner', goal: 'Muscle building', location: 'Gym', daysPerWeek: 3, sessionDurationMin: 45, onboardingCompleted: true });
// Finishing onboarding creates a starter plan from the person's own answers; Today uses it rather than inventing anything.
r = await A('GET', '/today'); ok(['train', 'train_lighter', 'optional', 'rest'].includes(r.j.decision.action) && (r.j.decision.workout === null || r.j.decision.workout.planId), 'after onboarding Today works from the saved plan', r.j?.decision);
const starter = (await A('GET', '/plans')).j.plans;
for (const p of starter) await A('DELETE', `/plans/${p.id}`);
r = await A('GET', '/today'); ok(r.j.decision.action === 'set_up' && /first workout plan/i.test(r.j.decision.headline) && r.j.decision.workout === null, 'no plan -> create a plan, nothing invented', r.j?.decision);

const exs = (await A('GET', '/exercises')).j.exercises;
const body = (title, days) => ({ title, scheduledDays: days, exercises: [{ exerciseId: exs[0].id, sets: 3, reps: '8', restSec: 90 }, { exerciseId: exs[1].id, sets: 3, reps: '10', restSec: 90 }] });
r = await A('POST', '/plans', body('Today Plan', [todayDay])); ok(r.s === 201, 'plan scheduled today', r.j); const planA = r.j.plan.id;
r = await A('POST', '/plans', body('Other Plan', [otherDay])); ok(r.s === 201, 'second plan');
r = await A('GET', '/today');
ok(r.s === 200 && ['train', 'train_lighter'].includes(r.j.decision.action) && r.j.decision.workout.planId === planA, 'scheduled plan is recommended', r.j?.decision);
ok(r.j.decision.reasons.length >= 1 && r.j.decision.reasons.length <= 3 && r.j.decision.weekly.target === 3, 'short reasons and weekly target', r.j?.decision);
ok(r.j.decision.alternatives.every((a) => a.planId !== planA), 'alternatives are other existing plans only');
ok(r.j.nutrition === null && Array.isArray(r.j.recent) && r.j.recent.length === 0, 'no nutrition goal -> null, no fake recent workouts', { n: r.j.nutrition, rc: r.j.recent });
ok(r.j.milestones && r.j.milestones.level.level >= 1, 'milestones present');

r = await A('POST', '/workouts', { clientId: `today-${sfx}`, planId: planA, title: 'Today Plan', durationSec: 2400, exercises: [{ exerciseId: exs[0].id, exerciseName: exs[0].name, muscleGroup: exs[0].muscleGroup, sets: [1, 2, 3].map(() => ({ weightKg: 40, reps: 8, completed: true, type: 'normal' })) }] });
ok(r.s === 201, 'workout logged', r.j);
r = await A('GET', '/today'); ok(r.j.decision.action === 'done' && r.j.decision.workout === null && r.j.decision.weekly.done === 1, 'after training: done for today', r.j?.decision);
ok(r.j.recent.length === 1 && r.j.recent[0].title === 'Today Plan', 'recent workout listed', r.j.recent);

r = await B('GET', '/today'); ok(r.j.decision.action === 'set_up' && r.j.recent.length === 0, "other people's data never leaks in", r.j?.decision);
console.log(`e2e-today: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

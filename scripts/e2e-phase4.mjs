// Phase 4 end to end: units, workout preferences, activity and consistency, notification choices, password change and signing out other devices.
// Usage: node scripts/e2e-phase4.mjs http://127.0.0.1:3057   (server started on an empty test database)
const BASE = process.argv[2] ?? process.env.BASE ?? 'http://127.0.0.1:3057';
let pass = 0, fail = 0;
const ok = (c, label, extra = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'ok  ' : 'FAIL'} ${label}${c ? '' : ` ${extra}`}`); };
const TZ = 'Africa/Lagos';
const call = async (method, path, { body, token } = {}) => {
  const r = await fetch(`${BASE}${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', 'X-Timezone': TZ, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { j = { raw: t }; }
  return { s: r.status, b: j };
};
const run = Date.now().toString(36);
const email = (n) => `p4-${n}-${run}@example.com`;
const signup = async (n) => (await call('POST', '/api/auth/signup', { body: { name: `Phase Four ${n}`, email: email(n), password: 'phasefour1', confirmPassword: 'phasefour1' } })).b.token;
const login = (n, password) => call('POST', '/api/auth/login', { body: { email: email(n), password } });

const a = await signup('a'), b = await signup('b');
ok(Boolean(a && b), 'two accounts');
for (const t of [a, b]) await call('PUT', '/api/profile', { token: t, body: { daysPerWeek: 2 } });

// ---------- units and workout preferences ----------
const put = (body, token = a) => call('PUT', '/api/profile', { body, token });
let r = await put({ units: { weight: 'lb' } });
ok(r.s === 200 && r.b.user.profile.units.weight === 'lb' && r.b.user.profile.units.length === 'cm', 'weight unit saved, length keeps its default', JSON.stringify(r.b));
r = await put({ units: { length: 'in' } });
ok(r.b.user.profile.units.weight === 'lb' && r.b.user.profile.units.length === 'in', 'changing one unit keeps the other');
ok((await put({ units: { weight: 'stone' } })).s === 400 && (await put({ units: 'lb' })).s === 400, 'unknown units refused');
r = await put({ workoutPrefs: { defaultRestSec: 180 } });
ok(r.b.user.profile.workoutPrefs.defaultRestSec === 180 && r.b.user.profile.workoutPrefs.autoRest === true, 'default rest saved');
r = await put({ workoutPrefs: { autoRest: false } });
ok(r.b.user.profile.workoutPrefs.defaultRestSec === 180 && r.b.user.profile.workoutPrefs.autoRest === false, 'automatic rest saved on its own');
ok((await put({ workoutPrefs: { defaultRestSec: 5 } })).s === 400 && (await put({ workoutPrefs: { autoRest: 'no' } })).s === 400, 'bad workout preferences refused');
r = await put({ name: 'Phase Four Renamed' });
ok(r.b.user.profile.units.weight === 'lb' && r.b.user.profile.workoutPrefs.defaultRestSec === 180, 'a profile edit leaves preferences alone');
ok((await call('GET', '/api/auth/me', { token: b })).b.user.profile.units === undefined, 'other accounts are untouched');

// ---------- a history in pounds: 135 lb for the top of the range, twice ----------
const LB = 0.45359237, kg = (lb) => Math.round(lb * LB * 100) / 100;
const exercises = (await call('GET', '/api/exercises', { token: a })).b.exercises;
const bench = exercises.find((e) => /barbell/i.test(e.equipment) && e.muscleGroup === 'Chest') ?? exercises.find((e) => /barbell/i.test(e.equipment));
const log = (daysAgo, lb, reps, token = a) => call('POST', '/api/workouts', { token, body: {
  clientId: `p4-${run}-${daysAgo}-${token.slice(-6)}`, title: 'Bench day', durationSec: 2700, startedAt: new Date(Date.now() - daysAgo * 86_400_000 - 2_700_000).toISOString(), completedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  exercises: [{ exerciseId: bench.id, exerciseName: bench.name, muscleGroup: bench.muscleGroup, sets: [1, 2, 3].map((n) => ({ setNumber: n, reps, weightKg: kg(lb), completed: true, type: 'normal', rpe: 7 })) }],
} });
for (const d of [6, 3]) ok([200, 201].includes((await log(d, 135, 12)).s), `workout ${d} days ago saved`);
for (const d of [6, 3]) await log(d, 135, 12, b);
const rec = async (token) => { const x = (await call('GET', '/api/training/recommendations', { token })).b; return (x.recommendations ?? x.items ?? []).find((i) => i.exerciseId === bench.id); };
const ra = await rec(a), rb = await rec(b);
ok(ra?.action === 'increase_weight' && Math.abs(ra.nextWeightKg / LB - 140) < 0.02, 'pounds: the next target is 140 lb', JSON.stringify(ra));
ok(rb?.action === 'increase_weight' && Math.abs(rb.nextWeightKg % 2.5) < 1e-9, 'kilograms: the next target is a multiple of 2.5 kg', JSON.stringify(rb));
r = await call('GET', '/api/workouts', { token: a });
ok(r.b.sessions[0].exercises[0].sets[0].weightKg === 61.23, 'the log itself stays in kilograms');

// ---------- activity ----------
ok((await call('GET', '/api/progress/activity')).s === 401, 'activity needs a sign-in');
r = await call('GET', '/api/progress/activity', { token: a });
ok(r.s === 200 && r.b.calendar.length === 371 && r.b.calendar.filter((d) => d.kind === 'workout').length === 2, 'a year of days, two of them trained');
ok(r.b.consistency.score === null && r.b.consistency.status === 'insufficient_data', 'no score before three full weeks');
const ms = Object.fromEntries(r.b.milestones.map((m) => [m.id, m]));
ok(ms.workouts.value === 2 && ms.workouts.reached === 1 && ms.workouts.next === 5 && ms.volume.unit === 'lb' && Math.abs(ms.volume.value - 2 * 3 * 12 * 135) < 5, 'milestones counted from the log, volume in pounds', JSON.stringify(ms));
const manual = await call('POST', '/api/cardio', { token: a, body: { activity: 'running', durationSec: 1200, distanceKm: 3, date: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), startedAt: new Date(Date.now() - 86_400_000).toISOString() } });
if ([200, 201].includes(manual.s)) { r = await call('GET', '/api/progress/activity', { token: a }); ok(r.b.calendar.filter((d) => d.kind === 'cardio').length === 1, 'cardio shows up as its own kind'); }
else console.log(`info cardio not logged (${manual.s} ${JSON.stringify(manual.b).slice(0, 160)})`);
ok((await call('GET', '/api/progress/activity', { token: b })).b.milestones.find((m) => m.id === 'volume').unit === 'kg', 'each account sees its own numbers');

// ---------- notification choices ----------
r = await call('GET', '/api/notifications/preferences', { token: a });
const ids = r.b.categories.map((c) => c.id);
ok(['consistency', 'coach_tip', 'schedule_update'].every((c) => ids.includes(c)), 'three new kinds of notification can be chosen');
r = await call('PUT', '/api/notifications/preferences', { token: a, body: { disabled: ['coach_tip', 'consistency', 'security'] } });
ok(r.b.preferences.disabled.includes('coach_tip') && !r.b.preferences.disabled.includes('security'), 'they can be switched off; security notices cannot');

// ---------- a shared workout uses its owner's unit ----------
const sid = (await call('GET', '/api/workouts', { token: a })).b.sessions[0].id;
r = await call('POST', `/api/workouts/${sid}/share`, { token: a, body: {} });
const path = r.b.url ? new URL(r.b.url, BASE).pathname : r.b.path;
if (path) { const html = await (await fetch(`${BASE}${path}`)).text(); ok(/135 lb × 12/.test(html) && !/\d kg/.test(html), 'a shared workout reads in pounds'); } else ok(false, 'share link', JSON.stringify(r));

// ---------- account security ----------
r = await call('GET', '/api/account/security', { token: a });
ok(r.b.hasPassword === true && r.b.google === false && !('passwordHash' in r.b), 'sign-in methods without secrets');
const phone = (await login('a', 'phasefour1')).b.token;
ok((await call('GET', '/api/plans', { token: phone })).s === 200, 'a second device is signed in');
const change = (body, token = a) => call('POST', '/api/account/password', { token, body });
r = await change({ currentPassword: 'wrong-one1', newPassword: 'brandnew22', confirmNewPassword: 'brandnew22' });
ok(r.s === 400 && r.b.field === 'currentPassword', 'wrong current password refused', JSON.stringify(r));
ok((await change({ currentPassword: 'phasefour1', newPassword: 'short', confirmNewPassword: 'short' })).b.field === 'newPassword', 'weak password refused');
ok((await change({ currentPassword: 'phasefour1', newPassword: 'phasefour1', confirmNewPassword: 'phasefour1' })).b.field === 'newPassword', 'the same password refused');
ok((await change({ currentPassword: 'phasefour1', newPassword: 'brandnew22', confirmNewPassword: 'brandnew23' })).b.field === 'confirmNewPassword', 'mismatch refused');
ok((await call('GET', '/api/plans', { token: phone })).s === 200, 'refused attempts sign nobody out');
r = await change({ currentPassword: 'phasefour1', newPassword: 'brandnew22', confirmNewPassword: 'brandnew22' });
const fresh = r.b.token;
ok(r.s === 200 && Boolean(fresh), 'password changed');
ok((await call('GET', '/api/plans', { token: fresh })).s === 200, 'this device stays signed in');
ok((await call('GET', '/api/plans', { token: phone })).s === 401 && (await call('GET', '/api/plans', { token: a })).s === 401, 'every older session has ended');
ok((await login('a', 'phasefour1')).s === 401, 'the old password no longer works');
const second = (await login('a', 'brandnew22')).b.token;
ok(Boolean(second), 'the new password works');
r = await call('GET', '/api/notifications', { token: fresh });
ok(r.b.notifications.some((n) => n.category === 'security' && /password was changed/i.test(n.title)), 'a security notice was created');
r = await call('POST', '/api/account/sign-out-others', { token: fresh, body: {} });
ok(r.s === 200 && (await call('GET', '/api/plans', { token: r.b.token })).s === 200 && (await call('GET', '/api/plans', { token: second })).s === 401, 'signing out other devices keeps this one');
ok((await call('GET', '/api/plans', { token: b })).s === 200, 'other people are not signed out');
ok((await call('POST', '/api/account/sign-out-others')).s === 401 && (await call('POST', '/api/account/password')).s === 401, 'both need a sign-in');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

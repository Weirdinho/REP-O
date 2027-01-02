// Sends malformed input to every API route and tries to reach another person's data. Nothing may answer with a server error, and nothing may leak or change.
// Usage: node scripts/e2e-security.mjs http://127.0.0.1:3057   (server started on an empty test database with REQUESTS_PER_MINUTE=100000; Node 22.18+ because it reads the TypeScript route list)
import { listRoutes } from '../src/server/routes/walk.ts';
const BASE = process.argv[2] ?? process.env.BASE ?? 'http://127.0.0.1:3057';
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'ok  ' : 'FAIL'} ${label}${c || extra === undefined ? '' : ` ${JSON.stringify(extra).slice(0, 1500)}`}`); };
const call = async (method, path, { body, raw, token } = {}) => {
  const r = await fetch(`${BASE}${path}`, { method, redirect: 'manual', headers: { ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }), 'X-Requested-With': 'REPWISE-App', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: method === 'GET' ? undefined : raw ?? (body === undefined ? undefined : JSON.stringify(body)), signal: AbortSignal.timeout(20_000) });
  const t = path.split('?')[0].endsWith('/stream') ? (await r.body?.cancel(), '') : await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* not json */ }
  return { s: r.status, b: j, t };
};
const run = Date.now().toString(36);
const signup = async (n) => (await call('POST', '/api/auth/signup', { body: { name: `Security ${n}`, email: `sec-${n}-${run}@example.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift' } })).b;
const A = await signup('a'), B = await signup('b'), F = await signup('f');
ok(Boolean(A.token && B.token && F.token), 'three accounts');

const routes = listRoutes();
// ---------- 1. without signing in ----------
const open = [];
for (const r of routes.filter((x) => x.user || x.admin)) { const x = await call(r.method, r.path.replace(/:\w+/g, 'some-id'), { body: {} }); if (x.s !== 401) open.push([r.method, r.path, x.s]); }
ok(open.length === 0, `${routes.filter((x) => x.user || x.admin).length} protected routes answer 401 without a session`, open);
const asUser = [];
for (const r of routes.filter((x) => x.admin)) { const x = await call(r.method, r.path.replace(/:\w+/g, 'some-id'), { body: {}, token: A.token }); if (x.s !== 401) asUser.push([r.method, r.path, x.s]); }
ok(asUser.length === 0, 'a member session opens no administrator route', asUser);
// The malformed requests are sent as a Pro member, so they get past the plan check and into the code behind it.
const at = Date.now(), up = await fetch(`${BASE}/api/webhooks/revenuecat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.REVENUECAT_WEBHOOK_SECRET ?? 'whsec-e2e-1234567890'}` }, body: JSON.stringify({ api_version: '1.0', event: { id: `sec-${run}`, type: 'INITIAL_PURCHASE', app_user_id: F.user.id, product_id: 'repwise_pro_annual', store: 'PLAY_STORE', environment: 'SANDBOX', period_type: 'TRIAL', entitlement_ids: ['pro'], event_timestamp_ms: at, purchased_at_ms: at - 1000, expiration_at_ms: at + 6048e5 } }) });
ok(up.status < 300 && (await call('GET', '/api/auth/me', { token: F.token })).b.user.planTier === 'pro', 'the third account is Pro', up.status);
const [h, , s] = A.token.split('.'), forged = Buffer.from(JSON.stringify({ sub: B.user.id, role: 'admin', kind: 'user', ver: 0, exp: 9e9 })).toString('base64url');
for (const [n, t] of [['forged payload', `${h}.${forged}.${s}`], ['no signature', `${h}.${forged}.`], ['alg none', `${Buffer.from('{"alg":"none"}').toString('base64url')}.${forged}.`]]) ok((await call('GET', '/api/plans', { token: t })).s === 401, `${n} token refused`);

// ---------- 2. malformed input on every route ----------
const LONG = 'x'.repeat(4_000), OP = { $gt: '' };
const KEYS = ['name', 'title', 'email', 'password', 'date', 'id', 'exercises', 'items', 'weightKg', 'reps', 'message', 'category', 'units', 'workoutPrefs', 'dashboard', 'order', 'hidden', 'exerciseId', 'mealId', 'meal', 'quantity', 'startedAt', 'completedAt', 'durationSec', 'disabled', 'quietHours', 'timezone', 'soreness', 'token', 'code', 'handle', 'scheduledDays', 'activity', 'grams', 'image', 'action', 'feedback', 'favorite', 'restSec', 'days', 'conversationId', 'planId', 'sex', 'objective', 'kind', 'target', 'startDate', 'endDate', 'metric'];
const all = (v) => Object.fromEntries(KEYS.map((k) => [k, v]));
const BODIES = [['empty', {}], ['operators', all(OP)], ['arrays', all([[], null, OP])], ['null', all(null)], ['long text', all(LONG)], ['negative', all(-1)], ['huge', all(1e308)], ['true', all(true)], ['nested', all({ exercises: [{ sets: [{ weightKg: OP }] }], length: -1 })], ['list items', { ...all('a'), exercises: [null, 5, { sets: 'x' }, { exerciseId: OP, sets: [null, { reps: 'NaN' }] }], items: [null, { grams: OP }] }], ['array body', []], ['date', all('2026-02-31')]];
const SKIP = new Set(['POST /api/auth/logout', 'POST /api/account/delete', 'POST /api/account/sign-out-others', 'POST /api/auth/signup']); // these end the session; sign-up shares the hourly limit with the other suites
const QUERIES = ['', '?limit=-5&before=never&date[$gt]=&q[$regex]=.*&range=1e99&from=x&to=y&page=NaN&screen[]=a&exerciseIds[$ne]=1&category=%00&days=-1&week=2026-99-99'];
const broken = [], slow = [], seen = {};
const check = async (r, label, opts, q = '') => {
  const path = r.path.replace(/:\w+/g, label === 'operators' ? '%7B%22%24gt%22%3A%22%22%7D' : label === 'long text' ? 'x'.repeat(3000) : 'missing-id') + q, t0 = Date.now();
  const x = await call(r.method, path, { token: F.token, ...opts }).catch((e) => ({ s: 0, t: String(e) }));
  seen[x.s] = (seen[x.s] ?? 0) + 1;
  if (x.s === 0 || x.s === 500 || x.s === 501) broken.push([r.method, r.path, label, x.s, String(x.t).slice(0, 100)]);
  if (Date.now() - t0 > 3000) slow.push([r.method, r.path, label, Date.now() - t0]);
};
for (const r of routes.filter((x) => !x.admin && !SKIP.has(`${x.method} ${x.path}`))) {
  if (r.method === 'GET') for (const q of QUERIES) await check(r, q ? 'odd query' : 'plain', {}, q);
  else { for (const [label, body] of BODIES) await check(r, label, { body }); await check(r, 'broken json', { raw: '{"a":' }); }
}
ok(broken.length === 0, 'no route fails with a server error on malformed input', broken);
ok((seen[401] ?? 0) < 30 && (seen[429] ?? 0) < 60, 'the malformed requests really reached the routes', seen);
ok((await call('GET', '/api/plans', { token: F.token })).s === 200, 'the session survived them');
if (broken.length) for (const b of broken) console.log('     ', b.join(' '));
console.log(`     answers: ${JSON.stringify(seen)}`);
ok(slow.length === 0, 'no malformed request takes longer than three seconds', slow);
const leaked = (await call('POST', '/api/plans', { raw: '{"a":', token: F.token })).t;
ok(!/node_modules|at \w+ \(|SyntaxError/.test(leaked), 'errors show no stack trace', leaked.slice(0, 200));

// ---------- 3. another person's data ----------
const ex = (await call('GET', '/api/exercises')).b.exercises[0], now = new Date().toISOString(), today = now.slice(0, 10);
const plan = (await call('POST', '/api/plans', { token: A.token, body: { title: 'Private plan', split: 'Custom', goal: 'Strength', experience: 'Intermediate', location: 'Gym', durationMin: 30, scheduledDays: [], exercises: [{ exerciseId: ex.id, exerciseName: ex.name, targetMuscles: [ex.muscleGroup], sets: 2, reps: '8', restSec: 90 }] } })).b;
const workout = (await call('POST', '/api/workouts', { token: A.token, body: { clientId: `sec-${run}`, title: 'Private workout', durationSec: 1800, completedAt: now, exercises: [{ exerciseId: ex.id, exerciseName: ex.name, muscleGroup: ex.muscleGroup, sets: [{ setNumber: 1, reps: 8, weightKg: 60, completed: true, type: 'normal' }] }] } })).b;
const cardio = (await call('POST', '/api/cardio', { token: A.token, body: { activity: 'running', notes: 'Private run', durationSec: 1200, distanceKm: 3 } })).b;
const rice = (await call('GET', '/api/nutrition/foods?q=rice', { token: A.token })).b.foods?.[0];
const food = (await call('POST', '/api/nutrition/log', { token: A.token, body: { date: today, meal: 'lunch', foodId: rice?.id, servingGrams: 150, quantity: 1 } })).b;
const notes = (await call('GET', '/api/notifications', { token: A.token })).b.notifications ?? [];
const ids = [plan.plan?.id, workout.session?.id, cardio.session?.id ?? cardio.id, food.entry?.id ?? food.entries?.[0]?.id, notes[0]?.id].filter(Boolean);
ok(ids.length >= 4, `private records to aim at (${ids.length})`, { plan, cardio, food });
const snapshot = async () => JSON.stringify([await call('GET', '/api/plans', { token: A.token }), await call('GET', '/api/workouts', { token: A.token }), await call('GET', '/api/cardio', { token: A.token }), await call('GET', `/api/nutrition/log?date=${today}`, { token: A.token })].map((x) => x.b));
const before = await snapshot(), reached = [];
for (const r of routes.filter((x) => x.user && !x.admin && /:\w+/.test(x.path))) for (const id of ids) {
  const x = await call(r.method, r.path.replace(/:\w+/g, id), { token: B.token, body: { title: 'taken over', name: 'taken over', quantity: 1, sets: [], effort: 3 } });
  if (/Private (plan|workout|run|lunch)/.test(x.t)) reached.push([r.method, r.path, x.s, x.t.slice(0, 120)]);
}
ok(reached.length === 0, 'nobody can read another person’s records by id', reached);
ok(await snapshot() === before, 'and nobody can change or delete them');
const mine = await call('PUT', '/api/profile', { token: B.token, body: { planTier: 'pro', role: 'admin', emailVerified: true, proUntil: '2099-01-01', userId: A.user.id, id: A.user.id } });
ok(mine.b.user?.planTier === 'free' && mine.b.user?.role === 'consumer' && mine.b.user?.emailVerified === false && mine.b.user?.id === B.user.id, 'a profile edit cannot grant Pro, a role or verification', mine.b);
ok(!/passwordHash|tokenVersion|googleId|appliedPaymentIds/.test((await call('GET', '/api/auth/me', { token: B.token })).t), 'the account response holds no internal fields');
const cors = await fetch(`${BASE}/api/profile`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', Cookie: `repwise_session=${B.token}` }, body: '{"name":"Changed"}' });
ok(cors.status === 403, 'writes from another website are refused', cors.status);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

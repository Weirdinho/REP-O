// End-to-end checks: volume per muscle, strength direction, plateau options, coach suggestions, and what Free may and may not see.
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api', SECRET = process.env.REVENUECAT_WEBHOOK_SECRET ?? 'whsec-e2e-1234567890';
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL', m, x !== undefined ? JSON.stringify(x).slice(0, 600) : ''); } };
const mk = () => { let cookie = ''; return async (method, path, body, headers = {}) => {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { s: r.status, j };
}; };
const A = mk(), B = mk(), anon = mk(), sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const ago = (d) => new Date(Date.now() - d * 86400_000 - 3600_000).toISOString();
const EVENT = (user) => { const now = Date.now(); return { api_version: '1.0', event: { id: `p2-${sfx}`, type: 'INITIAL_PURCHASE', app_user_id: user, product_id: 'repwise_pro_annual', store: 'PLAY_STORE', environment: 'SANDBOX', period_type: 'TRIAL', entitlement_ids: ['pro'], event_timestamp_ms: now, purchased_at_ms: now - 1000, expiration_at_ms: now + 7 * 864e5 } }; };
let r, id = {};
for (const [c, n] of [[A, 'a'], [B, 'b']]) { r = await c('POST', '/auth/signup', { name: 'Phase Two', email: `p2${n}${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup ' + n, r.j); id[n] = r.j.user.id; }
await A('PUT', '/profile', { experience: 'Intermediate', goal: 'Muscle building', location: 'Gym', daysPerWeek: 3, sessionDurationMin: 45, targetMuscles: ['Chest', 'Calves'], onboardingCompleted: true });
for (const p of ['/training/insights', '/ai/suggestions']) { r = await anon('GET', p); ok(r.s === 401, `${p} needs sign-in`, r.s); }

r = await A('GET', '/training/insights'); ok(r.s === 200 && r.j.muscles.status === 'insufficient_data' && r.j.muscles.items.length === 0 && r.j.strength.lifts.length === 0 && r.j.schedule === null, 'a new person gets no judgement', r.j);
r = await A('GET', '/ai/suggestions?screen=home'); ok(r.s === 200 && r.j.suggestions.length > 2 && !r.j.suggestions.some((s) => /stalled|my recent|sets a week/i.test(s.text)), 'a new person gets starter questions only', r.j);

const all = (await A('GET', '/exercises')).j.exercises;
const bench = all.find((e) => e.name === 'Barbell Bench Press') ?? all.find((e) => /bench press/i.test(e.name)), squat = all.find((e) => e.id === 'barbell-back-squat'), others = all.filter((e) => e.muscleGroup === 'Biceps' && !e.isPro).slice(0, 3);
const log = (d, list) => A('POST', '/workouts', { clientId: `p2-${d}-${sfx}`, title: 'Push', durationSec: 2400, completedAt: ago(d), exercises: list.map(([e, kg, reps, n]) => ({ exerciseId: e.id, exerciseName: e.name, muscleGroup: e.muscleGroup, sets: Array.from({ length: n }, () => ({ weightKg: kg, reps, completed: true, type: 'normal' })) })) });
let i = 0;
for (const d of [29, 25, 22, 18, 15, 11, 8, 4, 1]) { r = await log(d, [[bench, 60, 9, 6], [squat, 60 + 2.5 * i++, 8, 1], ...others.map((e) => [e, 20, 10, 1])]); if (r.s !== 201) ok(false, 'workout saved', r.j); }

r = await A('GET', '/training/insights'); let j = r.j;
ok(j.plan === 'free' && j.muscles.status === 'ok' && j.muscles.items.length === 11, 'free sees weekly sets for every muscle', j.muscles);
const chest = j.muscles.items.find((m) => m.muscle === 'Chest'); ok(chest.weeklyAvg === 12 && chest.band === 'solid', 'chest average is right (2 sessions x 6 sets)', chest);
ok(j.muscles.items.every((m) => Object.keys(m).sort().join() === 'band,last7,muscle,weeklyAvg') && j.muscles.attention.length === 0, 'free response holds no flags, trends or ideas', j.muscles.items[0]);
ok(j.strength.lifts.length === 3 && j.strength.total === 5 && j.strength.lifts.every((l) => !l.points.length && !l.milestone && !l.options.length && l.status !== 'plateau'), 'free gets three lifts, no history and no plateau', j.strength);
ok(j.proLocked.includes('plateaus') && /2016/.test(j.method), 'locked parts and method are stated');
r = await A('GET', '/ai/suggestions?screen=progress'); ok(!r.j.suggestions.some((s) => /stalled|sets a week/.test(s.text)) && r.j.suggestions.some((s) => /Push workout/.test(s.text)), 'free suggestions use own workouts but reveal nothing locked', r.j);

r = await anon('POST', '/webhooks/revenuecat', EVENT(id.a), { Authorization: `Bearer ${SECRET}` }); ok(r.s === 200 && r.j.outcome === 'applied', 'A becomes Pro', r.j);
r = await A('GET', '/training/insights'); j = r.j;
const bl = j.strength.lifts.find((l) => l.exerciseId === bench.id), sq = j.strength.lifts.find((l) => l.exerciseId === squat.id);
ok(j.plan === 'pro' && bl.status === 'plateau' && bl.points.length === 9 && bl.options.length >= 2, 'pro: stalled bench found with options', bl);
ok(bl.options.some((o) => /Drop to 55 kg/.test(o.title)), 'reset weight comes from the lift itself', bl.options);
ok(sq.status === 'progressing' && sq.change > 0 && sq.milestone.target > sq.best, 'pro: rising squat with next milestone', sq);
const calves = j.muscles.items.find((m) => m.muscle === 'Calves'); ok(calves.flag === 'under' && calves.focus && calves.ideas.length > 0 && calves.ideas.every((x) => all.some((e) => e.id === x.exerciseId && e.muscleGroup === 'Calves')), 'pro: focus muscle without work, with real library exercises', calves);
ok(j.muscles.items.find((m) => m.muscle === 'Chest').trend.length >= 4 && j.muscles.items.find((m) => m.muscle === 'Chest').load, 'pro: trend and current load', j.muscles.items[0]);
r = await A('GET', '/ai/suggestions?screen=progress'); ok(r.j.suggestions.some((s) => /has stalled/.test(s.text)), 'pro suggestions mention the plateau', r.j);
r = await B('GET', '/training/insights'); ok(r.j.strength.lifts.length === 0 && r.j.muscles.items.length === 0, "someone else's data never appears", r.j);
r = await A('GET', '/ai/suggestions?screen=' + 'x'.repeat(500)); ok(r.s === 200, 'odd screen names are harmless', r.s);
// Only with scripts/mock-gemini.mjs running and the server pointed at it: what the coach is actually told (this says nothing about real Gemini).
if (process.env.MOCK) {
  const ask = async (c) => { const x = await c('POST', '/ai/coach', { message: 'plain question' }); const y = await c('POST', '/ai/coach/stream', { message: 'plain question' }); return [x.s, y.s, (await (await fetch(process.env.MOCK + '/_last')).json()).prompt]; };
  let [s1, s2, p] = await ask(A); ok(s1 === 200 && s2 === 200 && /Strength over the last 12 weeks:/.test(p) && /Plateau options: Drop to 55 kg/.test(p) && /Weekly volume worth attention/.test(p), 'coach is told about lifts, plateau options and volume', p.slice(0, 1500));
  [s1, s2, p] = await ask(B); ok(s1 === 200 && !/Plateau options|Strength over|Weekly volume worth/.test(p), 'a person without logs: the coach is told nothing extra', p.slice(0, 600));
}
console.log(`e2e-phase2: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

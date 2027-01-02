// End-to-end checks: recovery overview, food assumptions and oil, meal planning, and what Free may do.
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
const ago = (d) => new Date(Date.now() - d * 86400_000 - 60_000).toISOString(), ymd = (n) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
const pro = (id) => anon('POST', '/webhooks/revenuecat', { api_version: '1.0', event: { id: `p3-${sfx}`, type: 'INITIAL_PURCHASE', app_user_id: id, product_id: 'repwise_pro_annual', store: 'PLAY_STORE', environment: 'SANDBOX', period_type: 'TRIAL', entitlement_ids: ['pro'], event_timestamp_ms: Date.now(), purchased_at_ms: Date.now() - 1000, expiration_at_ms: Date.now() + 7 * 864e5 } }, { Authorization: `Bearer ${SECRET}` });
let r, id;
for (const [c, n] of [[A, 'a'], [B, 'b']]) { r = await c('POST', '/auth/signup', { name: 'Phase Three', email: `p3${n}${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup ' + n, r.j); if (n === 'a') id = r.j.user.id; }
await A('PUT', '/profile', { experience: 'Intermediate', goal: 'Muscle building', location: 'Gym', daysPerWeek: 3, sessionDurationMin: 45, onboardingCompleted: true });
for (const p of ['/recovery/overview', '/nutrition/plan']) { r = await anon('GET', p); ok(r.s === 401, `${p} needs sign-in`, r.s); }

// recovery
r = await A('GET', '/recovery/overview'); ok(r.s === 200 && r.j.signs.length === 0 && r.j.advice.level === 'none' && /Not enough/.test(r.j.advice.title) && r.j.muscles.length === 0, 'a new person gets no invented recovery', r.j);
const ex = (await A('GET', '/exercises')).j.exercises.find((e) => e.name === 'Barbell Bench Press');
for (const d of [28, 26, 21, 19, 14, 12, 5, 4, 3, 2, 1, 0]) { r = await A('POST', '/workouts', { clientId: `p3-${d}-${sfx}`, title: 'Push', durationSec: 2400, completedAt: ago(d), exercises: [{ exerciseId: ex.id, exerciseName: ex.name, muscleGroup: ex.muscleGroup, sets: Array.from({ length: 5 }, () => ({ weightKg: 60, reps: 8, rpe: d < 7 ? 9.5 : 7, completed: true, type: 'normal' })) }] }); if (r.s !== 201) ok(false, 'workout saved', r.j); }
r = await A('POST', '/recovery/checkin', { fatigue: 4, sleepHours: 5.5, soreness: { Chest: 2 } }); ok(r.s === 201, 'check-in saved', r.j);
r = await A('GET', '/recovery/readiness'); ok(r.j.checkIn?.fatigue === 4 && r.j.checkIn.soreness.Chest === 2 && r.j.checkIn.sleepHours === 5.5, 'own answers come back for editing', r.j.checkIn);
r = await A('GET', '/recovery/overview'); let j = r.j;
ok(j.plan === 'free' && j.advice.level === 'rest' && j.signs.find((s) => s.id === 'streak').value === '6' && j.signs.find((s) => s.id === 'streak').kind === 'logged', 'six days in a row leads to a rest suggestion', j);
ok(j.muscles.length === 0 && j.weeks.length === 0 && j.days.length === 7 && j.proLocked.includes('muscle_recovery'), 'free gets 7 days and no muscle estimates', j.days.length);
r = await B('GET', '/recovery/overview'); ok(r.j.signs.length === 0, "someone else's recovery stays private");

// foods and oil
const food = async (q) => (await A('GET', '/nutrition/foods?q=' + encodeURIComponent(q))).j.foods[0];
const masa = await food('masa'), jollof = await food('jollof rice'), rice = await food('white rice');
ok(masa.name.startsWith('Masa') && masa.prepNote && /Laboratory/.test(masa.source), 'masa with source and assumption', masa); ok(jollof.oilVaries && !rice.oilVaries, 'oil choice only where it matters');
const log = (f, oil) => A('POST', '/nutrition/log', { date: ymd(0), meal: 'lunch', foodId: f.id, servingGrams: 300, quantity: 1, servingLabel: '1 plate', ...(oil ? { oil } : {}) });
r = await log(jollof); const usual = r.j.entry; r = await log(jollof, 'more'); const more = r.j.entry; ok(more.kcal - usual.kcal === 123 && more.oil === 'more' && usual.oil === undefined, 'more oil adds about a tablespoon', [usual, more]);
r = await A('PUT', '/nutrition/log/' + more.id, { quantity: 2 }); ok(r.j.entry.kcal === more.kcal * 2 && r.j.entry.oil === 'more', 'editing the portion keeps the oil choice', r.j.entry);
r = await A('PUT', '/nutrition/log/' + more.id, { quantity: 1, oil: 'usual' }); ok(r.j.entry.kcal === usual.kcal && !r.j.entry.oil, 'oil can be set back', r.j.entry);
r = await log(jollof, 'lots'); ok(r.s === 400, 'unknown oil amount refused', r.s); r = await log(rice, 'more'); ok(r.s === 201 && !r.j.entry.oil && r.j.entry.kcal === 390, 'plain rice ignores it', r.j.entry);

// meal plan
const meals = (await A('GET', '/meals?mealType=dinner')).j.meals, m = meals[0];
r = await A('POST', '/nutrition/plan', { date: ymd(1), meal: 'dinner', mealId: m.id, servings: 1.5 }); ok(r.s === 201 && r.j.planned.kcal === Math.round(m.perServing.kcal * 1.5) && r.j.days.length === 3 && r.j.shopping === null, 'free plans tomorrow', r.j);
const p1 = r.j.planned.id;
r = await A('POST', '/nutrition/plan', { date: ymd(5), meal: 'dinner', mealId: m.id }); ok(r.s === 403 && r.j.code === 'PRO_REQUIRED', 'free cannot plan five days ahead', r.j);
r = await A('POST', '/nutrition/plan', { date: ymd(-1), meal: 'dinner', mealId: m.id }); ok(r.s === 400, 'the past cannot be planned', r.s);
for (const bad of [{ mealId: 'nope' }, { mealId: m.id, servings: 0 }, { mealId: m.id, meal: 'brunch' }, { mealId: m.id, date: '2026-13-40' }]) { r = await A('POST', '/nutrition/plan', { date: ymd(1), meal: 'dinner', ...bad }); ok([400, 404].includes(r.s), 'bad plan refused ' + JSON.stringify(bad), r.s); }
r = await A('POST', '/nutrition/plan/fill', { date: ymd(1) }); ok(r.s === 403, 'filling a day is Pro', r.s);
r = await B('PUT', '/nutrition/plan/' + p1, { servings: 2 }); ok(r.s === 404, "someone else's plan cannot be changed", r.s); r = await B('POST', `/nutrition/plan/${p1}/log`); ok(r.s === 404, 'or logged', r.s);
r = await A('PUT', '/nutrition/plan/' + p1, { servings: 1 }); ok(r.j.planned.servings === 1 && Math.abs(r.j.planned.kcal - m.perServing.kcal) <= 1, 'servings changed', r.j.planned);
r = await A('POST', `/nutrition/plan/${p1}/log`); ok(r.s === 400, 'tomorrow cannot be eaten yet', r.s);
r = await A('PUT', '/nutrition/plan/' + p1, { date: ymd(0) }); ok(r.j.planned.date === ymd(0), 'moved to today', r.j.planned);
const both = await Promise.all([A('POST', `/nutrition/plan/${p1}/log`), A('POST', `/nutrition/plan/${p1}/log`)]); ok(both.map((x) => x.s).sort().join() === '201,409', 'two taps log it once', both.map((x) => x.s));
r = await A('GET', '/nutrition/log?date=' + ymd(0)); ok(r.j.entries.filter((e) => e.name === m.name).length === 1, 'one diary entry');
r = await A('PUT', '/nutrition/plan/' + p1, { servings: 3 }); ok(r.s === 409, 'an eaten meal is changed in the diary', r.s);

r = await pro(id); ok(r.j.outcome === 'applied', 'A becomes Pro', r.j);
r = await A('GET', '/recovery/overview'); j = r.j; ok(j.muscles.length === 11 && j.muscles.find((x) => x.muscle === 'Chest').state === 'recovering' && j.muscles.find((x) => x.muscle === 'Calves').state === 'not_trained' && j.weeks.length === 12 && j.days.length === 28, 'pro sees muscle estimates and history', j.muscles);
await A('PUT', '/nutrition/goals', { sex: 'male', age: 30, heightCm: 178, weightKg: 78, activity: 'moderate', objective: 'gain' }); await A('PUT', '/meals/preferences', { allergens: ['fish'], diets: [], maxCostTier: 2 });
r = await A('POST', '/nutrition/plan/fill', { date: ymd(6) }); const day = r.j.days?.find((d) => d.date === ymd(6)); ok(r.s === 201 && r.j.added === 4 && new Set(day.meals.map((x) => x.meal)).size === 4 && new Set(day.meals.map((x) => x.refId)).size === 4, 'a day is filled with four different meals', r.j);
const all = (await A('GET', '/meals')).j.meals; ok(day.meals.every((x) => { const q = all.find((y) => y.id === x.refId); return q && !q.allergens.includes('fish') && q.costTier <= 2; }), 'allergy and budget respected');
const mainOf = (x) => all.find((y) => y.id === x.refId).ingredients.filter((i) => i.grams >= 80).map((i) => i.foodId), mains = day.meals.flatMap(mainOf); ok(new Set(mains).size === mains.length, 'no main food twice in a filled day', day.meals.map((x) => x.name));
ok(Math.abs(day.totals.kcal - r.j.goals.calorieTarget) < r.j.goals.calorieTarget * 0.25, 'and it comes near the target', [day.totals, r.j.goals]);
ok(r.j.shopping.length > 5 && r.j.shopping.every((x) => x.grams > 0 && x.meals.length), 'shopping list from the recipes', r.j.shopping?.slice(0, 2));
r = await A('POST', '/nutrition/plan/fill', { date: ymd(6) }); ok(r.s === 400, 'a full day is not filled again', r.s); r = await A('POST', '/nutrition/plan', { date: ymd(14), meal: 'lunch', mealId: m.id }); ok(r.s === 400, 'two weeks is the limit', r.s);
r = await A('DELETE', '/nutrition/plan/' + day.meals[0].id); ok(r.s === 200 && r.j.days.find((d) => d.date === ymd(6)).meals.length === 3, 'planned meal removed');
r = await A('GET', '/account/export'); ok(JSON.stringify(r.j ?? {}).includes('mealPlan'), 'the plan is part of the data export', r.s);
console.log(`e2e-phase3: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

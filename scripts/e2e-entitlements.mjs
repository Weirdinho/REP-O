// Proves the Free vs Pro comparison: a Free and a Pro member with the same history ask a running server for everything the comparison says differs.
// Usage: node scripts/e2e-entitlements.mjs http://127.0.0.1:3055   (server started on an empty test database)
import { findPlanFeature } from '../src/data/planFeatures.ts';
const BASE = process.argv[2] ?? process.env.BASE ?? 'http://127.0.0.1:3055';
let pass = 0, fail = 0; const seen = new Set();
const ok = (c, m, x) => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${c || x === undefined ? '' : ` ${JSON.stringify(x).slice(0, 400)}`}`); };
const call = async (token, method, path, body) => {
  const r = await fetch(`${BASE}/api${path}`, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', 'X-Timezone': 'Africa/Lagos', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* not JSON */ } return { s: r.status, j };
};
const day = (n) => new Date(Date.now() + 3600_000 + n * 86_400_000).toISOString().slice(0, 10), run = Date.now().toString(36);
const make = async (kind) => {
  const { j } = await call(null, 'POST', '/auth/signup', { name: `Plan ${kind}`, email: `plan-${kind}-${run}@example.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift', startTrial: kind === 'pro' });
  const c = (m, p, b) => call(j.token, m, p, b); await c('PUT', '/profile', { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, weightKg: 80, heightCm: 180, onboardingCompleted: true }); return c;
};
const cfg = (await call(null, 'GET', '/public/config')).j, L = cfg.planLimits, F = await make('free'), P = await make('pro');
ok((await F('GET', '/auth/me')).j.user.planTier === 'free' && (await P('GET', '/auth/me')).j.user.planTier === 'pro', 'one Free and one Pro member');

/** A difference: `id` must be a comparison row that Free does not fully have. */
const row = (id, good, detail) => { seen.add(id); const f = findPlanFeature(id)?.feature; ok(Boolean(f) && f.free.access !== 'full' && good, `${id}: ${f?.free.text} | ${f?.pro.text}`, detail); };
/** Free is refused with the machine-readable reason the apps use to explain this very feature; Pro gets through. */
const refused = async (id, method, path, body, proOk = (s) => s < 300) => {
  const f = await F(method, path, body), p = await P(method, path, body); row(id, f.s === 403 && f.j.code === 'PRO_REQUIRED' && f.j.upgradeRequired === true && f.j.gate === id && proOk(p.s), { free: [f.s, f.j], pro: [p.s, p.j] });
};

// The same six weeks of training, food and check-ins for both.
const lib = (await call(null, 'GET', '/exercises')).j.exercises, by = (id) => lib.find((e) => e.id === id);
const lifts = ['barbell-bench-press', 'barbell-back-squat', 'lat-pulldown', 'overhead-press', 'barbell-curl', 'leg-press'].map(by).filter(Boolean); while (lifts.length < 5) lifts.push(lib.find((e) => e.equipment === 'Barbell' && !lifts.includes(e)));
for (const c of [F, P]) {
  for (let w = 5; w >= 0; w--) { const r = await c('POST', '/workouts', { title: 'Full body', durationSec: 3000, startedAt: new Date(Date.now() - w * 7 * 86_400_000 - 3600_000).toISOString(), completedAt: new Date(Date.now() - w * 7 * 86_400_000).toISOString(), exercises: lifts.map((e) => ({ exerciseId: e.id, exerciseName: e.name, muscleGroup: e.muscleGroup, sets: [1, 2, 3].map(() => ({ reps: 8, weightKg: 60, completed: true, rpe: 9 })) })) }); if (r.s !== 201) ok(false, 'workout saved', r); }
  await c('POST', '/recovery/checkin', { fatigue: 3, sleepHours: 7, soreness: {} });
  const food = (await c('GET', '/nutrition/foods?q=jollof&limit=1')).j.foods[0]; await c('POST', '/nutrition/log', { date: day(0), meal: 'lunch', foodId: food.id, servingGrams: 250, servingLabel: '1 plate', quantity: 1 });
  await c('PUT', '/nutrition/goals', { sex: 'male', age: 30, heightCm: 180, weightKg: 80, activity: 'moderate', objective: 'maintain' });
}

// ---- training
const plan = (t, e = lifts[0]) => ({ title: t, split: 'Custom', exercises: [{ exerciseId: e.id, sets: 3, reps: '8', restSec: 90 }] });
const fill = async (c) => { let n = (await c('GET', '/plans')).j.plans.length, last; for (let i = 0; i < L.savedPlans + 2; i++) { last = await c('POST', '/plans', plan(`P${i}`)); if (last.s !== 201) break; n++; } return { n, last }; };
const fp = await fill(F), pp = await fill(P); row('saved_plans', fp.n === L.savedPlans && fp.last.s === 403 && fp.last.j.gate === 'saved_plans' && pp.n > L.savedPlans && pp.last.s === 201, { fp, pp: pp.n });
// ---- the deadlift, and every other exercise, belongs to both plans
const deadlifts = lib.filter((e) => /deadlift|rack pull/i.test(e.name)), conv = by('conventional-deadlift'); ok(conv && deadlifts.length >= 8 && lib.every((e) => !('isPro' in e)), `no exercise is marked Pro; ${deadlifts.length} deadlift variations`, lib.filter((e) => 'isPro' in e).map((e) => e.id));
ok(deadlifts.every((e) => e.correctTechnique?.length && e.movementSequence?.length && e.commonMistakes?.length), 'each variation has its instructions', deadlifts.filter((e) => !e.correctTechnique?.length).map((e) => e.id));
for (const [who, c] of [['Free', F], ['Pro', P]]) {
  const mine = (await c('GET', '/plans')).j.plans[0], all = await c('PUT', `/plans/${mine.id}`, { title: 'Every deadlift', split: 'Custom', exercises: deadlifts.map((e) => ({ exerciseId: e.id, sets: 3, reps: '5', restSec: 120 })) });
  ok(all.s === 200 && all.j.plan.exercises.length === deadlifts.length, `${who}: every variation can be added to a plan`, all);
  for (const [n, kg] of [[2, 100], [1, 105]]) { const at = Date.now() - n * 3 * 86_400_000, r = await c('POST', '/workouts', { title: 'Deadlift day', durationSec: 1800, startedAt: new Date(at - 1800_000).toISOString(), completedAt: new Date(at).toISOString(), exercises: [{ exerciseId: conv.id, exerciseName: conv.name, muscleGroup: conv.muscleGroup, sets: [1, 2, 3].map(() => ({ reps: 5, weightKg: kg, completed: true, rpe: 8 })) }] }); ok(r.s === 201, `${who}: 3 × 5 at ${kg} kg is saved`, r); }
  const w = (await c('GET', '/workouts')).j, logged = w.sessions.filter((x) => x.exercises.some((e) => e.exerciseId === conv.id)); ok(logged.length === 2 && logged[0].exercises[0].sets.every((x) => x.weightKg === 105 && x.reps === 5) && w.personalRecords.some((r) => r.exerciseId === conv.id && r.weightKg === 105), `${who}: sets, reps and weights are in the history, with the record`, { n: logged.length, pr: w.personalRecords.map((r) => r.exerciseId) });
  const t = (await c('GET', '/training/recommendations')).j.recommendations.find((r) => r.exerciseId === conv.id); ok(t && typeof t.nextWeightKg === 'number', `${who}: a next target for the deadlift`, t);
}
{ const made = { Free: new Set(), Pro: new Set() }; let same = true;
  for (let seed = 1; seed <= 12; seed++) { const ids = []; for (const [who, c] of [['Free', F], ['Pro', P]]) { const r = await c('POST', '/plans/generate', { environment: 'gym', level: 'Advanced', goal: 'Strength', focus: 'Legs', durationMin: 60, daysPerWeek: 3, seed }), x = (r.j.sessions ?? []).flatMap((p) => p.exercises.map((e) => e.exerciseId)); x.forEach((id) => made[who].add(id)); ids.push(x.join()); } same &&= ids[0] === ids[1] && ids[0].length > 0; }
  ok(same, 'the generator gives Free and Pro the same exercises for the same choices'); ok(made.Free.has(conv.id), 'the generator uses the conventional deadlift for a Free member', [...made.Free].filter((id) => /deadlift/.test(id))); 
  const N = await make('free2'); let swapped = false; for (let seed = 1; seed <= 12 && !swapped; seed++) { const g = (await N('POST', '/plans/generate', { environment: 'gym', level: 'Advanced', goal: 'Strength', focus: 'Legs', durationMin: 60, seed })).j.sessions[0], hinge = g.exercises.find((e) => /deadlift/.test(e.exerciseId) && e.exerciseId !== conv.id); if (!hinge) continue;
    const r = await N('POST', '/plans/swap-options', { input: g.generation.input, exercises: g.exercises, replaceId: hinge.exerciseId }); swapped = JSON.stringify(r.j.options ?? []).includes(`"${conv.id}"`); }
  ok(swapped, 'a Free member is offered the conventional deadlift when swapping another one'); }
const fr = (await F('GET', '/training/recommendations')).j, pr = (await P('GET', '/training/recommendations')).j;
row('stalled_lifts', !('stalledLifts' in fr) && !('weeklyHardSets' in fr) && fr.recommendations.every((r) => !('stalled' in r) && r.action !== 'deload') && Array.isArray(pr.stalledLifts) && Boolean(pr.weeklyHardSets) && pr.recommendations.some((r) => 'stalled' in r), { f: Object.keys(fr), p: Object.keys(pr) });
ok(fr.recommendations.length > 0 && fr.recommendations.every((r) => 'nextWeightKg' in r), 'next_targets: Free gets a next target for each lift');
const pid = (await P('GET', '/plans')).j.plans[0].id; { const f = await F('POST', '/training/programme', { planId: 'x', weeks: 4 }), p = await P('POST', '/training/programme', { planId: pid, weeks: 4 }); row('programmes', f.s === 403 && f.j.gate === 'programmes' && p.s === 201, { f, p }); }
await refused('cardio_analytics', 'GET', '/cardio/analytics');

// ---- coach (no AI key is needed to see what each plan is allowed)
const fc = (await F('GET', '/ai/conversations')).j, pc = (await P('GET', '/ai/conversations')).j; row('coach_nutrition', fc.capabilities.nutrition === false && pc.capabilities.nutrition === true, { fc: fc.capabilities, pc: pc.capabilities });
const fi = (await F('GET', '/training/insights')).j, pi = (await P('GET', '/training/insights')).j;
row('coach_training', fi.strength.lifts.length === L.strengthLifts && fi.muscles.attention.length === 0 && pi.strength.lifts.length > L.strengthLifts, { f: fi.strength.lifts.length, p: pi.strength.lifts.length }); // the coach is given these same shaped facts (coachContext.test.ts)
const fw = (await F('GET', '/training/weekly-review?week=current&explain=true')).j, pw = (await P('GET', '/training/weekly-review?week=current')).j; row('ai_summaries', fw.plan === 'free' && fw.explanation === null && fw.proLocked.includes('ai_explanation') && pw.proLocked.length === 0, { fw: fw.proLocked });
ok(Boolean(fw.review), 'weekly_review: Free gets the review itself');

// ---- muscles
await refused('muscle_map_range', 'GET', `/progress/muscle-map?period=custom&from=${day(-60)}&to=${day(0)}`);
await refused('muscle_detail', 'GET', '/progress/muscle-map/mid_chest?period=month', undefined, (s) => s === 200 || s === 404);
row('volume_check', fi.muscles.items.length > 0 && fi.muscles.items.every((m) => 'weeklyAvg' in m && 'band' in m && !('flag' in m) && !('note' in m)) && pi.muscles.items.some((m) => 'note' in m || 'flag' in m), { f: fi.muscles.items[0], p: pi.muscles.items[0] });
const fo = (await F('GET', '/recovery/overview')).j, po = (await P('GET', '/recovery/overview')).j;
row('muscle_recovery', fo.muscles.length === 0 && po.muscles.length > 0, { f: fo.muscles.length, p: po.muscles.length });
row('recovery_history', fo.days.length === L.recoveryDays && fo.weeks.length === 0 && po.days.length === 28 && po.weeks.length === 12, { f: [fo.days.length, fo.weeks.length], p: [po.days.length, po.weeks.length] });
const fd = (await F('GET', '/recovery/readiness')).j, pd = (await P('GET', '/recovery/readiness')).j; row('readiness_detail', !('perMuscle' in fd) && Boolean(fd.guidance) && Array.isArray(pd.perMuscle), { f: Object.keys(fd) });

// ---- nutrition
const fm = (await F('GET', '/meals/recommendations?mealType=lunch&limit=20')).j, pm = (await P('GET', '/meals/recommendations?mealType=lunch&limit=20')).j;
row('meal_ideas', fm.recommendations.length === L.mealIdeas.free && pm.recommendations.length === L.mealIdeas.pro && fm.personalised && Boolean(fm.remaining), { f: fm.recommendations.length, p: pm.recommendations.length });
row('pantry', fm.pantryMatching === false && pm.pantryMatching === true);
const meal = fm.recommendations[0].meal.id, at = (n) => ({ date: day(n), meal: 'dinner', mealId: meal });
const mp = [await F('POST', '/nutrition/plan', at(L.mealPlanDays.free - 1)), await F('POST', '/nutrition/plan', at(L.mealPlanDays.free)), await P('POST', '/nutrition/plan', at(L.mealPlanDays.pro - 1)), await P('POST', '/nutrition/plan', at(L.mealPlanDays.pro))]; row('meal_plan', mp[0].s < 300 && mp[1].s === 403 && mp[1].j.gate === 'meal_plan' && mp[2].s < 300 && mp[3].s === 400, mp.map((x) => [x.s, x.j.error]));
await refused('meal_plan_fill', 'POST', '/nutrition/plan/fill', { date: day(1) }); ok((await F('GET', '/nutrition/plan')).j.shopping === null && Array.isArray((await P('GET', '/nutrition/plan')).j.shopping), 'meal_plan_fill: the shopping list is Pro');
await refused('saved_meals', 'POST', '/nutrition/meals', { name: 'My lunch', date: day(0), meal: 'lunch' }); await refused('copy_day', 'POST', '/nutrition/log/copy', { fromDate: day(0), toDate: day(-1) });
row('food_photos', L.foodPhotosPerDay.free < L.foodPhotosPerDay.pro); // the daily count itself is tested in recognition.integration.test.ts: it needs an AI key to get that far

// ---- progress and community
row('strength_history', fi.strength.lifts.length === L.strengthLifts && fi.strength.lifts.every((l) => l.points.length === 0 && !l.milestone && l.status !== 'plateau') && pi.strength.lifts.every((l) => l.points.length > 0), { f: fi.strength.lifts[0] });
{ const f = (await F('GET', '/progress/insights')).j, p = (await P('GET', '/progress/insights')).j, fx = await F('GET', `/progress/exercise/${lifts[0].id}`), px = await P('GET', `/progress/exercise/${lifts[0].id}`); row('advanced_analytics', f.advanced === null && Boolean(f.summary) && Boolean(p.advanced?.report) && fx.s === 403 && fx.j.gate === 'advanced_analytics' && px.s === 200, { fx, px: px.s }); }
await refused('custom_challenges', 'POST', '/challenges', { title: 'Ten workouts', metric: 'workouts', target: 10, days: 14 }, (s) => s !== 403);

// ---- what both plans have, asked for as the Free member
for (const [id, path] of [['workout_logging', '/workouts'], ['exercise_library', '/exercises'], ['cardio', '/cardio'], ['mobility', '/mobility'], ['muscle_map', '/progress/muscle-map?period=week'], ['food_log', `/nutrition/log?date=${day(0)}`], ['food_goals', '/nutrition/goals'], ['nutrition_trends', '/nutrition/summary?days=90'], ['summaries', '/progress/insights'], ['records', '/workouts'], ['body', '/progress'], ['readiness', '/recovery/readiness'], ['today', '/today'], ['challenges', '/challenges'], ['account_data', '/account/export']]) { const r = await F('GET', path); ok(r.s === 200 && findPlanFeature(id)?.feature.free.access === 'full', `${id}: open to Free`, r.s); }
{ const r = await F('POST', '/plans/generate', { environment: 'gym', focus: 'Full Body', durationMin: 45 }); ok(r.s === 200, 'workout_generator: open to Free', r); }

// ---- no way around it from the client, and nothing taken away when Pro ends
for (const body of [{ planTier: 'pro' }, { profile: { planTier: 'pro' }, proUntil: '2099-01-01' }]) await F('PUT', '/profile', body); ok((await F('GET', '/auth/me')).j.user.planTier === 'free' && (await F('GET', '/cardio/analytics?planTier=pro')).s === 403, 'saying “I am Pro” changes nothing');
const before = (await P('GET', '/plans')).j.plans; await P('POST', '/subscriptions/cancel'); ok((await P('GET', '/auth/me')).j.user.planTier === 'free', 'the trial ended'); const after = (await P('GET', '/plans')).j.plans; ok(after.length === before.length, 'every saved plan is kept after Pro ends', { before: before.length, after: after.length });

const { planCategories } = await import('../src/data/planFeatures.ts'); const missing = planCategories(L).flatMap((c) => c.features).filter((f) => f.free.access !== 'full' && !seen.has(f.id)).map((f) => f.id); ok(missing.length === 0, 'every difference in the comparison was checked', missing);
console.log(`e2e-entitlements: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

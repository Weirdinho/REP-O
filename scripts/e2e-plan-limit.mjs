/** Saved plans on Free and Pro over the real API: five on Free and not six, by any route; editing and deleting; Pro and its benefits unchanged. */
const B = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api'; let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else fail++; console.log(c ? 'ok  ' : 'FAIL', m, c ? '' : JSON.stringify(x)?.slice(0, 500)); };
const person = async (name, startTrial) => {
  let token = ''; const call = async (method, path, body) => { const r = await fetch(B + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => null) }; };
  const j = (await call('POST', '/auth/signup', { name, email: `limit-${name.toLowerCase()}${Date.now()}@t.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift', startTrial })).j; token = j.token;
  return { call, user: j.user, count: async () => (await call('GET', '/plans')).j.plans.length, list: async () => (await call('GET', '/plans')).j.plans };
};
const plan = (title, o = {}) => ({ title, split: 'Custom', scheduledDays: [], exercises: [{ exerciseId: 'barbell-bench-press', sets: 3, reps: '8-12', restSec: 90 }], ...o });
const circuit = (title) => plan(title, { kind: 'circuit', circuit: { rounds: 2, restBetweenExercisesSec: 10, restBetweenRoundsSec: 30, intensity: 'easy' }, exercises: ['barbell-bench-press', 'barbell-back-squat'].map((exerciseId) => ({ exerciseId, sets: 2, reps: '10', restSec: 10 })) });
const no = (r) => r.s === 403 && r.j.upgradeRequired === true && r.j.gate === 'saved_plans' && r.j.code === 'PRO_REQUIRED';

const limits = (await (await fetch(B + '/public/config')).json()).planLimits; ok(limits.savedPlans === 5, 'the server tells the apps that Free has 5', limits);
ok(JSON.stringify({ ...limits, savedPlans: 0 }) === JSON.stringify({ savedPlans: 0, strengthLifts: 3, mealIdeas: { free: 3, pro: 8 }, mealPlanDays: { free: 3, pro: 14 }, foodPhotosPerDay: { free: 3, pro: 40 }, recoveryDays: 7, aiRequestsPerHour: 30 }), 'every other limit is what it was', limits);
const F = await person('Free', false), P = await person('Pro', true); ok(F.user.planTier === 'free' && P.user.planTier === 'pro', 'one Free and one Pro account', [F.user.planTier, P.user.planTier]);

const r = []; for (let i = 1; i <= 5; i++) r.push((await F.call('POST', '/plans', i === 3 ? circuit('Plan 3') : plan(`Plan ${i}`))).s); ok(r.join() === '201,201,201,201,201' && await F.count() === 5, 'Free saves five plans, circuits included', r);
let x = await F.call('POST', '/plans', plan('Plan 6')); ok(no(x) && /all 5 plans/.test(x.j.error), 'the sixth is refused and says why', x); ok(no(await F.call('POST', '/plans', circuit('Plan 6'))) && no(await F.call('POST', '/plans/batch', { plans: [plan('Plan 6')] })), 'also as a circuit and through the split endpoint');
ok(no(await F.call('POST', '/plans', { ...plan('Plan 6'), planTier: 'pro', userId: P.user.id, isTemplate: true })) && await F.count() === 5 && await P.count() === 0, 'claiming to be Pro or someone else in the request changes nothing');

const five = await F.list(), one = five[0]; x = await F.call('PUT', `/plans/${one.id}`, { title: 'Renamed', exercises: [{ ...one.exercises[0], sets: 4 }] }); ok(x.s === 200 && x.j.plan.title === 'Renamed' && x.j.plan.exercises[0].sets === 4 && await F.count() === 5, 'editing at 5 of 5 works and adds nothing', x);
ok((await F.call('PUT', '/plans/plan-does-not-exist', plan('Sneaky'))).s === 404 && (await P.call('PUT', `/plans/${one.id}`, { title: 'Mine' })).s === 404 && await F.count() === 5, 'changing a plan that is not there does not create one');
ok(JSON.stringify((await F.list()).filter((p) => p.id !== one.id)) === JSON.stringify(five.filter((p) => p.id !== one.id)), 'the other plans are untouched');
ok((await F.call('DELETE', `/plans/${one.id}`)).s === 200 && await F.count() === 4, 'deleting one leaves four'); x = await F.call('POST', '/plans/batch', { plans: [plan('A'), plan('B')] }); ok(no(x) && /1 of 5 left/.test(x.j.error) && await F.count() === 4, 'two do not fit in one place, and neither is saved', x); ok((await F.call('POST', '/plans', plan('In its place'))).s === 201 && no(await F.call('POST', '/plans', plan('Plan 6'))), 'the free place can be used once');

const G = await person('Racer', false), at = await Promise.all(Array.from({ length: 15 }, (_, i) => G.call('POST', i % 3 ? '/plans' : '/plans/batch', i % 3 ? plan(`R${i}`) : { plans: [plan(`R${i}`)] }))); ok(at.filter((y) => y.s === 201).length === 5 && at.filter(no).length === 10 && await G.count() === 5, '15 requests at once store exactly five', at.map((y) => y.s));
const N = await person('Newcomer', false), setup = { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, onboardingCompleted: true }; await Promise.all(Array.from({ length: 6 }, () => N.call('PUT', '/profile', setup))); ok(await N.count() === 1, 'finishing the setup several times gives one starter plan', await N.count());

for (let i = 1; i <= 8; i++) await P.call('POST', '/plans', plan(`P${i}`)); ok(await P.count() === 8 && (await P.call('POST', '/plans/batch', { plans: [plan('A'), plan('B'), plan('C')] })).s === 201 && await P.count() === 11, 'Pro saves as many as it likes', await P.count());
ok((await P.call('GET', '/training/programme')).s === 200 && (await P.call('POST', '/training/programme', { planId: (await P.list())[0].id, weeks: 4 })).s === 201 && (await F.call('POST', '/training/programme', { planId: five[1].id, weeks: 4 })).s === 403, 'other Pro features are still Pro only');
const before = await P.list(); ok((await P.call('POST', '/subscriptions/cancel')).s === 200, 'Pro is cancelled'); const after = await P.list(); ok(JSON.stringify(after) === JSON.stringify(before), 'and all 11 plans are kept'); x = await P.call('POST', '/plans', plan('One more')); ok(no(x) && /You keep all 11/.test(x.j.error), 'but no new one until there is room', x); ok((await P.call('PUT', `/plans/${after[0].id}`, { title: 'Still mine' })).s === 200, 'and they can be edited');
console.log(`e2e-plan-limit: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

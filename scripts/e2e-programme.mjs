// End-to-end checks for multi-week programmes against a running server (throwaway database).
// Usage: BASE=http://127.0.0.1:3055 node scripts/e2e-programme.mjs
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
function client() {
  let cookie = '';
  const call = async (method, path, body) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    return { s: r.status, j, text };
  };
  return { call };
}
const sfx = Date.now().toString().slice(-7);
const pro = client(), free = client(), other = client();
const pw = 'Kestrel7Lift';
let r = await pro.call('POST', '/auth/signup', { name: 'Pro Prog', email: `pp${sfx}@t.com`, password: pw, confirmPassword: pw, startTrial: true }); ok(r.s === 201, 'pro signup', r.j);
r = await free.call('POST', '/auth/signup', { name: 'Free Prog', email: `fp${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'free signup');
r = await other.call('POST', '/auth/signup', { name: 'Other Prog', email: `op${sfx}@t.com`, password: pw, confirmPassword: pw, startTrial: true }); ok(r.s === 201, 'other signup');
const exs = (await pro.call('GET', '/exercises')).j.exercises;
const mk = (c, kind) => c.call('POST', '/plans', { title: 'Upper', exercises: [{ exerciseId: exs[0].id, sets: 3, reps: '8', restSec: 90 }, { exerciseId: exs[1].id, sets: 4, reps: '10', restSec: 90 }] });
r = await mk(pro); ok(r.s === 201, 'plan', r.j); const planId = r.j.plan.id;
r = await mk(free); const freePlan = r.j.plan.id;
r = await mk(other); const otherPlan = r.j.plan.id;

r = await pro.call('GET', '/training/programme'); ok(r.s === 200 && r.j.programme === null, 'no programme yet', r.j);
r = await free.call('POST', '/training/programme', { planId: freePlan, weeks: 4 }); ok(r.s === 403, 'free cannot create', r.s);
r = await pro.call('POST', '/training/programme', { planId, weeks: 2 }); ok(r.s === 400, 'too short rejected', r.s);
r = await pro.call('POST', '/training/programme', { planId, weeks: 13 }); ok(r.s === 400, 'too long rejected');
r = await pro.call('POST', '/training/programme', { planId, weeks: 4.5 }); ok(r.s === 400, 'fractional rejected');
r = await pro.call('POST', '/training/programme', { planId: otherPlan, weeks: 4 }); ok(r.s === 404, 'cannot use someone else\'s plan', r.s);
r = await pro.call('POST', '/training/programme', { planId, weeks: 4, startDate: '2020-01-01' }); ok(r.s === 400, 'old start rejected');
r = await pro.call('POST', '/training/programme', { planId, weeks: 4, startDate: '2026-02-31' }); ok(r.s === 400, 'impossible date rejected');
r = await pro.call('POST', '/training/programme', { planId, weeks: 4 });
ok(r.s === 201 && r.j.status.state === 'active' && r.j.status.week === 1 && r.j.currentWeek.exercises.map((e) => e.sets).join() === '3,4' && r.j.schedule.length === 4 && r.j.schedule[3].phase === 'deload', 'programme created, week 1 planned sets', r.j);
r = await pro.call('POST', '/training/programme', { planId, weeks: 8 }); ok(r.s === 201 && r.j.programme.weeks === 8, 'new programme replaces the old one');
r = await pro.call('GET', '/training/programme'); ok(r.j.programme.weeks === 8, 'only the new one is active');
r = await other.call('GET', '/training/programme'); ok(r.j.programme === null, 'other user sees nothing');
await pro.call('PUT', `/plans/${planId}`, { title: 'Upper', exercises: [{ exerciseId: exs[0].id, sets: 9, reps: '8', restSec: 90 }] });
r = await pro.call('GET', '/training/programme'); ok(r.j.currentWeek.exercises[0].baseSets === 3, 'editing the plan does not change a running programme', r.j.currentWeek?.exercises);
r = await pro.call('POST', '/training/programme', { planId, weeks: 4, startDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) });
ok(r.s === 201 && r.j.status.state === 'upcoming' && r.j.currentWeek === null, 'future start is upcoming', r.j.status);
r = await pro.call('DELETE', '/training/programme'); ok(r.s === 204, 'end programme');
r = await pro.call('GET', '/training/programme'); ok(r.j.programme === null, 'ended');
r = await pro.call('GET', '/account/export?format=json'); ok(r.s === 200 && /"programmes"/.test(r.text), 'export includes programmes');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

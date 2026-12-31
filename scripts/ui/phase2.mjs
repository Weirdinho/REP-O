// Browser checks for Phase 2: strength, weekly sets by muscle, muscle detail, schedule card, coach suggestions, saving a coach workout, tucking the button.
// Needs a throwaway server and its database: BASE, MONGO (full URI incl. database name), REVENUECAT_WEBHOOK_SECRET.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import mongoose from 'mongoose';
const BASE = process.env.BASE ?? 'http://127.0.0.1:3055', H = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' }, OUT = '/tmp/repwise-ui-p2-', SECRET = process.env.REVENUECAT_WEBHOOK_SECRET ?? 'whsec-e2e-1234567890';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 300))); if (!c) fails++; };
const db = (await mongoose.connect(process.env.MONGO)).connection.db;
const ago = (d) => new Date(Date.now() - d * 86400000 - 3600000), wd = (d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][ago(d).getUTCDay()];
const b = await chromium.launch();
for (const [name, vp, scheme] of [['phone', { width: 390, height: 844 }, 'dark'], ['desktop', { width: 1280, height: 900 }, 'light']]) {
  const ctx = await b.newContext({ viewport: vp, colorScheme: scheme, bypassCSP: true, serviceWorkers: 'block' }), pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|fonts/.test(m.text())) errs.push(m.text()); });
  const api = async (m, p, d) => (await ctx.request[m](BASE + '/api' + p, { headers: H, data: d })).json();
  const uid = (await api('post', '/auth/signup', { name: 'Ada Obi', email: `p2${name}${Date.now()}@t.com`, password: 'Passw0rd123', confirmPassword: 'Passw0rd123' })).user.id;
  await api('put', '/profile', { experience: 'Intermediate', goal: 'Muscle building', location: 'Gym', daysPerWeek: 2, sessionDurationMin: 45, targetMuscles: ['Chest', 'Calves'], onboardingCompleted: true });
  for (const p of (await api('get', '/plans')).plans) await ctx.request.delete(BASE + '/api/plans/' + p.id, { headers: H });
  const ex = (await api('get', '/exercises')).exercises, bp = ex.find((e) => e.name === 'Barbell Bench Press') ?? ex.find((e) => /bench press/i.test(e.name)), sq = ex.find((e) => e.id === 'barbell-back-squat');
  const plan = (await api('post', '/plans', { title: 'Full body', scheduledDays: [wd(2)], exercises: [{ exerciseId: bp.id, sets: 4, reps: '8-12', restSec: 60 }, { exerciseId: sq.id, sets: 3, reps: '8-12', restSec: 60 }] })).plan;
  await db.collection('workoutplans').updateOne({ _id: plan.id }, { $set: { createdAt: ago(60) } });
  const set = (kg, reps) => ({ weightKg: kg, reps, completed: true, type: 'normal' });
  await db.collection('workoutsessions').insertMany(Array.from({ length: 9 }, (_, i) => ({ _id: `sess-${uid}-${i}`, userId: uid, planId: plan.id, title: 'Full body', durationSec: 2400, completedAt: ago(1 + i * 7), newPRs: [], totalSets: 9, totalReps: 78, totalVolumeKg: 4000,
    exercises: [{ exerciseId: bp.id, exerciseName: bp.name, muscleGroup: bp.muscleGroup, sets: Array.from({ length: 6 }, (_, k) => ({ setNumber: k + 1, ...set(60, 9) })) }, { exerciseId: sq.id, exerciseName: sq.name, muscleGroup: sq.muscleGroup, sets: [1, 2, 3].map((n) => ({ setNumber: n, ...set(100 - i * 2.5, 8) })) }] })));
  const seg = (n) => pg.getByRole('group', { name: 'Progress sections' }).getByRole('button', { name: n });
  const esc = async () => { for (let i = 0; i < 8; i++) { if (!(await pg.getByRole('dialog').first().isVisible().catch(() => false))) break; await pg.keyboard.press('Escape'); await pg.waitForTimeout(400); } };
  const open = async () => { await pg.goto(BASE + '/app'); await pg.waitForTimeout(3000); await esc(); await pg.getByRole('button', { name: /^Progress/ }).first().click(); await seg('Strength').waitFor({ timeout: 10000 }); };
  const wide = () => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await open();
  // Free
  await seg('Strength').click(); await pg.getByRole('heading', { name: 'Strength', exact: true }).waitFor(); await pg.waitForTimeout(500);
  ok(await pg.getByText('Plateau', { exact: true }).count() === 0 && await pg.getByRole('button', { name: /See what Pro adds/ }).isVisible(), `${name} free sees lifts, no plateau, and what Pro adds`); await pg.screenshot({ path: `${OUT}strength-free-${name}.png`, fullPage: true });
  await seg('Body map').click(); await pg.getByRole('heading', { name: 'Weekly sets by muscle' }).waitFor({ timeout: 10000 }); ok(await pg.getByText('Could use more').count() === 0, `${name} free volume check has no flags`);
  // Pro
  const now = Date.now(); const wh = await ctx.request.post(BASE + '/api/webhooks/revenuecat', { headers: { ...H, Authorization: `Bearer ${SECRET}` }, data: { api_version: '1.0', event: { id: `ui-${uid}`, type: 'INITIAL_PURCHASE', app_user_id: uid, product_id: 'repwise_pro_annual', store: 'PLAY_STORE', environment: 'SANDBOX', period_type: 'TRIAL', entitlement_ids: ['pro'], event_timestamp_ms: now, purchased_at_ms: now - 1000, expiration_at_ms: now + 6048e5 } } }); ok(wh.ok(), `${name} account is Pro`);
  await open(); const sched = pg.getByRole('region', { name: 'Planned days and real days' }); await sched.waitFor({ timeout: 10000 }); await sched.scrollIntoViewIfNeeded(); await pg.screenshot({ path: `${OUT}schedule-${name}.png` });
  await sched.getByRole('button', { name: `Plan ${wd(1)} instead` }).click(); await pg.waitForTimeout(1200); ok((await api('get', '/plans')).plans[0].scheduledDays.join() === wd(1), `${name} plan day changed on tap`);
  await seg('Strength').click(); await pg.getByText('Plateau', { exact: true }).waitFor({ timeout: 8000 }); ok(await pg.getByText('Drop to 55 kg and build back up').isVisible() && await pg.getByText(/^Next: \d+ kg/).first().isVisible(), `${name} plateau options and milestone`); await pg.screenshot({ path: `${OUT}strength-pro-${name}.png`, fullPage: true }); ok(await wide(), `${name} strength fits`);
  await seg('Body map').click(); const vc = pg.getByRole('region', { name: 'Weekly sets by muscle' }); await vc.waitFor(); await vc.getByRole('button', { name: /Calves/ }).click(); ok(await vc.getByText('Exercises you can add').isVisible(), `${name} focus muscle without work offers exercises`);
  await vc.scrollIntoViewIfNeeded(); await vc.screenshot({ path: `${OUT}volume-${name}.png` });
  await pg.getByRole('button', { name: 'Custom' }).click(); await pg.getByRole('button', { name: '6 months' }).click(); await pg.waitForTimeout(1200); ok(await pg.getByRole('button', { name: '6 months' }).getAttribute('aria-pressed') === 'true', `${name} six-month range`);
  await pg.getByRole('heading', { name: 'Most trained' }).locator('..').getByRole('button').first().click(); await pg.getByText('Performance on these exercises').waitFor({ timeout: 8000 }); ok(await pg.getByText('Exercises that train it').isVisible(), `${name} muscle detail has exercises and performance`);
  await pg.getByRole('region', { name: /details$/ }).screenshot({ path: `${OUT}muscle-${name}.png` }); ok(await wide(), `${name} body map fits`);
  // coach button: drag past the edge, reload, bring back
  await pg.getByText(/is now planned for/).waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  const fab = pg.getByTestId('floating-coach'), tab = pg.getByTestId('floating-coach-tab'); const bx = await fab.boundingBox(), cx = bx.x + 26, cy = bx.y + 26;
  await pg.mouse.move(cx, cy); await pg.mouse.down(); await pg.mouse.move(cx - 60, cy - 80, { steps: 6 }); await pg.mouse.move(vp.width - 1, cy - 80, { steps: 8 }); await pg.mouse.up(); await pg.waitForTimeout(500);
  ok(await tab.isVisible() && (await tab.boundingBox()).x >= vp.width - 40, `${name} button tucks at the edge`, await tab.boundingBox().catch(() => null)); await pg.screenshot({ path: `${OUT}tucked-${name}.png` });
  await pg.reload(); await pg.waitForTimeout(3000); await esc(); ok(await tab.isVisible(), `${name} stays tucked after reload`); await tab.click(); await pg.waitForTimeout(400); ok(await fab.isVisible(), `${name} comes back`);
  await fab.focus(); await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); ok(await tab.isVisible(), `${name} Escape tucks it`); await tab.click();
  // coach
  await db.collection('aiconversations').insertOne({ _id: `conv-${uid}`, userId: uid, title: 'Calf day', createdAt: new Date(), updatedAt: new Date(), messages: [{ id: 'm1', role: 'user', content: 'Give me a calf session', createdAt: new Date().toISOString() }, { id: 'm2', role: 'assistant', createdAt: new Date().toISOString(), content: 'Here is one.\n\n```repwise-workout\n' + JSON.stringify({ title: 'Calves and bench', exercises: [{ name: bp.name, sets: 3, reps: '8', muscles: [] }, { name: 'Moon Press', sets: 3, reps: '8', muscles: [] }] }) + '\n```\n\nGood luck.' }] });
  await pg.getByRole('button', { name: /^Progress/ }).first().click(); await pg.waitForTimeout(400); const fb = await fab.boundingBox(); ok(fb.x > 0 && fb.x + fb.width <= vp.width, `${name} button is on screen after coming back`, fb); await pg.mouse.click(fb.x + 26, fb.y + 26); await pg.getByRole('heading', { name: 'REPWISE AI Coach' }).waitFor(); await pg.waitForTimeout(1500);
  const nt = pg.getByRole('button', { name: 'New Thread' }); await nt.click(); const first = await pg.getByRole('button', { name: /has stalled/ }).first(); ok(await first.isVisible().catch(() => false), `${name} opening questions come from the logs`); await pg.screenshot({ path: `${OUT}coach-${name}.png` });
  await pg.getByRole('button', { name: 'Calf day', exact: true }).click(); await pg.getByRole('button', { name: 'Save as a plan' }).click(); await pg.getByText('Saved to your plans.').waitFor({ timeout: 8000 }); const saved = (await api('get', '/plans')).plans.find((p) => p.title === 'Calves and bench'); ok(saved?.exercises.length === 1 && await pg.getByText(/left out: Moon Press/).isVisible(), `${name} coach workout saved as a plan`, saved); await pg.screenshot({ path: `${OUT}save-${name}.png` });
  ok(await wide() && errs.length === 0, `${name} no sideways scroll or errors`, errs); await ctx.close();
}
await b.close(); await mongoose.disconnect(); console.log(fails ? 'FAILURES ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);

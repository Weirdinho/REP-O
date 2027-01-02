// Accessibility check of every main screen with axe-core (WCAG 2.2 A and AA), on a phone in the dark theme and a computer in the light theme.
// Needs playwright and axe-core (npm install --no-save playwright axe-core). Throwaway server only: BASE.
import { createRequire } from 'module'; import fs from 'node:fs'; const require = createRequire(import.meta.url), { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3055', H = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' };
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'), found = new Map(); let scans = 0, skipped = 0;
const b = await chromium.launch();
for (const [name, viewport, theme] of [['phone', { width: 390, height: 844 }, 'dark'], ['desktop', { width: 1280, height: 900 }, 'light']]) {
  const c = await b.newContext({ viewport, bypassCSP: true, serviceWorkers: 'block', reducedMotion: 'reduce' }); await c.addInitScript((t) => localStorage.setItem('repwise_theme', t), theme);
  const p = await c.newPage(); p.setDefaultTimeout(9000);
  const scan = async (screen) => {
    await p.waitForTimeout(600); await p.evaluate(axe); scans++;
    const r = await p.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
    for (const v of r.violations) for (const n of v.nodes) { const k = `${v.id} | ${n.html.replace(/\s+/g, ' ').slice(0, 170)}`; const e = found.get(k) ?? { msg: n.failureSummary.split('\n').slice(1, 3).join(' ').trim().slice(0, 220), where: new Set() }; e.where.add(`${name}: ${screen}`); found.set(k, e); }
  };
  const step = async (what, f) => { try { await f(); } catch (e) { skipped++; console.log(`FAIL could not open ${name}: ${what}: ${String(e).split('\n')[0]}`); } };
  const live = () => p.locator('#prerendered').waitFor({ state: 'detached' }); await p.goto(BASE + '/'); await live(); await scan('website'); await p.goto(BASE + '/privacy'); await live(); await scan('privacy policy'); await p.goto(BASE + '/app'); await scan('app welcome');
  await step('sign in', async () => { await p.getByRole('button', { name: /already have an account|^Sign in|^Log in/i }).first().click(); await scan('sign in'); });
  await step('create account', async () => { await p.goto(BASE + '/app'); await p.getByRole('button', { name: /create|sign up|get started/i }).first().click(); await scan('create account'); });
  const api = async (m, u, d) => (await c.request[m](BASE + '/api' + u, { headers: H, data: d })).json();
  await api('post', '/auth/signup', { name: 'Ada Obi', email: `axe${name}${Date.now()}@t.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift' });
  await p.goto(BASE + '/app'); await p.getByRole('heading', { name: 'Athlete Basics' }).waitFor(); await scan('onboarding');
  await api('put', '/profile', { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, onboardingCompleted: true });
  const ex = (await api('get', '/exercises')).exercises.find((e) => e.name === 'Barbell Bench Press');
  for (const d of [27, 25, 23, 20, 18, 16, 13, 11, 9, 6, 4, 2]) await api('post', '/workouts', { clientId: `axe-${name}-${d}-${Date.now()}`, title: 'Push', durationSec: 2400, completedAt: new Date(Date.now() - d * 864e5 - 6e4).toISOString(), exercises: [{ exerciseId: ex.id, exerciseName: ex.name, muscleGroup: 'Chest', sets: [1, 2, 3].map(() => ({ weightKg: 60 + (27 - d) / 4, reps: 8, rpe: 7, completed: true, type: 'normal' })) }] });
  await api('post', '/progress/measurement', { weightKg: 80, waistCm: 84 });
  const esc = async () => { for (let i = 0; i < 14; i++) { if (!(await p.getByRole('dialog').first().isVisible().catch(() => false))) break; await p.keyboard.press('Escape'); await p.waitForTimeout(300); } };
  const open = async (re) => { await p.goto(BASE + '/app'); await p.waitForTimeout(1800); await esc(); if (!re) return; const l = p.getByRole('button', { name: re }).first(); if (!(await l.isVisible().catch(() => false))) await p.getByRole('button', { name: /^More/ }).last().click(); await p.waitForTimeout(300); await p.getByRole('button', { name: re }).first().click(); await p.waitForTimeout(1000); await esc(); };
  const tabs = async (screen) => { for (const t of await p.getByRole('tab').allInnerTexts()) await step(`${screen} ${t}`, async () => { await p.getByRole('tab', { name: t }).first().click(); await scan(`${screen}, ${t}`); }); };
  await open(); await scan('home');
  for (const [screen, re] of [['workouts', /^Workouts/], ['exercises', /^Exercise/], ['coach', /^AI Coach/]]) await step(screen, async () => { await open(re); await scan(screen); });
  for (const [screen, re, inside] of [['cardio and mobility', /^Workouts/, 'Cardio & mobility'], ['videos', /^Exercise/, 'Videos'], ['supplements guide', /^Nutrition/, /Supplements guide/]]) await step(screen, async () => { await open(re); await p.locator('main').getByRole('button', { name: inside }).first().click(); await p.waitForTimeout(700); await scan(screen); });
  for (const [screen, re] of [['community', /^Community/], ['nutrition', /^Nutrition/]]) await step(screen, async () => { await open(re); await scan(screen); await tabs(screen); });
  await step('exercise', async () => { await open(/^Exercise/); await p.getByText('Barbell Bench Press').first().click(); await p.waitForTimeout(900); await scan('exercise details, with own history'); });
  await step('progress', async () => { await open(/^Progress/); for (const s of ['Overview', 'Strength', 'Body map', 'Recovery', 'Review']) { await p.getByRole('group', { name: 'Progress sections' }).getByRole('button', { name: s }).click(); await p.waitForTimeout(800); await esc(); if (s === 'Overview') { await p.getByRole('button', { name: 'Year', exact: true }).last().click(); await p.getByText('Milestones').click(); } await scan(`progress, ${s}`); } });
  await step('profile', async () => { await open(/^Profile/); await scan('profile'); await p.getByRole('button', { name: 'Edit profile' }).click(); await scan('profile, editing'); await p.getByRole('button', { name: /^Cancel/ }).first().click(); for (const t of ['Subscription', 'Settings & privacy']) { await p.getByRole('button', { name: t }).click(); await scan(t); } await p.getByRole('button', { name: 'Change password' }).click(); await scan('change password'); });
  // A control half under the app bar counts as too small, so the page is scanned from the top.
  const top = () => p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await step('own workout', async () => { await open(/^Workouts/); await p.getByRole('radio', { name: 'My own' }).click(); await p.getByRole('button', { name: 'Choose exercises' }).click(); const d = p.getByRole('dialog', { name: 'Add exercises' }); for (const x of ['Barbell Bench Press', 'Diamond Push-Up']) { await d.getByLabel('Search exercises').fill(x); await d.getByRole('button', { name: new RegExp(`^${x}`) }).first().click(); } await scan('choosing exercises'); await d.getByRole('button', { name: /^Add 2/ }).click(); await p.getByRole('button', { name: '10 reps, all sets' }).click(); await top(); await scan('own workout, editing'); await p.getByRole('button', { name: /^2\. Diamond/ }).click(); await p.getByLabel('Set 1 reps', { exact: true }).fill('0'); await p.getByRole('button', { name: 'Save workout' }).click(); await top(); await scan('own workout, with a mistake'); });
  await step('circuit', async () => { await open(/^Workouts/); await p.getByRole('radio', { name: 'Circuit' }).click(); await p.getByRole('button', { name: 'Add exercise', exact: true }).click(); await p.getByRole('dialog').getByRole('button', { name: /^Barbell/ }).first().click(); await top(); await scan('circuit builder'); });
  await step('workout', async () => { await open(/^Workouts/); await p.getByRole('button', { name: 'Start', exact: true }).first().click(); await p.getByText(/^Weight \(/).first().waitFor(); await scan('workout'); await p.getByRole('button', { name: /^Mark set 1 complete/ }).first().click(); await scan('workout, resting'); });
  await c.close();
}
await b.close();
for (const [k, v] of found) console.log(`FAIL ${k}\n       ${v.msg}\n       ${[...v.where].slice(0, 5).join('; ')}`);
console.log(found.size || skipped ? `FAILURES ${found.size + skipped} in ${scans} screens` : `ALL OK, ${scans} screens`); process.exit(found.size || skipped ? 1 : 0);

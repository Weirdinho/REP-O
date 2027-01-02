// Browser checks for Phase 4: units everywhere, preferences, consistency and year calendar, security. Throwaway server only: BASE, MONGO (to insert an older history).
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
import mongoose from 'mongoose';
const BASE = process.env.BASE ?? 'http://127.0.0.1:3055', H = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' }, OUT = '/tmp/repwise-ui-p4-';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 400))); if (!c) fails++; };
await mongoose.connect(process.env.MONGO); const col = mongoose.connection.collection('workoutsessions');
const LB = 0.45359237, kg = (lb) => Math.round(lb * LB * 100) / 100, day = 86400000;
const b = await chromium.launch();
for (const [name, vp, theme] of [['phone', { width: 390, height: 844 }, 'dark'], ['desktop', { width: 1280, height: 900 }, 'light']]) {
  const ctx = await b.newContext({ viewport: vp, colorScheme: theme, bypassCSP: true, serviceWorkers: 'block' }), pg = await ctx.newPage(), errs = [];
  pg.setDefaultTimeout(12000);
  pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|fonts/.test(m.text())) errs.push(m.text()); });
  const api = async (m, p, d) => (await ctx.request[m](BASE + '/api' + p, { headers: H, data: d })).json();
  const email = `p4${name}${Date.now()}@t.com`;
  const uid = (await api('post', '/auth/signup', { name: 'Ada Obi', email, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift' })).user.id;
  const wide = () => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const esc = async () => { for (let i = 0; i < 10; i++) { if (!(await pg.getByRole('dialog').first().isVisible().catch(() => false))) break; await pg.keyboard.press('Escape'); await pg.waitForTimeout(400); } };
  const home = async () => { await pg.goto(BASE + '/app'); await pg.waitForTimeout(2800); await esc(); };
  const go = async (n) => { const l = pg.getByRole('button', { name: n }).first(); if (!(await l.isVisible().catch(() => false))) await pg.getByRole('button', { name: /^More/ }).last().click(); await pg.waitForTimeout(300); await pg.getByRole('button', { name: n }).first().click(); await pg.waitForTimeout(900); };
  const kgLeft = () => pg.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const out = []; while (w.nextNode()) { const e = w.currentNode.parentElement; if (/\d\s?kg\b|\(kg\)/.test(w.currentNode.textContent) && e?.getClientRects().length) out.push(w.currentNode.textContent.trim()); } return out; });

  // onboarding: choose pounds and feet, then type in them
  await pg.goto(BASE + '/app'); await pg.getByRole('heading', { name: 'Athlete Basics' }).waitFor();
  await pg.getByRole('radio', { name: 'Pounds' }).click(); await pg.waitForTimeout(500); await pg.getByRole('radio', { name: 'Feet and inches' }).click(); await pg.waitForTimeout(500);
  ok(await pg.locator('#ob-weight').inputValue() === '158.7' && await pg.locator('#ob-height').inputValue() === "5'9", `${name} onboarding shows the chosen units`, [await pg.locator('#ob-weight').inputValue(), await pg.locator('#ob-height').inputValue()]);
  await pg.screenshot({ path: `${OUT}onboarding-${name}.png` });
  await pg.locator('#ob-height').fill('tall'); await pg.getByRole('button', { name: /Continue|Next/ }).click(); ok(await pg.getByText('Check your height.').first().isVisible(), `${name} unreadable height is caught`);
  await pg.locator('#ob-height').fill("5'10"); await pg.locator('#ob-weight').fill('165');
  for (let i = 0; i < 2; i++) { await pg.getByRole('button', { name: /Continue|Next/ }).click(); await pg.waitForTimeout(300); }
  await pg.getByRole('button', { name: /Finish|Create|Generate|Complete|Start/ }).last().click(); await pg.waitForTimeout(2500);
  const me = (await api('get', '/auth/me')).user.profile; ok(me.heightCm === 177.8 && me.weightKg === kg(165) && me.units.weight === 'lb', `${name} saved in centimetres and kilograms`, me);

  // eleven weeks of history: three days a week, one week off
  await api('put', '/profile', { daysPerWeek: 3 });
  const ex = (await api('get', '/exercises')).exercises.find((e) => e.name === 'Barbell Bench Press'), now = Date.now(), dow = (new Date().getDay() + 6) % 7, rows = [];
  for (let w = 1; w <= 11; w++) for (const d of [0, 2, 4]) { if (w === 3) continue; const t = new Date(now - (dow + 7 * w - d) * day), lb = 135 + (11 - w) * 5; rows.push({ _id: `s4-${uid}-${w}-${d}`, userId: uid, title: 'Push day', durationSec: 2700, completedAt: t, newPRs: [], totalSets: 3, totalReps: 24, totalVolumeKg: 24 * kg(lb), exercises: [{ exerciseId: ex.id, exerciseName: ex.name, muscleGroup: 'Chest', sets: [1, 2, 3].map((n) => ({ setNumber: n, weightKg: kg(lb), reps: 8, rpe: 7, completed: true, type: 'normal' })) }] }); }
  await col.insertMany(rows);
  await api('post', '/progress/measurement', { weightKg: kg(165), waistCm: 82.6 });

  // progress
  await home(); ok((await kgLeft()).length === 0, `${name} home has no kilograms left`, await kgLeft());
  await go(/^Progress/); const cs = pg.getByRole('region', { name: 'Consistency', exact: true }); await cs.getByText('of 100').waitFor();
  ok(await cs.getByText('88', { exact: true }).isVisible() && await cs.getByText('You reached 3 days in 7 of the last 8 full weeks.').isVisible(), `${name} consistency score`, await cs.innerText());
  const cal = pg.getByRole('region', { name: 'Calendar', exact: true }); await esc(); await cal.getByRole('button', { name: 'Year', exact: true }).click(); await pg.getByText('Milestones', { exact: true }).click(); ok(await pg.getByRole('img', { name: /Activity calendar\. 30 active days/ }).isVisible() && await pg.getByText(/Reached 25 on/).isVisible(), `${name} year and milestones`);
  await pg.waitForTimeout(1200); await esc(); await cal.locator('rect[class*="B7F36B"]').nth(20).click(); ok(/Workout, 45 min/.test(await cal.innerText()), `${name} a day tells what was done`);
  ok((await kgLeft()).length === 0, `${name} progress has no kilograms left`, await kgLeft()); ok(await wide(), `${name} progress fits`); await pg.screenshot({ path: `${OUT}progress-${name}.png`, fullPage: true });
  await pg.getByRole('group', { name: 'Progress sections' }).getByRole('button', { name: 'Strength' }).click(); await pg.waitForTimeout(700); ok((await kgLeft()).length === 0 && await pg.getByText(/ lb/).first().isVisible(), `${name} strength in pounds`, await kgLeft()); await pg.screenshot({ path: `${OUT}strength-${name}.png` });

  // preferences and profile
  await home(); await go(/^Profile|^Account|^Settings/); await pg.getByRole('button', { name: 'Edit profile' }).waitFor();
  ok(await pg.getByText('5 ft 10 in').isVisible() && await pg.getByText('165 lb').first().isVisible(), `${name} profile reads in feet and pounds`);
  await pg.getByRole('button', { name: 'Edit profile' }).click(); await pg.locator('#pf-weightKg').fill('9999'); await pg.locator('#pf-weightKg').blur(); ok(await pg.getByText('Weight must be 56–771 lb.').isVisible(), `${name} limits are in pounds`);
  await pg.locator('#pf-weightKg').fill('170'); await pg.getByRole('button', { name: /^Save/ }).last().click(); await pg.getByRole('button', { name: 'Edit profile' }).waitFor(); ok((await api('get', '/auth/me')).user.profile.weightKg === kg(170), `${name} edited weight is stored in kilograms`);
  await pg.getByRole('button', { name: 'Settings & privacy' }).click(); await pg.getByRole('radiogroup', { name: 'Theme' }).waitFor();
  await pg.getByRole('radio', { name: 'Light' }).click(); const light = await pg.evaluate(() => !document.documentElement.classList.contains('dark')); await pg.getByRole('radio', { name: 'Match device' }).click(); await pg.waitForTimeout(200);
  ok(light && await pg.evaluate(() => document.documentElement.classList.contains('dark')) === (theme === 'dark'), `${name} theme follows the device`);
  await pg.emulateMedia({ colorScheme: theme === 'dark' ? 'light' : 'dark' }); await pg.waitForTimeout(200); ok(await pg.evaluate(() => document.documentElement.classList.contains('dark')) === (theme !== 'dark'), `${name} and changes with it`); await pg.emulateMedia({ colorScheme: theme });
  await pg.getByRole('switch', { name: 'Start rest automatically' }).click(); await pg.waitForTimeout(500); await pg.getByLabel(/Default rest/).selectOption('180'); await pg.waitForTimeout(600);
  const wp = (await api('get', '/auth/me')).user.profile.workoutPrefs; ok(wp.autoRest === false && wp.defaultRestSec === 180, `${name} workout preferences saved`, wp); ok(await wide(), `${name} settings fit`); await pg.screenshot({ path: `${OUT}settings-${name}.png`, fullPage: true });

  // workout in pounds with rest started by hand
  const plan = await api('post', '/plans', { title: 'Bench only', split: 'Custom', goal: 'Strength', experience: 'Intermediate', location: 'Gym', durationMin: 30, scheduledDays: [], exercises: [{ exerciseId: ex.id, exerciseName: ex.name, targetMuscles: ['Chest'], sets: 2, reps: '8', restSec: 90 }] });
  await home(); await go(/^Workouts|^Plans|^Train/); await pg.getByText('Bench only').first().waitFor(); const card = pg.locator('article, li, div').filter({ hasText: 'Bench only' }).filter({ has: pg.getByRole('button', { name: /Start/ }) }).last(); await card.getByRole('button', { name: /Start/ }).first().click(); await pg.getByText('Weight (lb)').first().waitFor(); await pg.waitForTimeout(800);
  const w1 = pg.getByLabel('Set 1 weight in lb'); ok(Number(await w1.inputValue()) % 5 === 0, `${name} set weight is a round number of pounds`, await w1.inputValue());
  const before = Number(await w1.inputValue()); await pg.getByRole('button', { name: '5 lb more' }).click(); await pg.waitForTimeout(150); ok(Number(await w1.inputValue()) === before + 5, `${name} steps of five pounds`);
  await w1.fill('225'); await w1.blur(); ok(await w1.inputValue() === '225', `${name} typed pounds stay as typed`);
  await pg.getByRole('button', { name: 'Plates for set 1' }).click(); ok(await pg.getByText('45 ×2 lb').isVisible() && await pg.getByRole('button', { name: 'Use 225 lb' }).isVisible(), `${name} plates in pounds`); await pg.screenshot({ path: `${OUT}plates-${name}.png` }); await esc();
  await pg.getByRole('button', { name: 'Mark set 1 complete' }).click(); await pg.waitForTimeout(500); ok(await pg.getByRole('region', { name: 'Rest timer' }).count() === 0, `${name} rest does not start by itself`);
  await pg.getByRole('button', { name: 'Start rest' }).click(); ok(await pg.getByRole('timer', { name: 'Rest remaining' }).innerText().then((t) => /^(3:00|2:5\d)$/.test(t)), `${name} rest started by hand uses the default`);
  ok((await kgLeft()).length === 0, `${name} workout has no kilograms left`, await kgLeft()); await pg.screenshot({ path: `${OUT}workout-${name}.png` });
  await pg.getByRole('button', { name: /^Finish/ }).first().click(); await pg.waitForTimeout(600); const conf = pg.getByRole('dialog').getByRole('button', { name: /Finish|Save/ }).first(); if (await conf.isVisible().catch(() => false)) await conf.click(); await pg.getByText('Total Volume').waitFor(); await pg.waitForTimeout(1500);
  ok((await kgLeft()).length === 0 && await pg.getByText(/1,(799|800) lb/).first().isVisible(), `${name} results in pounds`, await kgLeft()); await pg.screenshot({ path: `${OUT}results-${name}.png`, fullPage: true });
  ok((await api('get', '/workouts')).sessions[0].exercises[0].sets[0].weightKg === kg(225), `${name} the log is in kilograms`);

  // security
  await home(); await go(/^Profile|^Account|^Settings/); await pg.getByRole('button', { name: 'Settings & privacy' }).click(); await pg.getByRole('button', { name: 'Change password' }).click();
  await pg.getByLabel('Current password').fill('wrong-one1'); await pg.getByLabel('New password', { exact: true }).fill('Newpass456'); await pg.getByLabel('Repeat the new password').fill('Newpass456'); const send = pg.getByRole('dialog').getByRole('button', { name: 'Change password' }); await send.click(); ok(await pg.getByText('Your current password is not correct.').isVisible() || (await pg.getByText('Your current password is not correct.').waitFor(), true), `${name} wrong password explained`);
  await pg.screenshot({ path: `${OUT}password-${name}.png` }); await pg.getByLabel('Current password').fill('Kestrel7Lift'); await send.click(); await pg.getByRole('dialog').waitFor({ state: 'detached' }); await pg.waitForTimeout(400); /* the sheet's step in the history is taken back first */ await home(); ok(!(await pg.getByRole('button', { name: /^(Sign in|Log in)/ }).first().isVisible().catch(() => false)) && (await api('get', '/auth/me')).user?.email === email, `${name} still signed in here after the change`);
  ok(errs.length === 0, `${name} no errors`, errs); await ctx.close();
}
await b.close(); await mongoose.disconnect(); console.log(fails ? 'FAILURES ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);

/** Workout generator in the browser: NODE_PATH=$(npm root -g) node scripts/ui/generator.mjs http://127.0.0.1:3055 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const URL_ = process.argv[2] ?? process.env.BASE ?? 'http://127.0.0.1:3055'; let bad = 0;
const ok = (c, m, x) => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : JSON.stringify(x ?? '').slice(0, 300)); if (!c) bad++; };
const b = await chromium.launch();
for (const [name, viewport, scheme] of [['phone', { width: 390, height: 844 }, 'dark'], ['small', { width: 320, height: 640 }, 'light'], ['desktop', { width: 1366, height: 850 }, 'dark']]) {
  const ctx = await b.newContext({ viewport, colorScheme: scheme, hasTouch: name !== 'desktop' }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL_);
  await p.evaluate(async ({ email }) => {
    const h = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' };
    await fetch('/api/auth/signup', { method: 'POST', headers: h, body: JSON.stringify({ name: 'Gen User', email, password: 'Gen3rator!pass', confirmPassword: 'Gen3rator!pass', acceptTerms: true }) });
    await fetch('/api/profile', { method: 'PUT', headers: h, body: JSON.stringify({ age: 30, heightCm: 175, weightKg: 75, daysPerWeek: 3, sessionDurationMin: 30, experience: 'Beginner', goal: 'Muscle building', location: 'Home', availableEquipment: ['Bodyweight'], targetMuscles: ['Chest'], limitations: 'sore wrist', onboardingCompleted: true }) });
    localStorage.setItem('repwise_welcome_seen', '1');
  }, { email: `gen-${name}-${Date.now()}@example.com` });
  await p.goto(`${URL_}/app`); await p.waitForTimeout(2500); await p.keyboard.press('Escape');
  await p.locator('nav').getByRole('button', { name: /^(Workouts|Train|Plans)$/ }).locator('visible=true').first().click();
  const form = p.locator('section[aria-labelledby="gen-title"]'); await form.waitFor({ timeout: 8000 });
  ok(await form.getByRole('radio', { name: /Home, no equipment/ }).getAttribute('aria-checked') === 'true', `${name}: place filled in from the profile`);
  ok(await form.getByLabel('Level').inputValue() === 'Beginner' && await form.getByLabel('Time').inputValue() === '30', `${name}: level and time filled in`);
  await form.screenshot({ path: `/tmp/repwise-ui-gen-form-${name}.png` });
  await form.getByRole('button', { name: 'Build my workout' }).click(); const out = p.getByRole('region', { name: 'Your workout' }); await out.waitFor();
  const text = await out.innerText(); ok(/About \d+ min/.test(text) && /Why this fits you/.test(text) && (text.match(/Why: /g) ?? []).length >= 3, `${name}: time, reasons and per-exercise reasons shown`, text);
  ok(/No equipment/.test(text) && !/Pull-Up Bar|Dumbbell|Barbell|Machine/i.test((text.match(/^\d\. .*$/gm) ?? []).join()), `${name}: no equipment exercises only`); ok(/wrist/.test(text), `${name}: wrist note is acknowledged`);
  await p.waitForTimeout(700); await out.screenshot({ path: `/tmp/repwise-ui-gen-result-${name}.png` });
  const names = () => out.locator('ol > li button.font-display').allInnerTexts(); const was = await names();
  await out.getByRole('button', { name: /^Replace / }).first().click(); const dlg = p.getByRole('dialog'); await dlg.locator('li button').first().waitFor();
  await p.screenshot({ path: `/tmp/repwise-ui-gen-swap-${name}.png` }); await dlg.locator('li button').first().click(); const now = await names();
  ok(now.length === was.length && now.filter((n, i) => n !== was[i]).length === 1, `${name}: one exercise replaced, the rest untouched`, [was, now]);
  await out.getByRole('button', { name: 'Try another version' }).click(); await p.waitForTimeout(700); ok((await names()).length >= 3, `${name}: another version`);
  await form.getByRole('radio', { name: /Home, with equipment/ }).click(); await form.getByRole('button', { name: 'Build my workout' }).click(); await p.waitForTimeout(500);
  ok(await form.getByRole('alert').getByText(/Choose the equipment/).isVisible().catch(() => false) || await form.locator('p[role=alert]').isVisible(), `${name}: missing equipment is explained next to the choice`);
  await form.getByRole('button', { name: 'Resistance Bands' }).click(); await form.getByRole('radio', { name: /Upper\/Lower/ }).click(); await form.getByRole('button', { name: 'Build my workout' }).click(); await p.waitForTimeout(800);
  ok(await out.getByRole('group', { name: 'Workouts in this split' }).getByRole('button').count() === 2, `${name}: split gives two workouts`);
  await out.getByRole('button', { name: 'Save all 2' }).click(); await p.waitForTimeout(900); ok(await p.getByText(/2 workouts saved/).first().isVisible().catch(() => false), `${name}: both saved`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scrolling`);
  const small = await form.evaluate((f) => [...f.querySelectorAll('button,select')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent)); ok(!small.length, `${name}: controls are at least 44 px high`, small);
  await p.screenshot({ path: `/tmp/repwise-ui-gen-saved-${name}.png` });
  // Doing the workout: the plan's target is shown and nothing starts with a made-up weight.
  await p.getByRole('button', { name: 'Start', exact: true }).first().click(); await p.getByText(/^Plan: \d × /).first().waitFor({ timeout: 6000 }).then(() => ok(true, `${name}: workout shows the plan target`), () => ok(false, `${name}: workout shows the plan target`));
  const kg = await p.locator('input[aria-label*="eight"]').evaluateAll((xs) => xs.map((x) => x.value)); ok(kg.every((v) => Number(v) === 0), `${name}: band and body-weight sets start at 0 kg`, kg); await p.screenshot({ path: `/tmp/repwise-ui-gen-active-${name}.png` });
  await p.goto(`${URL_}/app`); await p.waitForTimeout(2000); await p.keyboard.press('Escape'); await p.locator('nav').getByRole('button', { name: /^(Workouts|Train|Plans)$/ }).locator('visible=true').first().click(); await form.waitFor();
  // Offline: the same rules run on the device.
  await p.route('**/api/plans/generate', (r) => r.abort()); await form.getByRole('radio', { name: /Home, no equipment/ }).click(); await form.getByRole('radio', { name: 'Full Body' }).click(); await form.getByRole('button', { name: 'Build my workout' }).click(); await out.waitFor(); ok(/You are offline/.test(await out.innerText()), `${name}: works offline and says so`);
  ok(!errs.length, `${name}: no page errors`, errs); await ctx.close();
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);

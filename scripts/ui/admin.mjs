// The way into the admin area in a real browser: account, passcode, second step, recovery codes, then the parts that show and change who has access.
// Throwaway server only: BASE, ADMIN_PASSCODE. Needs playwright and axe-core.
import { createRequire } from 'module';
import fs from 'node:fs';
import { totp } from '../totp.mjs';
const require = createRequire(import.meta.url), { chromium } = require('playwright'), axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3055', PASS = process.env.ADMIN_PASSCODE ?? 'adminpass-e2e-1234', H = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' }, run = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
let fails = 0; const ok = (c, m, x) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c || x === undefined ? '' : ` ${JSON.stringify(x).slice(0, 300)}`}`); if (!c) fails += 1; };
const b = await chromium.launch(), person = async (n, vp) => {
  const ctx = await b.newContext({ viewport: vp, bypassCSP: true }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  if (n) { const r = await ctx.request.post(`${BASE}/api/auth/signup`, { headers: H, data: { name: n, email: `${n.toLowerCase().replace(/ /g, '')}${run}@t.com`, password: pw, confirmPassword: pw } }); if (!r.ok()) throw new Error(await r.text()); await ctx.request.put(`${BASE}/api/profile`, { headers: H, data: { onboardingCompleted: true } }); }
  return { ctx, p, errs };
};
const clean = async (p, name) => {
  await p.evaluate(axe); const r = await p.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
  ok(r.violations.length === 0, `${name}: no accessibility problems`, r.violations.map((v) => [v.id, v.nodes[0].html.slice(0, 120)]));
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name}: fits the width`);
};
const shot = (p, n) => p.screenshot({ path: `/tmp/repwise-ui-admin-${n}.png`, fullPage: true });
const phone = { width: 390, height: 844 }, desktop = { width: 1280, height: 860 };

const visitor = await person(null, phone); await visitor.p.goto(`${BASE}/admin`);
await visitor.p.getByRole('heading', { name: 'Sign in first' }).waitFor(); ok(await visitor.p.locator('input').count() === 0, 'a visitor is not even asked for the passcode'); await clean(visitor.p, 'visitor');

const boss = await person('Boss Lady', phone), { p } = boss; let secret = '';
await p.goto(`${BASE}/admin`);
await p.getByLabel('Admin passcode').fill('wrong-passcode'); await p.getByRole('button', { name: 'Continue' }).click();
await p.getByRole('alert').filter({ hasText: 'passcode is not right' }).waitFor(); ok(true, 'a wrong passcode says so');
await clean(p, 'passcode'); await shot(p, 'passcode');
await p.getByLabel('Admin passcode').fill(PASS); await p.getByRole('button', { name: 'Continue' }).click();
await p.getByRole('heading', { name: 'Set up your second step' }).waitFor(); secret = (await p.getByTestId('setup-key').innerText()).replace(/\s/g, '');
ok(/^[A-Z2-7]{32}$/.test(secret), 'the setup key is shown', secret.length); await clean(p, 'second step'); await shot(p, 'setup');
await p.getByLabel('6-digit code').fill('000000'); await p.getByRole('button', { name: 'Confirm' }).click(); await p.getByRole('alert').filter({ hasText: 'code is not right' }).waitFor();
await p.getByLabel('6-digit code').fill(totp(secret)); await p.getByRole('button', { name: 'Confirm' }).click();
await p.getByRole('heading', { name: 'Keep these codes' }).waitFor(); ok(await p.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem').count() === 8, 'eight recovery codes are shown once');
ok(await p.getByRole('button', { name: 'Open the admin area' }).isDisabled(), 'and have to be confirmed'); await clean(p, 'recovery codes'); await shot(p, 'recovery');
await p.getByRole('checkbox').check(); await p.getByRole('button', { name: 'Open the admin area' }).click();
await p.getByRole('heading', { name: 'Executive Overview' }).waitFor(); ok(true, 'the admin area opens');
await p.reload(); await p.getByRole('heading', { name: 'Executive Overview' }).waitFor(); ok(true, 'and is still open after a reload');

const other = await person('Helper One', desktop);
await p.reload(); await p.getByRole('navigation', { name: 'Admin navigation' }).getByRole('button', { name: 'Users' }).click();
await p.getByLabel('Role of Helper One').selectOption('content_manager'); const sheet = p.getByRole('dialog', { name: 'Change access?' }); await sheet.waitFor(); await p.waitForTimeout(400); await shot(p, 'role');
await sheet.getByRole('button', { name: 'Cancel' }).click(); await sheet.waitFor({ state: 'hidden' }); ok(await p.getByLabel('Role of Helper One').inputValue() === 'consumer', 'cancelling changes nothing');
await p.getByLabel('Role of Helper One').selectOption('content_manager'); await sheet.getByRole('button', { name: 'Change access' }).click(); await p.getByText('Helper One is now a content manager').waitFor(); ok(await p.getByLabel('Role of Helper One').inputValue() === 'content_manager', 'a role can be given');
await p.getByLabel('Role of Boss Lady').selectOption('consumer'); await sheet.getByRole('button', { name: 'Change access' }).click(); await p.getByText('cannot change your own role').waitFor(); ok(true, 'but not taken from yourself');
await p.getByRole('navigation', { name: 'Admin navigation' }).getByRole('button', { name: 'Settings' }).click(); await p.getByRole('heading', { name: 'Security check' }).waitFor(); await p.getByText('This server sees you at').waitFor();
ok(!(await p.content()).includes(PASS), 'the security check names no secret'); await shot(p, 'security');
await p.getByRole('navigation', { name: 'Admin navigation' }).getByRole('button', { name: 'Admin log' }).click(); await p.getByText('Changed an account').first().waitFor();
ok(await p.getByText('Became the first administrator').isVisible() && await p.getByText('By Boss Lady').first().isVisible(), 'the log shows what was done and by whom'); await shot(p, 'log');
await p.getByRole('button', { name: 'Lock admin session' }).click(); await p.getByRole('heading', { name: 'Admin & Content Studio' }).waitFor();
await p.getByLabel('Admin passcode').fill(PASS); await p.getByRole('button', { name: 'Continue' }).click(); await p.getByRole('heading', { name: 'Your second step' }).waitFor(); await clean(p, 'code');
await p.getByLabel('Code', { exact: true }).fill(totp(secret, 1)); await p.getByRole('button', { name: 'Confirm' }).click(); await p.getByRole('heading', { name: 'Executive Overview' }).waitFor(); ok(true, 'locked and opened again with passcode and code');
const me = await (await boss.ctx.request.get(`${BASE}/api/auth/me`, { headers: H })).json(); ok(Boolean(me.user), 'locking did not sign the person out of REPWISE');

await other.p.goto(`${BASE}/admin`); await other.p.getByLabel('Admin passcode').fill(PASS); await other.p.getByRole('button', { name: 'Continue' }).click(); await other.p.getByRole('heading', { name: 'Set up your second step' }).waitFor();
await other.p.getByLabel('6-digit code').fill(totp((await other.p.getByTestId('setup-key').innerText()).replace(/\s/g, ''))); await other.p.getByRole('button', { name: 'Confirm' }).click(); await other.p.getByRole('checkbox').check(); await other.p.getByRole('button', { name: 'Open the admin area' }).click(); await other.p.getByRole('heading', { name: 'Executive Overview' }).waitFor();
ok(!(await other.p.getByRole('button', { name: 'Admin log' }).count()) && !(await other.p.getByRole('button', { name: 'XP ledger' }).count()), 'a content manager does not see the log or the XP ledger');
await other.p.getByRole('navigation', { name: 'Admin navigation' }).getByRole('button', { name: 'Users' }).click(); ok(await other.p.getByText('visible to full administrators only').isVisible(), 'nor any people');
const third = await person('Curious Cat', desktop); await third.p.goto(`${BASE}/admin`); await third.p.getByRole('heading', { name: 'No access' }).waitFor(); ok(await third.p.locator('input').count() === 0, 'an ordinary account is turned away before the passcode');
for (const [n, x] of [['visitor', visitor], ['administrator', boss], ['content manager', other], ['ordinary account', third]]) ok(x.errs.length === 0, `${n}: no console errors`, x.errs);
await b.close(); console.log(fails ? `FAILURES ${fails}` : 'ALL OK'); process.exit(fails ? 1 : 0);

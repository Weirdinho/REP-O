// Browser checks for Phase 5: opening and training without a connection, going back online, sign-out removing the copy on the device, and recovering after a deploy.
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3055', H = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' }, OUT = '/tmp/repwise-ui-p5-';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 400))); if (!c) fails++; };
const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 844 } }), pg = await ctx.newPage(), errs = [];
pg.setDefaultTimeout(12000); pg.on('pageerror', (e) => errs.push(String(e)));
const api = async (m, p, d) => (await ctx.request[m](BASE + '/api' + p, { headers: H, data: d })).json();
const esc = async () => { for (let i = 0; i < 10; i++) { if (!(await pg.getByRole('dialog').first().isVisible().catch(() => false))) break; await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); } };

await api('post', '/auth/signup', { name: 'Ada Obi', email: `p5${Date.now()}@t.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift' });
await api('put', '/profile', { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, onboardingCompleted: true });
const ex = (await api('get', '/exercises')).exercises.find((e) => e.name === 'Barbell Bench Press');
await api('post', '/plans', { title: 'Bench only', split: 'Custom', goal: 'Strength', experience: 'Intermediate', location: 'Gym', durationMin: 30, scheduledDays: [], exercises: [{ exerciseId: ex.id, exerciseName: ex.name, targetMuscles: ['Chest'], sets: 2, reps: '8', restSec: 90 }] });
await pg.goto(BASE + '/app'); await pg.evaluate(() => navigator.serviceWorker.ready); await pg.waitForTimeout(2500); await esc();
// One more visit with the service worker in charge, opening the screens needed later.
const seen = []; await pg.reload(); await pg.waitForTimeout(2000); await esc(); await pg.getByRole('button', { name: /^Workouts/ }).first().click(); await pg.getByText('Bench only').first().waitFor();
await pg.locator('article, li, div').filter({ hasText: 'Bench only' }).filter({ has: pg.getByRole('button', { name: /Start/ }) }).last().getByRole('button', { name: /Start/ }).first().click(); await pg.getByText(/^Weight \(/).first().waitFor(); await pg.waitForTimeout(2500);
await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (/draft/.test(k)) localStorage.removeItem(k); });

// ---------- offline ----------
await ctx.setOffline(true); await pg.goto(BASE + '/app'); await pg.getByText('You are offline', { exact: true }).waitFor(); await pg.waitForTimeout(1500); await esc();
ok(!(await pg.getByRole('button', { name: /already have an account/i }).isVisible().catch(() => false)) && await pg.getByRole('button', { name: /^Workouts/ }).first().isVisible(), 'the app opens signed in without a connection'); await pg.screenshot({ path: `${OUT}offline-home.png` });
await pg.getByRole('button', { name: /^Workouts/ }).first().click(); await pg.getByText('Bench only').first().waitFor(); await pg.waitForTimeout(500); const disc = pg.getByRole('button', { name: /Discard/ }).first(); if (await disc.isVisible().catch(() => false)) await disc.click();
await pg.locator('article, li, div').filter({ hasText: 'Bench only' }).filter({ has: pg.getByRole('button', { name: /Start/ }) }).last().getByRole('button', { name: /Start/ }).first().click(); await pg.getByText(/^Weight \(/).first().waitFor(); ok(true, 'a workout starts offline');
await pg.getByLabel(/^Set 1 weight/).fill('72.5'); await pg.getByRole('button', { name: 'Mark set 1 complete' }).click(); await pg.waitForTimeout(300); await pg.getByRole('button', { name: /^Finish/ }).first().click(); await pg.waitForTimeout(700); const conf = pg.getByRole('dialog').getByRole('button', { name: /Finish|Save/ }).first(); if (await conf.isVisible().catch(() => false)) await conf.click();
await pg.getByText('Total Volume').waitFor(); await pg.screenshot({ path: `${OUT}offline-done.png` }); await ctx.setOffline(false).then(() => ctx.setOffline(true));
ok((await pg.evaluate(() => Object.keys(localStorage).some((k) => k.includes('sync-queue') && localStorage.getItem(k).includes('72.5')))), 'the finished workout waits on this device');
// ---------- back online ----------
await ctx.setOffline(false); await pg.evaluate(() => window.dispatchEvent(new Event('online'))); await pg.getByText(/Back online/).first().waitFor(); let rows = []; for (let i = 0; i < 20; i++) { rows = (await api('get', '/workouts')).sessions; if (rows.length) break; await pg.waitForTimeout(500); }
ok(rows.length === 1 && rows[0].exercises[0].sets[0].weightKg === 72.5, 'it is sent once the connection is back', rows.length);

// ---------- after a deploy ----------
await pg.goto(BASE + '/app'); await pg.waitForTimeout(1500); await esc();
await pg.evaluate(async () => { for (const k of await caches.keys()) if (k.includes('assets')) await caches.delete(k); sessionStorage.removeItem('repwise:reloaded-for-update'); });
let blocked = 0, loads = 0, missing = true; pg.on('load', () => loads++); await ctx.route(/\/assets\/CommunityPage-.*\.js/, (r) => (missing ? (blocked++, r.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' })) : r.continue()));
// The app fetches pages before they are opened. When such a file is missing, nothing happens yet; when the page is opened, the app gets the new version.
await pg.reload(); await pg.waitForTimeout(6000); await esc(); ok(blocked >= 1 && loads === 1, 'a file that is missing while fetching ahead does not reload the page under your hands', { blocked, loads }); blocked = 0; loads = 0; pg.once('load', () => { missing = false; });
const more = pg.getByRole('button', { name: /^More/ }).last(); await more.click(); await pg.waitForTimeout(700); await pg.getByRole('button', { name: /^Community/ }).first().click(); await pg.waitForTimeout(4000);
ok(blocked >= 1 && loads === 1 && !(await pg.getByText('Something went wrong').isVisible().catch(() => false)), 'a page that is gone after a deploy reloads the app once', { blocked, loads });
const gone = await ctx.request.get(BASE + '/assets/old-file.js'), kept = await ctx.request.get(BASE + (await pg.evaluate(() => document.querySelector('script[type=module][src]').getAttribute('src'))));
ok(gone.status() === 404 && /immutable/.test(kept.headers()['cache-control'] ?? ''), 'missing files answer 404 and built files are kept by the browser', [gone.status(), kept.headers()['cache-control']]);

// ---------- sign-out ----------
await pg.waitForTimeout(2000); await esc(); await pg.goto(BASE + '/app'); await pg.waitForTimeout(3500); await esc(); await pg.getByRole('button', { name: /^More/ }).last().click(); await pg.waitForTimeout(300); await pg.getByRole('button', { name: /^Profile/ }).first().click(); await pg.getByRole('button', { name: 'Settings & privacy' }).click(); await pg.getByRole('button', { name: 'Sign Out', exact: true }).click(); await pg.waitForTimeout(2000);
await ctx.setOffline(true); await pg.goto(BASE + '/app'); await pg.waitForTimeout(3000); ok(await pg.getByRole('button', { name: /already have an account/i }).isVisible(), 'after signing out nothing of the account opens offline'); await pg.screenshot({ path: `${OUT}signed-out.png` });
ok(errs.filter((e) => !/Failed to fetch|dynamically imported|Load failed/.test(e)).length === 0, 'no errors', errs);
await b.close(); console.log(fails ? 'FAILURES ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);

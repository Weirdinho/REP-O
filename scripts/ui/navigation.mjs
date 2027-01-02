// Back, forward, addresses, menus and unfinished workouts; the command menu and keyboard shortcuts; movement between pages.
// Chromium with iPhone, Android and desktop profiles, and WebKit (Safari's engine). Neither is a real phone: the edge-swipe itself can only be tried on one.
// NODE_PATH=$(npm root -g) BASE=http://127.0.0.1:3055 node scripts/ui/navigation.mjs   (after `npm run build`)
import { createRequire } from 'node:module';
const { chromium, webkit, devices } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE ?? process.argv[2] ?? 'http://127.0.0.1:3055', H = { 'X-Requested-With': 'REPWISE-App' }, OUT = '/tmp/repwise-ui-navigation-';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 400))); if (!c) fails++; };
const engines = {};
const PROFILES = [
  { name: 'iPhone', device: 'iPhone 15 Pro' }, { name: 'Android', device: 'Pixel 7' }, { name: 'iPhone, less movement', device: 'iPhone 15 Pro', still: true }, { name: 'WebKit iPhone', engine: 'webkit', device: 'iPhone 15 Pro' },
  { name: 'desktop', size: { width: 1366, height: 860 } },
].filter((p) => !process.env.ONLY || p.name.includes(process.env.ONLY));
const PLAN = (title) => ({ title, split: 'Push', scheduledDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], exercises: [{ exerciseId: 'barbell-bench-press', sets: 3, reps: '8', restSec: 90 }, { exerciseId: 'push-up', sets: 3, reps: '12', restSec: 60 }] });

for (const P of PROFILES) {
  const kind = P.engine ?? 'chromium', N = P.name;
  if (!(kind in engines)) engines[kind] = await (kind === 'webkit' ? webkit : chromium).launch().catch((e) => { if (kind === 'chromium' || process.env.REQUIRE_WEBKIT) throw e; return null; });
  if (!engines[kind]) { console.log(`SKIP ${N}: WebKit is not installed here`); continue; }
  const { defaultBrowserType: _d, ...dev } = P.device ? devices[P.device] : {};
  const ctx = await engines[kind].newContext({ ...dev, ...(P.size ? { viewport: P.size } : {}), reducedMotion: P.still ? 'reduce' : 'no-preference', serviceWorkers: 'block' }), pg = await ctx.newPage(), errs = [];
  pg.setDefaultTimeout(12000); pg.on('pageerror', (e) => errs.push(String(e)));
  const api = async (m, p, d) => (await ctx.request[m](BASE + '/api' + p, { headers: H, data: d })).json();
  await api('post', '/auth/signup', { name: 'Ada Obi', email: `nv${Date.now()}${Math.random().toString(36).slice(2, 6)}@t.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift' });
  await api('put', '/profile', { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, targetWeightKg: 84, onboardingCompleted: true });
  const wait = (ms) => pg.waitForTimeout(ms), path = () => new URL(pg.url()).pathname, main = pg.locator('main'), dlg = pg.getByRole('dialog');
  const at = async (p, what) => { await pg.waitForURL((u) => (p instanceof RegExp ? p.test(u.pathname) : u.pathname === p), { timeout: 5000 }).catch(() => {}); await wait(450); ok(p instanceof RegExp ? p.test(path()) : path() === p, `${N}: ${what}`, path()); };
  const settle = async () => { for (let i = 0; i < 6 && await dlg.first().isVisible().catch(() => false); i++) { await pg.keyboard.press('Escape'); await wait(450); } };
  await pg.goto(BASE + '/app'); await main.getByText('Ada Obi').first().waitFor(); await wait(1200); await settle();

  if (!P.size) {
    const tab = (n) => pg.getByLabel('Mobile bottom navigation').getByRole('button', { name: n, exact: true }).click();
    await tab('Workouts'); await main.getByRole('heading', { name: 'Workouts', exact: true }).waitFor(); await at('/app/workouts', 'a page has an address');
    await pg.evaluate(() => scrollTo({ top: 500, behavior: 'instant' })); await tab('Progress'); await at('/app/progress', 'another page'); await main.getByText('Overview').first().waitFor(); await wait(300); ok(await pg.evaluate(() => scrollY) < 5, `${N}: and it starts at the top`, await pg.evaluate(() => [scrollY, document.documentElement.scrollHeight]));
    if (P.still) { await tab('Home'); ok(await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(document.getAnimations().filter((a) => a.effect?.pseudoElement?.includes('view-transition') && Number(a.effect.getTiming().duration) > 20).length))))) === 0, `${N}: pages change without movement`); await pg.goBack(); await wait(400); }
    await pg.goBack(); await at('/app/workouts', 'Back goes to the page before'); await pg.goForward(); await at('/app/progress', 'Forward goes on');
    await pg.getByRole('button', { name: 'Exercises', exact: true }).first().click(); const search = main.getByLabel('Search exercises'); await search.waitFor(); await search.fill('curl'); await wait(300);
    await pg.evaluate(() => scrollTo({ top: 900, behavior: 'instant' })); await wait(250); const y = await pg.evaluate(() => scrollY);
    await main.getByRole('button').filter({ has: pg.getByRole('heading', { name: /Curl/ }) }).nth(3).click(); await main.getByTestId('exercise-figure').first().waitFor(); await at(/^\/app\/exercises\/.+/, 'an exercise has an address'); ok(await pg.evaluate(() => scrollY) < 5, `${N}: an exercise opens at its top`);
    await pg.goBack(); await wait(800); const y2 = await pg.evaluate(() => scrollY); ok(await search.inputValue() === 'curl' && Math.abs(y2 - y) < 60, `${N}: Back to the same search at the same place`, { y, y2 });
    await pg.goForward(); await wait(600); await main.getByRole('button', { name: 'All Exercises' }).click(); await at('/app/exercises', 'the button on the page does the same as Back');
    await tab('More'); await dlg.waitFor(); await wait(500); await pg.goBack(); await wait(600); ok(!(await dlg.isVisible().catch(() => false)) && path() === '/app/exercises', `${N}: Back closes a sheet and stays on the page`, path());
    await tab('More'); await dlg.waitFor(); await wait(500); await dlg.getByRole('button', { name: 'Community' }).click(); await at('/app/community', 'a menu item goes to its page');
    await pg.goBack(); await at('/app/exercises', 'Back skips the menu that was open'); await tab('More'); await dlg.waitFor(); await wait(500); await pg.keyboard.press('Escape'); await wait(600); await pg.goBack(); await at('/app/progress', 'a menu closed by hand leaves no extra step');
    await pg.reload(); await main.getByText('Overview').first().waitFor(); await at('/app/progress', 'reload keeps the page');
    await pg.goto(`${BASE}/app/nutrition`); await main.getByRole('heading', { name: 'Nutrition' }).first().waitFor(); await at('/app/nutrition', 'an address can be opened directly');
    // An unfinished workout is never lost to Back.
    await tab('Workouts'); await wait(500); await pg.goto(`${BASE}/app/exercises`); await search.waitFor(); await settle(); await search.fill('romanian'); await main.getByRole('button', { name: /Romanian Deadlift/ }).first().click(); await main.getByRole('button', { name: 'Train This Exercise' }).click();
    await pg.getByRole('button', { name: 'Mark set 1 complete' }).click(); await wait(600); await pg.goBack(); await wait(800); ok(await pg.getByText('Discard this workout?').isVisible(), `${N}: Back in a workout asks first`);
    await pg.goBack(); await wait(800); ok(!(await pg.getByText('Discard this workout?').isVisible().catch(() => false)) && await pg.getByRole('button', { name: /set 2 complete/ }).isVisible(), `${N}: Back again closes the question; the workout is still there`);
    await pg.reload(); await wait(1500); ok(await pg.getByRole('button', { name: /set 2 complete/ }).isVisible().catch(() => false) || await pg.getByRole('button', { name: /Resume|Continue/ }).first().isVisible().catch(() => false), `${N}: a reload does not lose it either`);
    if (!(await pg.getByRole('button', { name: /set 2 complete/ }).isVisible().catch(() => false))) { await pg.getByRole('button', { name: /Resume|Continue/ }).first().click(); await pg.getByRole('button', { name: /set 2 complete/ }).waitFor(); await wait(500); }
    await pg.goBack(); await wait(800); await pg.getByRole('button', { name: 'Discard workout' }).click(); await wait(900); ok(!(await pg.getByRole('button', { name: /set 2 complete/ }).isVisible().catch(() => false)) && await main.isVisible(), `${N}: discarding leaves it`, path());
  } else {
    await api('post', '/plans', PLAN('Push day')); await pg.reload(); await main.getByText('Ada Obi').first().waitFor(); await wait(1500); await settle();
    await pg.keyboard.press('Control+k'); await dlg.getByRole('combobox').waitFor(); await wait(300); ok(await pg.evaluate(() => document.activeElement?.getAttribute('role')) === 'combobox', `${N}: Ctrl K opens the search menu, ready to type`);
    await pg.screenshot({ path: `${OUT}menu.png` }); ok(await dlg.getByRole('option').count() > 4, `${N}: it starts with useful suggestions`);
    await pg.keyboard.type('bnch pres'); await wait(250); const chosen = dlg.locator('[aria-selected=true]'); ok(/Bench Press/.test(await chosen.innerText()), `${N}: small typing mistakes are forgiven`, await chosen.innerText()); ok(await dlg.getByRole('combobox').getAttribute('aria-activedescendant') === await chosen.getAttribute('id'), `${N}: a screen reader is told which one is chosen`);
    await pg.keyboard.press('Enter'); await at(/^\/app\/exercises\/.+/, 'Enter opens it'); ok(!(await dlg.isVisible().catch(() => false)), `${N}: and the menu is gone`); await pg.goBack(); await at('/app', 'Back returns to where the menu was opened');
    await pg.keyboard.press('Control+k'); await wait(350); await pg.keyboard.type('zzzz qqq'); await wait(250); ok(await dlg.getByRole('option').count() === 1 && /Ask the AI Coach/.test(await dlg.innerText()), `${N}: when nothing matches it offers to ask the coach`); await pg.keyboard.press('Escape'); await wait(500);
    await pg.keyboard.press('g'); await pg.keyboard.press('n'); await at('/app/nutrition', 'G N goes to Nutrition'); await pg.keyboard.press('f'); await wait(700); ok(await dlg.isVisible(), `${N}: F opens the food sheet`); await pg.keyboard.press('g'); await pg.keyboard.press('h'); await wait(500); ok(path() === '/app/nutrition', `${N}: shortcuts rest while a sheet is open`); await pg.keyboard.press('Escape'); await wait(600);
    await pg.keyboard.press('g'); await pg.keyboard.press('e'); await at('/app/exercises', 'G E goes to Exercises'); await pg.keyboard.press('/'); await wait(150); await pg.keyboard.type('gh'); await wait(300); ok(path() === '/app/exercises' && await main.getByLabel('Search exercises').inputValue() === 'gh', `${N}: / goes to the search field, and there letters are letters`); await pg.evaluate(() => document.activeElement.blur());
    await pg.keyboard.press('?'); await dlg.getByText('Keyboard shortcuts').waitFor(); await pg.screenshot({ path: `${OUT}shortcuts.png` }); await dlg.getByRole('checkbox').uncheck(); await pg.keyboard.press('Escape'); await wait(600); await pg.keyboard.press('g'); await pg.keyboard.press('h'); await wait(600); ok(path() === '/app/exercises', `${N}: single-key shortcuts can be turned off`, path());
    await pg.keyboard.press('Control+k'); await wait(350); await pg.keyboard.type('keyboard'); await wait(200); await pg.keyboard.press('Enter'); await dlg.getByRole('checkbox').check(); await pg.keyboard.press('Escape'); await wait(600);
    await pg.keyboard.press('g'); await pg.keyboard.press('w'); await at('/app/workouts', 'and on again'); const del = main.getByRole('button', { name: 'Delete Push day' }); await del.click(); await wait(300); ok(await del.count() === 0 && await pg.getByRole('button', { name: 'Undo' }).isVisible(), `${N}: a deleted plan goes at once, with Undo`); await pg.keyboard.press('Control+z'); await wait(400); ok(await del.count() === 1 && (await api('get', '/plans')).plans.some((p) => p.title === 'Push day'), `${N}: Ctrl Z brings it back`);
  }
  ok(errs.length === 0, `${N}: no errors`, errs); await ctx.close();
}
for (const e of Object.values(engines)) await e?.close();
console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);

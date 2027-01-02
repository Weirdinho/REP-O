// How REPWISE starts: splash -> sign-in or Today in the mobile app, never a landing page; the website keeps its landing page.
// Every painted frame of each launch is recorded, so a screen that only flashes by is caught as well.
// Usage: BASE=http://127.0.0.1:3055 node scripts/ui/launch.mjs   (throwaway server only)
import { createHmac } from 'crypto'; import { createRequire } from 'module'; const { chromium, webkit, devices } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3055', H = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' }, pw = 'Kestrel7Lift';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 500))); if (!c) fails++; };
const PROFILES = [
  { name: 'iPhone installed', device: 'iPhone 15 Pro', installed: true }, { name: 'Android installed', device: 'Pixel 7', installed: true },
  { name: 'WebKit iPhone installed', engine: 'webkit', device: 'iPhone 15 Pro', installed: true }, { name: 'Android browser at /app', device: 'Pixel 7' },
];
/** Names what is on screen in each frame. */
const recorder = () => {
  window.__frames = []; const see = (s) => { if (window.__frames.at(-1) !== s) window.__frames.push(s); };
  // Until the style sheets in the head have arrived nothing is painted, but WebKit already runs this and then reports styles that nobody sees.
  const painted = () => [...document.querySelectorAll('link[rel=stylesheet]')].every((l) => l.sheet);
  const tick = () => {
    if (!painted()) { requestAnimationFrame(tick); return; }
    const sp = document.getElementById('app-splash'), cs = sp && getComputedStyle(sp), t = document.body?.innerText ?? '';
    if (sp && cs.display !== 'none' && !sp.classList.contains('done')) see('splash');
    else if (/Train with intent\./.test(t)) see('INDEX'); else if (document.querySelector('footer') && /See every rep/i.test(t)) see('WEBSITE');
    else if (/Welcome back\./.test(t) && document.getElementById('auth-email')) see('sign-in'); else if (/Athlete Basics/.test(t)) see('onboarding');
    else if (document.querySelector('[data-testid=floating-coach]')) see('today'); else if (/Can.t reach REPWISE/.test(t)) see('offline');
    else if (/^\s*Loading/.test(t)) see('LOADING TEXT'); else if (document.getElementById('root')?.childElementCount) see('other');
    requestAnimationFrame(tick);
  }; requestAnimationFrame(tick);
};
const expired = (token) => {
  const [head, body] = token.split('.'), past = { ...JSON.parse(Buffer.from(body, 'base64url')), iat: 1_700_000_000, exp: 1_700_000_100 }, data = `${head}.${Buffer.from(JSON.stringify(past)).toString('base64url')}`;
  return `${data}.${createHmac('sha256', process.env.JWT_SECRET).update(data).digest('base64url')}`;
};
const engines = {};
const open = async (P, opts = {}) => {
  const kind = P.engine ?? 'chromium';
  if (engines[kind] === undefined) engines[kind] = await (kind === 'webkit' ? webkit : chromium).launch().catch((e) => { if (process.env.REQUIRE_WEBKIT || kind === 'chromium') throw e; return null; });
  if (!engines[kind]) return null;
  const { defaultBrowserType: _d, ...dev } = P.device ? devices[P.device] : { viewport: { width: 1280, height: 860 } };
  const ctx = await engines[kind].newContext({ ...dev, serviceWorkers: opts.sw ? 'allow' : 'block' }), pg = await ctx.newPage(), errs = [];
  pg.setDefaultTimeout(15000); pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  if (P.installed) await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  // WebKit cannot pretend to be installed for the styles: the rule for installed apps is switched on in the page itself.
  if (P.installed && kind === 'webkit') await ctx.route((u) => ['/', '/app'].includes(u.pathname), async (r) => { try { const response = await r.fetch(); await r.fulfill({ response, body: (await response.text()).replaceAll('@media (display-mode: standalone)', '@media all') }); } catch { await r.abort().catch(() => {}); } });
  if (P.installed && kind === 'chromium') await (await ctx.newCDPSession(pg)).send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] });
  await ctx.addInitScript(recorder);
  return { ctx, pg, errs };
};
const signIn = async (pg, email) => { await pg.getByLabel('Email').fill(email); await pg.getByLabel('Password', { exact: true }).fill(pw); await pg.getByRole('button', { name: 'Sign in', exact: true }).click(); };
const account = async (ctx, tag, done = true) => {
  const email = `launch${tag}${Date.now()}@t.com`; await ctx.request.post(BASE + '/api/auth/signup', { headers: H, data: { name: 'Ada Obi', email, password: pw, confirmPassword: pw } });
  if (done) await ctx.request.put(BASE + '/api/profile', { headers: H, data: { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, onboardingCompleted: true } });
  return email;
};
const esc = async (pg) => { for (let i = 0; i < 10 && await pg.getByRole('dialog').first().isVisible().catch(() => false); i++) { await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); } };
const frames = async (pg, last) => { await pg.waitForFunction((l) => window.__frames?.at(-1) === l, last).catch(() => {}); await pg.waitForTimeout(500); return pg.evaluate(() => window.__frames); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let n = 0;
for (const P of PROFILES) {
  const s = await open(P); if (!s) { console.log(`SKIP ${P.name}: WebKit is not installed here`); continue; }
  const { ctx, pg, errs } = s, N = P.name, urls = P.installed ? ['/app', '/'] : ['/app'];
  const launch = async (what, want, url = '/app') => { await pg.goto(BASE + url); const f = await frames(pg, want.at(-1)); /* WebKit can finish a fast launch before the first recorded frame; that the splash is really shown is checked below with a slow server. */ ok(same(f, want) || (P.engine === 'webkit' && same(f, want.slice(1))), `${N}: ${what} -> ${want.join(' -> ')}`, f); };

  for (const u of urls) await launch(`fresh install, opened at ${u}`, ['splash', 'sign-in'], u);
  ok(await pg.locator('#app-splash').count() === 0, `${N}: the splash is gone from the page afterwards`);
  ok(!(await pg.getByText('Your session has ended').isVisible()), `${N}: a new person is not told a session ended`);
  ok(await pg.getByRole('button', { name: 'Back', exact: true }).count() === 0, `${N}: sign-in is the first screen, so it has no Back button`);
  await pg.screenshot({ path: `/tmp/repwise-ui-launch-${N.replace(/\W+/g, '-')}-signin.png` });
  await pg.getByRole('button', { name: 'Create an account' }).click(); await pg.getByRole('heading', { name: 'Start your log.' }).waitFor();
  await pg.getByRole('button', { name: 'Back', exact: true }).click(); await pg.getByRole('heading', { name: 'Welcome back.' }).waitFor();
  await pg.getByRole('button', { name: 'Forgot password?' }).click(); await pg.getByRole('button', { name: 'Back', exact: true }).click(); await pg.getByRole('heading', { name: 'Welcome back.' }).waitFor();
  ok(!(await pg.evaluate(() => window.__frames)).includes('INDEX'), `${N}: Back from Create account and Reset password leads to sign-in`);

  await account(ctx, `n${n}`, false); await launch('account without onboarding', ['splash', 'onboarding']);
  await ctx.clearCookies(); await pg.evaluate(() => localStorage.clear()); const email = await account(ctx, n++);
  for (const u of urls) await launch(`signed in, opened at ${u}`, ['splash', 'today'], u);

  // Sign-out ends on sign-in, and so does the next launch.
  await esc(pg); await pg.getByRole('button', { name: /^More|^Profile/ }).first().click(); const row = pg.getByRole('button', { name: /Profile & settings/ }).first(); if (await row.isVisible().catch(() => false) || P.device !== 'iPad') await row.click().catch(() => {});
  await pg.getByRole('button', { name: 'Settings & privacy' }).first().click(); await pg.evaluate(() => { window.__frames.length = 0; });
  await pg.getByRole('button', { name: 'Sign Out', exact: true }).click(); let f = await frames(pg, 'sign-in'); ok(f.at(-1) === 'sign-in' && !f.includes('INDEX') && !f.includes('WEBSITE'), `${N}: signing out goes straight to sign-in`, f);
  await launch('signed out, opened again', ['splash', 'sign-in']); ok(!(await pg.getByText('Your session has ended').isVisible()), `${N}: someone who signed out is not told the session ended`);

  // A session ended from another device, one past its expiry date (needs the server's test JWT_SECRET), and a damaged one.
  await signIn(pg, email); await frames(pg, 'today'); const jar = await ctx.cookies();
  await ctx.request.post(BASE + '/api/account/sign-out-others', { headers: H }); await ctx.addCookies(jar);
  await launch('session ended from another device', ['splash', 'sign-in']); ok(await pg.getByText('Your session has ended. Please sign in again.').isVisible(), `${N}: an ended session is explained`);
  await signIn(pg, email); f = await frames(pg, 'today'); ok(f.at(-1) === 'today', `${N}: signing in again works`, f);
  if (process.env.JWT_SECRET) {
    await ctx.addCookies((await ctx.cookies()).map((c) => ({ ...c, value: expired(c.value) }))); await launch('session past its expiry date', ['splash', 'sign-in']);
    ok(await pg.getByText('Your session has ended. Please sign in again.').isVisible(), `${N}: an expired session is explained`); await signIn(pg, email); await frames(pg, 'today');
  }
  await ctx.addCookies((await ctx.cookies()).map((c) => ({ ...c, value: c.value.slice(0, -6) + 'AAAAAA' }))); await launch('damaged session', ['splash', 'sign-in']);

  // Slow server: somebody who was here before sees the last visit at once; without a saved copy the splash holds and nothing else shows. Dead server: a signed-in person is not shown the sign-in form.
  const forget = async () => { await pg.goto(BASE + '/robots.txt'); await pg.evaluate(() => new Promise((r) => { const q = indexedDB.databases ? indexedDB.databases() : Promise.resolve([{ name: 'repwise' }]); q.then((l) => Promise.all(l.map((d) => new Promise((x) => { const k = indexedDB.deleteDatabase(d.name); k.onsuccess = k.onerror = k.onblocked = x; })))).then(r); })); };
  const slow = () => pg.route('**/api/auth/me', async (r) => { await new Promise((x) => setTimeout(x, 2500)); await r.continue().catch(() => {}); });
  await signIn(pg, email); await frames(pg, 'today'); await pg.waitForTimeout(1500); await slow();
  await pg.goto(BASE + '/app'); await pg.waitForTimeout(1900); f = await pg.evaluate(() => window.__frames); ok(f.at(-1) === 'today' && !f.includes('sign-in'), `${N}: slow check, seen before: the last visit is there before the server answers`, f); await pg.waitForTimeout(1500); f = await pg.evaluate(() => window.__frames); ok(f.at(-1) === 'today' && !f.includes('sign-in'), `${N}: and it stays when the answer comes`, f);
  await forget(); await pg.goto(BASE + '/app'); await pg.waitForTimeout(1500); ok(same(await pg.evaluate(() => window.__frames), ['splash']), `${N}: no saved copy: the splash holds while the session is being checked`, await pg.evaluate(() => window.__frames));
  await pg.screenshot({ path: `/tmp/repwise-ui-launch-${N.replace(/\W+/g, '-')}-splash.png` }); f = await frames(pg, 'today'); ok(same(f, ['splash', 'today']), `${N}: slow check -> splash -> today`, f); await pg.unroute('**/api/auth/me');
  await forget();
  await pg.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"down"}' })); await pg.goto(BASE + '/app'); f = await frames(pg, 'offline'); ok(!f.includes('sign-in') && ['offline', 'today'].includes(f.at(-1)), `${N}: server down keeps a signed-in person out of the sign-in form`, f); await pg.unroute('**/api/**');
  ok(errs.length === 0, `${N}: no page errors`, errs); await ctx.close();
}

{ // The service worker opens the app on its splash when the server is asleep.
  const { ctx, pg } = await open(PROFILES[1], { sw: true }); await pg.goto(BASE + '/app'); await pg.evaluate(() => navigator.serviceWorker.ready); await pg.waitForTimeout(800); await pg.reload(); await frames(pg, 'sign-in'); await pg.reload(); await frames(pg, 'sign-in');
  await ctx.route((u) => u.pathname === '/app', async (r) => { await new Promise((x) => setTimeout(x, 9000)); await r.continue().catch(() => {}); });
  const t = Date.now(); await pg.goto(BASE + '/app', { waitUntil: 'commit' }); await pg.waitForFunction(() => window.__frames?.length); const ms = Date.now() - t; ok(ms < 5000, `sleeping server: the splash is up after ${ms} ms instead of 9000`); await ctx.unrouteAll({ behavior: 'ignoreErrors' }); await ctx.close();
}
{ // The website is untouched, on a computer and in a phone browser.
  for (const [N, P] of [['desktop website', {}], ['phone browser website', { device: 'Pixel 7' }]]) {
    const { ctx, pg } = await open(P); await pg.goto(BASE + '/'); let f = await frames(pg, 'WEBSITE'); ok(f.at(-1) === 'WEBSITE' && !f.includes('splash'), `${N}: / is still the landing page, without a splash`, f);
    await pg.getByRole('button', { name: /^(Sign in|Log in)/i }).first().click().catch(() => {}); if (!(await pg.getByLabel('Email').isVisible().catch(() => false))) await pg.getByRole('button', { name: /start|create|free/i }).first().click();
    await pg.getByRole('button', { name: 'Back', exact: true }).click(); f = await frames(pg, 'WEBSITE'); ok(f.at(-1) === 'WEBSITE', `${N}: Back from sign-in returns to the website`, f);
    if (!P.device) { await pg.goto(BASE + '/app'); f = await frames(pg, 'INDEX'); ok(f.at(-1) === 'INDEX' && !f.includes('splash'), `${N}: /app in a desktop browser is unchanged`, f); }
    await ctx.close();
  }
}
for (const b of Object.values(engines)) await b?.close(); console.log(fails ? 'FAILURES ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);

// Checks for the installed web app (iPhone safe areas, status bar) and for touching the floating AI Coach button.
//  - Chromium with an iPhone or Android profile, real touch input and simulated safe areas (Emulation.setSafeAreaInsetsOverride)
//  - WebKit, Safari's engine, with the safe-area variables set by hand. This is WebKit on Linux, not iOS: the iPhone status bar itself is not drawn.
// Usage: BASE=http://127.0.0.1:3055 node scripts/ui/installed-app.mjs   (throwaway server only)
import { createRequire } from 'module'; const { chromium, webkit, devices } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3055', H = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' }, OUT = '/tmp/repwise-ui-ios-';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 400))); if (!c) fails++; };
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

const PROFILES = [
  { name: 'iPhone installed (Dynamic Island)', engine: 'chromium', device: 'iPhone 15 Pro', size: { width: 393, height: 852 }, inset: { top: 59, bottom: 34, left: 0, right: 0 }, standalone: true, touch: true, theme: 'dark' },
  { name: 'iPhone installed, light theme', engine: 'chromium', device: 'iPhone 15 Pro', size: { width: 393, height: 852 }, inset: { top: 59, bottom: 34, left: 0, right: 0 }, standalone: true, touch: true, theme: 'light' },
  { name: 'iPhone installed, landscape', engine: 'chromium', device: 'iPhone 15 Pro', size: { width: 852, height: 393 }, inset: { top: 0, bottom: 21, left: 59, right: 59 }, standalone: true, touch: true, theme: 'dark' },
  { name: 'iPad installed, landscape', engine: 'chromium', device: 'iPad Pro 11', size: { width: 1194, height: 834 }, inset: { top: 24, bottom: 20, left: 0, right: 0 }, standalone: true, touch: true, theme: 'dark' },
  { name: 'Android browser', engine: 'chromium', device: 'Pixel 7', inset: { top: 0, bottom: 0, left: 0, right: 0 }, touch: true, theme: 'dark' },
  { name: 'Android installed', engine: 'chromium', device: 'Pixel 7', inset: { top: 0, bottom: 24, left: 0, right: 0 }, standalone: true, touch: true, theme: 'light' },
  { name: 'desktop Chrome', engine: 'chromium', size: { width: 1280, height: 860 }, inset: null, theme: 'light' },
  { name: 'WebKit iPhone tab', engine: 'webkit', device: 'iPhone 15 Pro', inset: null, touch: true, theme: 'dark' },
  { name: 'WebKit iPhone installed', engine: 'webkit', device: 'iPhone 15 Pro', size: { width: 393, height: 852 }, inset: { top: 59, bottom: 34, left: 0, right: 0 }, standalone: true, touch: true, theme: 'dark' },
  { name: 'WebKit desktop (Safari)', engine: 'webkit', size: { width: 1280, height: 860 }, inset: null, theme: 'light' },
].filter((p) => !process.env.ONLY || p.name.includes(process.env.ONLY));
const launched = {};
for (const P of PROFILES) {
  if (P.engine === 'webkit' && launched.webkit === undefined) launched.webkit = await webkit.launch().catch((e) => { if (process.env.REQUIRE_WEBKIT) throw e; return null; });
  if (P.engine === 'webkit' && !launched.webkit) { console.log(`SKIP ${P.name}: WebKit is not installed here`); continue; }
  const b = (launched[P.engine] ??= await chromium.launch());
  const { defaultBrowserType: _d, ...dev } = P.device ? devices[P.device] : {};
  const ctx = await b.newContext({ ...dev, ...(P.size ? { viewport: P.size } : {}), bypassCSP: true, serviceWorkers: 'block' }), pg = await ctx.newPage(), errs = [];
  pg.setDefaultTimeout(12000); pg.on('pageerror', (e) => errs.push(String(e)));
  await ctx.addInitScript(([theme, standalone]) => {
    localStorage.setItem('repwise_theme', theme);
    if (standalone) { Object.defineProperty(navigator, 'standalone', { get: () => true }); const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode:\s*standalone/.test(q) ? { ...{ media: q, addEventListener() {}, removeEventListener() {} }, matches: true } : mm(q)); }
  }, [P.theme, !!P.standalone]);
  const I = P.inset ?? { top: 0, bottom: 0, left: 0, right: 0 }, cdp = P.engine === 'chromium' ? await ctx.newCDPSession(pg) : null;
  if (cdp && P.inset) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: I.top, topMax: I.top, bottom: I.bottom, bottomMax: I.bottom, left: I.left, leftMax: I.left, right: I.right, rightMax: I.right } });
  if (!cdp && P.inset) await ctx.addInitScript((i) => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = `:root{--sat:${i.top}px!important;--sab:${i.bottom}px!important;--sal:${i.left}px!important;--sar:${i.right}px!important}`; document.head.append(s); }); }, I);
  const api = async (m, p, d) => (await ctx.request[m](BASE + '/api' + p, { headers: H, data: d })).json();
  const esc = async () => { for (let i = 0; i < 10; i++) { if (!(await pg.getByRole('dialog').first().isVisible().catch(() => false))) break; await pg.keyboard.press('Escape'); await pg.waitForTimeout(250); } };

  // Signed-out screens: every control below the status bar.
  const underBar = () => pg.evaluate((i) => [...document.querySelectorAll('button,a[href],input,h1,h2')].filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && !e.closest('.sr-only') && r.bottom > 0 && r.top < innerHeight && (r.top < i.top - 0.5 || r.left < i.left - 0.5 || r.right > innerWidth - i.right + 0.5) && [0.5, 0.1, 0.9].some((k) => { const x = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width * k)), Math.max(1, Math.min(r.top + r.height / 2, i.top || innerHeight) - 1)); return x && (e === x || e.contains(x)); }); }).map((e) => `${e.tagName} ${(e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 40)} ${Math.round(e.getBoundingClientRect().top)}`).slice(0, 6), I);
  const clear = async (screen) => { const bad = await underBar(); ok(bad.length === 0, `${P.name}: ${screen} keeps clear of the status bar`, bad); };
  if (P.standalone) { await pg.goto(BASE + '/'); await pg.waitForTimeout(1200); await clear('sign in'); await pg.getByRole('button', { name: 'Create an account' }).click(); await pg.waitForTimeout(700); await clear('create account'); await pg.goto(BASE + '/privacy'); await pg.waitForTimeout(500); await clear('privacy policy'); }

  await api('post', '/auth/signup', { name: 'Ada Obi', email: `ios${Date.now()}${Math.random().toString(36).slice(2, 6)}@t.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift' });
  if (P.standalone) { await pg.goto(BASE + '/app'); await pg.getByRole('heading', { name: 'Athlete Basics' }).waitFor(); await clear('onboarding'); }
  await api('put', '/profile', { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, onboardingCompleted: true });
  await pg.goto(BASE + '/app'); await pg.getByTestId('floating-coach').waitFor(); await pg.waitForTimeout(1800); await esc(); await pg.waitForTimeout(300);
  await pg.screenshot({ path: `${OUT}${P.name.replace(/\W+/g, '-')}-home.png` });

  // ---------- 1. top and bottom of the app ----------
  const top = async (y) => { await pg.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y); await pg.waitForTimeout(200); return pg.evaluate((i) => {
    const phone = innerWidth < 1024, h = document.querySelector(phone ? 'header' : 'aside'), r = h.getBoundingClientRect(), s = getComputedStyle(h), alpha = /rgba\([^)]*,\s*([\d.]+)\)|\/\s*([\d.]+)\)/.exec(s.backgroundColor);
    const atBar = i.top ? document.elementFromPoint(phone ? innerWidth / 2 : 40, i.top / 2) : null, nav = document.querySelector('nav[aria-label="Mobile bottom navigation"]')?.getBoundingClientRect(), shown = nav?.height > 0;
    const items = [...h.querySelectorAll('button')].map((x) => x.getBoundingClientRect()).filter((x) => x.width);
    return { top: r.top, height: r.height, opaque: !alpha || Number(alpha[1] ?? alpha[2]) === 1, blur: s.backdropFilter ?? s.webkitBackdropFilter ?? 'none', barCovered: i.top ? h.contains(atBar) || atBar?.classList.contains('status-strip') : true, firstControl: Math.min(...items.map((x) => x.top)), navBottom: shown ? innerHeight - nav.bottom : 0, navControls: shown ? innerHeight - Math.max(...[...document.querySelectorAll('nav[aria-label="Mobile bottom navigation"] button')].map((x) => x.getBoundingClientRect().bottom)) : 99, wide: document.documentElement.scrollWidth <= innerWidth };
  }, I); };
  for (const y of [0, 500]) { const t = await top(y); ok(near(t.top, 0) && t.opaque && t.blur === 'none' && t.barCovered && t.firstControl >= I.top && near(t.navBottom, 0) && t.navControls >= I.bottom && t.wide, `${P.name}: header ${y ? 'after scrolling' : 'at rest'} is sharp, solid and below the status bar`, t); }
  if (I.top > 0) await clear('home, scrolled'); /* without a status bar, content simply scrolls off the top */ await pg.screenshot({ path: `${OUT}${P.name.replace(/\W+/g, '-')}-scrolled.png` });
  const phone = (await pg.evaluate(() => innerWidth)) < 1024;
  if (phone) ok(near(await pg.evaluate(() => document.querySelector('header').getBoundingClientRect().height), 52 + I.top), `${P.name}: the header grows by the status bar only`);
  await pg.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })); await pg.waitForTimeout(250);
  ok(await pg.evaluate(() => { const n = document.querySelector('nav[aria-label="Mobile bottom navigation"]'), c = document.querySelector('#content > div').lastElementChild.getBoundingClientRect(); return !n || !n.getBoundingClientRect().height || c.bottom <= n.getBoundingClientRect().top + 1; }), `${P.name}: the end of the page is not hidden behind the navigation`);
  const bars = await pg.evaluate(() => ({ meta: document.querySelector('meta[name="theme-color"]').content, html: getComputedStyle(document.documentElement).backgroundColor })); ok(P.theme === 'dark' ? /0B0D0C/i.test(bars.meta) && /11, 13, 12/.test(bars.html) : /F6F7F4/i.test(bars.meta) && /246, 247, 244/.test(bars.html), `${P.name}: system bars use the colour of the theme`, bars);

  // ---------- 2. the AI Coach button ----------
  await pg.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await pg.waitForTimeout(250);
  const fab = pg.getByTestId('floating-coach'), box = async () => { const r = await fab.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height }; };
  // Real touches in Chromium; in WebKit the same events are dispatched on the element.
  const T = cdp && P.touch ? {
    down: (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }), move: (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }), up: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
  } : P.touch ? (() => { let at = { x: 0, y: 0 }; const fire = (type, touch) => fab.evaluate((el, [t, k, x, y]) => { el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: t === 'pointermove' ? -1 : 0, buttons: t === 'pointerup' ? 0 : 1 })); if (el.isConnected) { const e = new Event(k, { bubbles: true, cancelable: true }); el.dispatchEvent(e); if (k === 'touchend' && !e.defaultPrevented && el.isConnected) el.click(); } }, [type, touch, at.x, at.y]); return { down: (x, y) => { at = { x, y }; return fire('pointerdown', 'touchstart'); }, move: (x, y) => { at = { x, y }; return fire('pointermove', 'touchmove'); }, up: () => fire('pointerup', 'touchend') }; })()
    : { down: async (x, y) => { await pg.mouse.move(x, y); await pg.mouse.down(); }, move: (x, y) => pg.mouse.move(x, y), up: () => pg.mouse.up() };
  const inCoach = () => pg.getByTestId('floating-coach').count().then((n) => n === 0), back = async () => { await pg.getByRole('button', { name: 'REPWISE Home' }).locator('visible=true').first().click(); await fab.waitFor(); await pg.waitForTimeout(700); await esc(); await pg.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await pg.waitForTimeout(150); };
  const start = await box(), W = await pg.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  // tap that wobbles the way a thumb does
  const wobble = P.touch ? 7 : 2; await T.down(start.x, start.y); await pg.waitForTimeout(30); await T.move(start.x + wobble / 2, start.y - wobble / 2); await T.move(start.x + wobble / 1.5, start.y - wobble / 1.5); await pg.waitForTimeout(40);
  const during = await box(); await T.up(); await pg.waitForTimeout(600); ok(near(during.x, start.x) && near(during.y, start.y) && await inCoach(), `${P.name}: a slightly shaky tap opens the coach and does not move the button`, { start, during }); await back();
  const again = await box(); ok(near(again.x, start.x) && near(again.y, start.y), `${P.name}: back from the coach, the button is where it was`, { start, again });
  if (P.touch) { // slow tap
    await T.down(start.x, start.y); await pg.waitForTimeout(420); await T.move(start.x + 4, start.y + 5); await T.up(); await pg.waitForTimeout(600); ok(await inCoach(), `${P.name}: a slow tap also opens the coach`); await back();
  }
  if (P.touch && cdp) { // a swipe that begins on the button scrolls the page
    const p = await box(); await T.down(p.x, p.y); for (let i = 1; i <= 12; i++) { await T.move(p.x + 1, p.y - i * 16); await pg.waitForTimeout(8); } await T.up(); await pg.waitForTimeout(700);
    const q = await box(), sy = await pg.evaluate(() => scrollY); ok(near(q.x, p.x) && near(q.y, p.y) && sy > 60 && !(await inCoach()), `${P.name}: a swipe over the button scrolls the page, not the button`, { p, q, sy });
    await pg.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await pg.waitForTimeout(200); const o = { x: W.w / 2, y: W.h * 0.6 }; await T.down(o.x, o.y); for (let i = 1; i <= 12; i++) { await T.move(o.x, o.y - i * 14); await pg.waitForTimeout(8); } await T.up(); await pg.waitForTimeout(600); const z = await box(); ok(near(z.x, p.x) && near(z.y, p.y), `${P.name}: scrolling the page leaves it alone`, { p, z }); await pg.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await pg.waitForTimeout(200);
  }
  // deliberate drag: hold, then follow the finger
  const s = await box(), sy0 = await pg.evaluate(() => scrollY), goal = { x: s.x - W.w * 0.55, y: s.y - W.h * 0.3 }; await T.down(s.x, s.y); await pg.waitForTimeout(P.touch ? 260 : 20); const off = []; let maxJump = 0, last = await box();
  for (let i = 1; i <= 20; i++) { const x = s.x + ((goal.x - s.x) * i) / 20, y = s.y + ((goal.y - s.y) * i) / 20; await T.move(x, y); await pg.waitForTimeout(12); const now = await box(); if (i > 3) off.push([now.x - x, now.y - y]); maxJump = Math.max(maxJump, Math.hypot(now.x - last.x, now.y - last.y)); last = now; }
  const drift = Math.max(...off.map(([x, y]) => Math.hypot(x - off[0][0], y - off[0][1]))), stepLen = Math.hypot(goal.x - s.x, goal.y - s.y) / 20; ok(drift < 2.5 && maxJump < stepLen * 1.6 + 2, `${P.name}: the button follows the finger without a jump`, { drift, maxJump, stepLen });
  await T.up(); await pg.waitForTimeout(500); const e = await box(); ok(!(await inCoach()) && e.x < W.w / 2 + 120 && Math.abs(e.y - goal.y) < 16 && await pg.evaluate((v) => scrollY === v, sy0), `${P.name}: letting go keeps it there, at the nearer side, without opening the coach or scrolling`, { e, goal });
  await pg.reload(); await fab.waitFor(); await pg.waitForTimeout(1500); await esc(); const kept = await box(); ok(near(kept.x, e.x, 3) && near(kept.y, e.y, 3), `${P.name}: it is still there after a restart`, { e, kept });
  if (phone) { await pg.getByRole('button', { name: /^Workouts/ }).last().click(); await pg.waitForTimeout(900); await esc(); const other = await box(); ok(near(other.x, kept.x) && near(other.y, kept.y), `${P.name}: and on another screen`, { kept, other }); await back(); }
  { // straight up along the edge, drifting outwards: it must not disappear into the edge
    await pg.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); const f = await box(), out = f.x < W.w / 2 ? -1 : 1; await T.down(f.x, f.y); await pg.waitForTimeout(P.touch ? 260 : 20); for (let i = 1; i <= 12; i++) { await T.move(f.x + out * i * 2.2, f.y + (f.y > W.h / 2 ? -i : i) * 8); await pg.waitForTimeout(10); } await T.up(); await pg.waitForTimeout(400); ok(await fab.count() === 1, `${P.name}: moving it along the edge does not tuck it away`);
  }
  // corners: never outside, never on the bars
  for (const [n, x, y] of [['top', s.x, 2], ['bottom', s.x, W.h - 2]]) { const f = await box(); await T.down(f.x, f.y); await pg.waitForTimeout(P.touch ? 260 : 20); for (let i = 1; i <= 10; i++) { await T.move(f.x + ((x - f.x) * i) / 10, f.y + ((y - f.y) * i) / 10); await pg.waitForTimeout(10); } await T.up(); await pg.waitForTimeout(500);
    const g = await box(), lim = await pg.evaluate((i) => { const h = innerWidth < 1024 ? document.querySelector('header').getBoundingClientRect().bottom : i.top, v = document.querySelector('nav[aria-label="Mobile bottom navigation"]')?.getBoundingClientRect(); return { t: h, b: v?.height ? v.top : innerHeight - i.bottom, l: i.left, r: innerWidth - i.right }; }, I); ok(g.t >= lim.t && g.b <= lim.b && g.l >= lim.l && g.r <= lim.r, `${P.name}: dragged to the ${n} it stops before the bars`, { g, lim }); }
  if (phone && P.size === undefined || P.name.includes('tab')) { // Safari and Chrome show and hide their toolbar while scrolling
    const v = pg.viewportSize(), f = await box(), gap = v.height - f.b; await pg.setViewportSize({ width: v.width, height: v.height - 84 }); await pg.waitForTimeout(300); const g = await box(); ok(near(v.height - 84 - g.b, gap), `${P.name}: near the bottom it stays with the navigation when the toolbar appears`, { gap, now: v.height - 84 - g.b }); await pg.setViewportSize(v); await pg.waitForTimeout(300); const k = await box(); ok(near(k.y, f.y), `${P.name}: and returns exactly`, { f, k });
  }
  if (phone) { // important controls
    await pg.getByRole('button', { name: /^More/ }).last().click(); await pg.waitForTimeout(300); await pg.getByRole('button', { name: /^Profile/ }).first().click(); await pg.getByRole('button', { name: 'Edit profile' }).click(); await pg.waitForTimeout(600); const save = await pg.getByRole('button', { name: /Save changes/ }).boundingBox(), f = await box(); ok(f.b <= save.y || f.t >= save.y + save.height, `${P.name}: it moves out of the way of the Save bar`, { save, f }); await clear('profile'); await pg.getByRole('button', { name: /^Cancel/ }).first().click(); await pg.waitForTimeout(400);
  }
  ok(errs.length === 0, `${P.name}: no errors`, errs); await ctx.close();
}
for (const b of Object.values(launched)) if (b) await b.close();
console.log(fails ? `FAILURES ${fails}` : 'ALL OK'); process.exit(fails ? 1 : 0);

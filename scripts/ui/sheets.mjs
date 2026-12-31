// Popups: pull down to close, springing back, scrolling inside, no strip at the bottom, safe areas, page lock, Esc and outside taps.
//  - Chromium with iPhone and Android profiles: real touch input, simulated safe areas and installed mode.
//  - WebKit, Safari's engine: the same steps with dispatched touch events. Neither is a real phone.
// NODE_PATH=$(npm root -g) BASE=http://127.0.0.1:3055 node scripts/ui/sheets.mjs
import { createRequire } from 'node:module';
const { chromium, webkit, devices } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE ?? process.argv[2] ?? 'http://127.0.0.1:3055', H = { 'X-Requested-With': 'REPWISE-App' }, OUT = '/tmp/repwise-ui-sheets-';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x).slice(0, 500))); if (!c) fails++; }, near = (a, b, t = 1) => Math.abs(a - b) <= t;
const none = { top: 0, bottom: 0, left: 0, right: 0 };
const PROFILES = [
  { name: 'iPhone Safari', device: 'iPhone 15 Pro', touch: true }, { name: 'iPhone installed', device: 'iPhone 15 Pro', size: { width: 393, height: 852 }, inset: { ...none, top: 59, bottom: 34 }, standalone: true, touch: true },
  { name: 'iPhone installed, landscape', device: 'iPhone 15 Pro', size: { width: 852, height: 393 }, inset: { top: 0, bottom: 21, left: 59, right: 59 }, standalone: true, touch: true, light: true },
  { name: 'Android browser', device: 'Pixel 7', touch: true, light: true }, { name: 'Android installed', device: 'Pixel 7', inset: { ...none, bottom: 24 }, standalone: true, touch: true }, { name: 'Desktop', size: { width: 1366, height: 850 } }, { name: 'Desktop, narrow window', size: { width: 480, height: 800 } },
  { name: 'WebKit iPhone Safari', engine: 'webkit', device: 'iPhone 15 Pro', touch: true }, { name: 'WebKit iPhone installed', engine: 'webkit', device: 'iPhone 15 Pro', size: { width: 393, height: 852 }, inset: { ...none, top: 59, bottom: 34 }, standalone: true, touch: true, light: true }, { name: 'WebKit desktop', engine: 'webkit', size: { width: 1280, height: 860 } },
].filter((p) => !process.env.ONLY || p.name.includes(process.env.ONLY));
const engines = {};
for (const P of PROFILES) {
  const kind = P.engine ?? 'chromium';
  if (!(kind in engines)) engines[kind] = await (kind === 'webkit' ? webkit : chromium).launch().catch((e) => { if (kind === 'chromium' || process.env.REQUIRE_WEBKIT) throw e; return null; });
  if (!engines[kind]) { console.log(`SKIP ${P.name}: WebKit is not installed here`); continue; }
  const { defaultBrowserType: _d, ...dev } = P.device ? devices[P.device] : {}, I = P.inset ?? none;
  const ctx = await engines[kind].newContext({ ...dev, ...(P.size ? { viewport: P.size } : {}), bypassCSP: true, serviceWorkers: 'block' }), pg = await ctx.newPage(), errs = []; pg.setDefaultTimeout(10000); pg.on('pageerror', (e) => errs.push(String(e)));
  await ctx.addInitScript((t) => localStorage.setItem('repwise_theme', t), P.light ? 'light' : 'dark');
  const cdp = kind === 'chromium' ? await ctx.newCDPSession(pg) : null;
  if (cdp && P.inset) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: I.top, topMax: I.top, bottom: I.bottom, bottomMax: I.bottom, left: I.left, leftMax: I.left, right: I.right, rightMax: I.right } });
  if (cdp && P.standalone) await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] });
  if (!cdp && P.inset) await ctx.addInitScript((i) => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = `:root{--sat:${i.top}px!important;--sab:${i.bottom}px!important;--sal:${i.left}px!important;--sar:${i.right}px!important}`; document.head.append(s); }), I);
  const api = async (m, p, d) => (await ctx.request[m](BASE + '/api' + p, { headers: H, data: d })).json();
  await api('post', '/auth/signup', { name: 'Ada Obi', email: `sh${Date.now()}${Math.random().toString(36).slice(2, 6)}@t.com`, password: 'Passw0rd123', confirmPassword: 'Passw0rd123' });
  await api('put', '/profile', { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, onboardingCompleted: true });
  const panel = pg.locator('[data-sheet] [data-sheet-panel]').last(), open = () => pg.locator('[data-sheet]').count(), wait = (ms) => pg.waitForTimeout(ms);
  await pg.goto(BASE + '/app'); await pg.getByTestId('floating-coach').waitFor(); await wait(1500); for (let i = 0; i < 8 && await open(); i++) { await pg.keyboard.press('Escape'); await wait(200); }
  const wide = await pg.evaluate(() => innerWidth >= 1024), dialog = await pg.evaluate(() => matchMedia('(min-width: 640px) and (min-height: 500px)').matches), W = await pg.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const go = async (n) => { const b = pg.locator('nav').getByRole('button', { name: n }).locator('visible=true').first(); if (await b.count()) await b.click(); else { await pg.getByRole('button', { name: 'More', exact: true }).click(); await panel.getByRole('button', { name: n }).click(); } await wait(700); };
  const box = () => panel.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom }; });

  // Fingers. Chromium gets real input; WebKit gets the same events on the element under the finger. A mouse on the desktop.
  let hit = null; const fire = (type, x, y) => pg.evaluateHandle(([t, px, py, el]) => { const n = el ?? document.elementFromPoint(px, py), e = new Event(t, { bubbles: true, cancelable: true }), list = t === 'touchend' ? [] : [{ identifier: 1, target: n, clientX: px, clientY: py }]; Object.defineProperty(e, 'touches', { value: list }); n.dispatchEvent(e); return n; }, [type, x, y, hit]);
  const T = !P.touch ? { down: async (x, y) => { await pg.mouse.move(x, y); await pg.mouse.down(); }, move: (x, y) => pg.mouse.move(x, y), up: () => pg.mouse.up() }
    : cdp ? { down: (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }), move: (x, y) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }), up: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
      : { down: async (x, y) => { hit = null; hit = await fire('touchstart', x, y); }, move: (x, y) => fire('touchmove', x, y), up: async () => { await fire('touchend', 0, 0); hit = null; } };
  /** Pulls from a point by dy. `hold` waits before letting go, so it is not a flick. */
  const pull = async (x, y, dy, { steps = 12, gap = 16, hold = 160, dx = 0, during } = {}) => { await T.down(x, y); for (let i = 1; i <= steps; i++) { await T.move(x + (dx * i) / steps, y + (dy * i) / steps); await wait(gap); } if (during) await during(); if (hold) await wait(hold); await T.up(); };
  const shut = async () => { if (await open()) { await pg.keyboard.press('Escape'); await wait(350); } };

  // ---------- every kind of popup sits on the bottom edge ----------
  const SHEETS = [
    ['More menu', async () => { await pg.getByRole('button', { name: 'More', exact: true }).click(); }, !wide], ['Customise Home', async () => { await go(/^(Home|Overview)$/); await pg.getByRole('button', { name: /Customi[sz]e/ }).first().click(); }, true],
    ['Find by muscle', async () => { await go(/^Exercise/); await pg.getByRole('button', { name: /by muscle|muscle map/i }).first().click(); }, true], ['Add food', async () => { await go('Nutrition'); await pg.getByRole('button', { name: /^Add/ }).first().click(); }, true],
    ['Log measurements', async () => { await go('Progress'); await pg.getByRole('button', { name: /^Log/ }).first().click(); }, true],
    ['Discard changes', async () => { await go('Profile'); await pg.getByRole('button', { name: /^Edit/ }).first().click(); await pg.locator('#pf-name').fill('Ada Changed'); await pg.getByRole('button', { name: /^Cancel$/ }).first().click(); }, true],
  ];
  for (const [n, show, applies] of SHEETS) {
    if (!applies) continue;
    await show(); await panel.waitFor(); await wait(450);
    const m = await panel.evaluate((e, i) => {
      const r = e.getBoundingClientRect(), under = [0.1, 0.5, 0.9].map((f) => document.elementFromPoint(r.left + r.width * f, Math.min(innerHeight, r.bottom) - 3)), sc = [...e.children].find((c) => /auto/.test(getComputedStyle(c).overflowY)), last = e.lastElementChild; sc.scrollTop = 1e6;
      const controls = [...e.querySelectorAll('button,input,select,a[href]')].map((c) => c.getBoundingClientRect()).filter((c) => c.height && c.bottom > 0 && c.top < innerHeight), low = Math.max(...controls.map((c) => c.bottom)), out = { gap: innerHeight - r.bottom, top: r.top, left: r.left, right: innerWidth - r.right, covered: under.every((u) => e.contains(u)), pad: parseFloat(getComputedStyle(last).paddingBottom), room: innerHeight - low, wideOk: sc.scrollWidth <= sc.clientWidth, fits: r.height <= innerHeight - i.top, scrolls: sc.scrollHeight > sc.clientHeight, grip: e.querySelector('[data-sheet-grip] span')?.getBoundingClientRect().height ?? 0, locked: getComputedStyle(document.body).overflow };
      sc.scrollTop = 0; return out;
    }, I);
    if (dialog) ok(near(m.gap, m.top, 2) && m.covered && m.locked === 'hidden' && !m.grip, `${P.name}: ${n} is a centred dialog`, m);
    else { ok(near(m.gap, 0) && m.covered && (W.w >= 640 || (near(m.left, 0) && near(m.right, 0))), `${P.name}: ${n} reaches the bottom edge, in front of everything`, m); ok(near(m.pad, Math.max(I.bottom, m.pad === 12 ? 12 : 16)) && m.room >= I.bottom - 1, `${P.name}: ${n} pays the bottom safe area once`, m); ok(m.top >= I.top && m.fits && m.wideOk && m.grip > 3 && m.locked === 'hidden', `${P.name}: ${n} fits, shows its handle and locks the page`, m); }
    await pg.screenshot({ path: `${OUT}${P.name.replace(/\W+/g, '-')}-${n.replace(/\W+/g, '-')}.png` });
    if (n === 'Discard changes') { await pg.getByRole('button', { name: 'Discard', exact: true }).click(); await wait(350); } else await shut();
    ok(!(await open()) && !(await pg.evaluate(() => document.body.style.overflow)), `${P.name}: ${n} closes and the page scrolls again`);
  }

  // ---------- pulling ----------
  const show = async () => { await shut(); await go(/^Exercise/); await pg.getByRole('button', { name: /by muscle|muscle map/i }).first().click(); await panel.waitFor(); await wait(450); };
  await show();
  if (dialog) {
    const b = await box(); await pull(b.x + 60, b.y + 30, 260); await wait(300); ok(await open() === 1 && near((await box()).y, b.y), `${P.name}: a dialog does not move`);
    await pg.mouse.click(b.x / 2, 20); await wait(300); ok(!(await open()), `${P.name}: a click outside closes`); await show(); await pg.keyboard.press('Escape'); await wait(300); ok(!(await open()), `${P.name}: Esc closes`);
    ok(await pg.evaluate(() => /muscle/i.test(document.activeElement?.textContent + document.activeElement?.getAttribute('aria-label'))), `${P.name}: focus returns to the button that opened it`);
  } else {
    const b = await box(), gx = b.x + 70, gy = b.y + 14; let mid;
    await pull(gx, gy, 60, { during: async () => { mid = await box(); await pg.screenshot({ path: `${OUT}${P.name.replace(/\W+/g, '-')}-pulled.png` }); } });
    ok(mid.y - b.y > 45 && mid.y - b.y <= 61, `${P.name}: the sheet follows the finger`, { moved: mid.y - b.y }); await wait(650); ok(await open() === 1 && near((await box()).y, b.y), `${P.name}: a short pull springs back to where it was`, [await box(), b]);
    await pull(gx, gy, -90); await wait(600); ok(near((await box()).y, b.y), `${P.name}: pulling up only gives a little`);
    await pull(gx, gy, 8, { dx: 120 }); await wait(200); ok(await open() === 1, `${P.name}: a sideways swipe does nothing`);
    await pull(gx, gy, Math.min(260, W.h - gy - 5)); await wait(60); ok(!(await open()), `${P.name}: a long pull closes`); await wait(400); ok(await pg.locator('[data-sheet-ghost]').count() === 0, `${P.name}: nothing is left behind after closing`);
    await show(); await pull(gx, gy, 100, { steps: 5, gap: 4, hold: 0 }); await wait(400); ok(!(await open()), `${P.name}: a quick flick closes`);
    if (P.touch) {
      // Content: from the top it moves the sheet, further down it scrolls.
      await show(); const c = await panel.evaluate((e) => { const s = [...e.children].find((x) => /auto/.test(getComputedStyle(x).overflowY)); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 20, h: r.height, more: s.scrollHeight - s.clientHeight }; });
      const top = () => panel.evaluate((e) => [...e.children].find((x) => /auto/.test(getComputedStyle(x).overflowY)).scrollTop), page0 = await pg.evaluate(() => scrollY);
      if (cdp && c.more > 40) {
        await pull(c.x, c.y + c.h - 40, -Math.min(160, c.h - 60)); await wait(500); const s1 = await top(); ok(s1 > 20 && near((await box()).y, b.y), `${P.name}: content scrolls inside the sheet`, { s1 });
        await pull(c.x, c.y, Math.min(300, W.h - c.y - 10)); await wait(500); ok(await open() === 1 && await top() < s1 && near((await box()).y, b.y), `${P.name}: scrolling back up never closes the sheet`, { top: await top() });
      }
      await panel.evaluate((e) => { [...e.children].find((x) => /auto/.test(getComputedStyle(x).overflowY)).scrollTop = 0; }); await wait(300);
      await pull(c.x, c.y, 50); await wait(600); ok(await open() === 1 && near((await box()).y, b.y), `${P.name}: a short pull on the content springs back`);
      // A slider and a button inside the sheet.
      await panel.evaluate((e) => { const s = [...e.children].find((x) => /auto/.test(getComputedStyle(x).overflowY)); s.insertAdjacentHTML('afterbegin', '<div id="probe"><input type="range" style="width:100%;height:44px"><button type="button" style="height:44px;width:100%" onclick="window.__hits=(window.__hits||0)+1">Probe</button></div>'); }); const r = await pg.locator('#probe input').boundingBox(), q = await pg.locator('#probe button').boundingBox();
      await pull(r.x + 40, r.y + 22, 200, { dx: 30 }); await wait(300); ok(await open() === 1 && near((await box()).y, b.y), `${P.name}: a slider keeps the finger`);
      if (cdp) { await T.down(q.x + 50, q.y + 20); await wait(40); await T.up(); await wait(200); ok(await pg.evaluate(() => window.__hits) === 1, `${P.name}: buttons still work`); await pull(q.x + 50, q.y + 20, 45); await wait(500); ok(await pg.evaluate(() => window.__hits) === 1 && await open() === 1, `${P.name}: a pull that starts on a button does not press it`); }
      await panel.evaluate((e) => e.querySelector('#probe').remove()); await wait(200); await pull(c.x, c.y, Math.min(260, W.h - c.y - 5)); await wait(400); ok(!(await open()), `${P.name}: a long pull on the content closes from its top`); ok(await pg.evaluate(() => scrollY) === page0, `${P.name}: the page behind stayed still`);
    }
    await show(); const o = await box(); if (o.y > 20) { if (cdp && P.touch) await pg.touchscreen.tap(W.w / 2, Math.max(4, o.y / 2)); else await pg.mouse.click(W.w / 2, Math.max(4, o.y / 2)); await wait(400); ok(!(await open()), `${P.name}: a tap outside closes`); } else await shut();
    await show(); await pg.keyboard.press('Escape'); await wait(300); ok(!(await open()), `${P.name}: Esc closes`);
  }
  if (P.standalone) ok(await pg.evaluate(() => document.documentElement.getBoundingClientRect().height >= innerHeight - 0.5), `${P.name}: the page is as tall as the screen`);
  ok(!errs.length, `${P.name}: no errors`, errs); await ctx.close();
}
for (const e of Object.values(engines)) await e?.close();
console.log(fails ? `FAILURES ${fails}` : 'ALL OK'); process.exit(fails ? 1 : 0);

// Attacks a running server the way somebody with bad intentions would, and checks that each one fails. Each line says what was tried.
// Only ever against a throwaway database: it floods, guesses and deletes. Refuses any other.
// Usage: the server with RENDER=true (so the visitor's address is taken from the header that only Cloudflare can set), then
//   BASE=http://127.0.0.1:3055 MONGO=mongodb://127.0.0.1:27017/name_of_the_same_database ADMIN_PASSCODE=... node scripts/e2e-attacks.mjs
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { PHOTO } from './photo.mjs';
import { adminSignIn, totp } from './totp.mjs';
const B = process.env.BASE ?? 'http://127.0.0.1:3055', PASS = process.env.ADMIN_PASSCODE ?? 'adminpass-e2e-1234', HOOK = process.env.REVENUECAT_WEBHOOK_SECRET ?? 'whsec-e2e-1234567890';
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(B) || !/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.MONGO ?? '')) throw new Error('Only for a local server and a local throwaway database (BASE and MONGO).');
await mongoose.connect(process.env.MONGO); const db = mongoose.connection.db;
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${c || x === undefined ? '' : `  ${JSON.stringify(x).slice(0, 400)}`}`); };
const part = (t) => console.log(`\n# ${t}`);
let host = 1; const ip = () => `100.${64 + ((host >> 16) & 63)}.${(host >> 8) & 255}.${host++ & 255}`; // a new visitor each time
const call = async (m, p, { body, raw, from, token, headers } = {}) => {
  const t = performance.now(), r = await fetch(B + p, { method: m, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', 'CF-Connecting-IP': from ?? '198.51.100.7', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: m === 'GET' ? undefined : raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const x = await r.text(); let j = {}; try { j = JSON.parse(x); } catch { /* not json */ }
  return { s: r.status, j, t: x, ms: performance.now() - t, h: r.headers };
};
const PW = 'Kestrel7Lift', run = Date.now().toString(36);
const join = async (n, o = {}) => { const r = await call('POST', '/api/auth/signup', { from: ip(), body: { name: `Attack ${n}`, email: `atk-${n}-${run}@example.com`, password: PW, confirmPassword: PW, ...o } }); if (!r.j.user) throw new Error(`sign-up ${n}: ${r.s} ${r.t.slice(0, 200)}`); return { ...r.j.user, token: r.j.token }; };
const login = (email, password, from) => call('POST', '/api/auth/login', { from, body: { email, password } });
const median = async (f) => { const a = []; for (let i = 0; i < 7; i++) a.push((await f(i)).ms); return a.sort((x, y) => x - y)[3]; };
const A = await join('a', { startTrial: true }), V = await join('victim'), home = ip();

part('Who is asking: limits count people, not the proxy in front of the server');
{
  const one = ip(); let last; for (let i = 0; i < 21; i++) last = await call('POST', '/api/auth/signup', { from: one, body: { name: 'x' } });
  ok(last.s === 429, 'one visitor runs into the sign-up limit', last.s);
  const other = await call('POST', '/api/auth/signup', { from: ip(), headers: { 'X-Forwarded-For': one }, body: { name: 'x' } });
  ok(other.s === 400, 'somebody else does not', other.s);
  const pretend = await call('POST', '/api/auth/signup', { from: one, headers: { 'X-Forwarded-For': '8.8.8.8' }, body: { name: 'x' } });
  ok(pretend.s === 429, 'writing another address into X-Forwarded-For does not help', pretend.s);
}

part('Guessing passwords');
{
  let blocked = 0; const one = ip(); for (let i = 0; i < 90; i++) if ((await login(`user${i}@example.com`, 'Password1', one)).s === 429) blocked += 1;
  ok(blocked >= 25, 'many accounts from one address: stopped', { blocked });
  await login(V.email, PW, home); // the owner has been here before
  blocked = 0; for (let i = 0; i < 45; i++) if ((await login(V.email, `Wrong${i}xx1`, ip())).s === 429) blocked += 1;
  ok(blocked >= 20, 'one account from many addresses: stopped', { blocked });
  ok((await login(V.email, PW, ip())).s === 429, 'even the right password is not confirmed to a stranger while that lasts');
  ok((await login(V.email, PW, home)).s === 200, 'the owner still gets in from where they usually are');
  const x = await login('nobody@example.com', PW, ip()), y = await login(A.email, 'wrongpass1', ip());
  ok(x.s === y.s && x.t === y.t, 'an unknown address and a wrong password get the same answer', [x.t, y.t]);
  const t1 = await median(() => login('nobody@example.com', PW, ip())), t2 = await median(() => login(A.email, 'wrongpass1', ip()));
  ok(t2 / t1 < 1.8 && t1 / t2 < 1.8, 'in the same time', [Math.round(t1), Math.round(t2)]);
  await db.collection('users').updateOne({ _id: A.id }, { $set: { passwordHash: (() => { const s = crypto.randomBytes(16).toString('hex'); return `${s}:${crypto.scryptSync(PW, s, 64).toString('hex')}`; })() } });
  const t3 = await median(() => login(A.email, 'wrongpass1', ip()));
  ok(t3 / t1 < 1.8 && t1 / t3 < 1.8, 'also for an account with a hash from before', [Math.round(t1), Math.round(t3)]);
  ok((await login(A.email, PW, ip())).s === 200 && /^\$scrypt\$15\$8\$3\$/.test((await db.collection('users').findOne({ _id: A.id })).passwordHash), 'which still signs in and is then replaced by a stronger one');
  for (const weak of ['short1', 'password1', 'Passw0rd123', 'Attack2027', 'aaaaaaa1']) { const r = await call('POST', '/api/auth/signup', { from: ip(), body: { name: 'Attack Weak', email: `weak-${run}@example.com`, password: weak, confirmPassword: weak } }); ok(r.s === 400, `the password "${weak}" is refused`, r.s); }
  const rows = JSON.stringify(await db.collection('ratelimits').find().toArray());
  ok(!/@example|198\.51|100\.6/.test(rows), 'what is being counted is stored as a hash');
}

part('Resetting a password');
{
  const r = await call('POST', '/api/auth/forgot-password', { from: ip(), body: { email: A.email } }), q = await call('POST', '/api/auth/forgot-password', { from: ip(), body: { email: 'nobody@example.com' } });
  ok(r.s === q.s && r.t === q.t, 'asking for a code does not tell who has an account', [r.t, q.t]);
  // A code as the server would have stored it cannot be worked out from the database: its hash needs the server's own key.
  await db.collection('actiontokens').updateOne({ userId: V.id, type: 'reset' }, { $set: { codeHash: crypto.createHash('sha256').update('123456').digest('hex'), attempts: 0, expiresAt: new Date(Date.now() + 9e5) } }, { upsert: true });
  ok((await call('POST', '/api/auth/reset-password', { from: ip(), body: { email: V.email, code: '123456', newPassword: 'Harbour42Row', confirmNewPassword: 'Harbour42Row' } })).s === 400, 'somebody who can only write to the database cannot plant a code');
  for (let i = 0; i < 8; i++) await call('POST', '/api/auth/reset-password', { from: ip(), body: { email: V.email, code: String(100000 + i), newPassword: 'Harbour42Row', confirmNewPassword: 'Harbour42Row' } });
  ok((await db.collection('actiontokens').findOne({ userId: V.id, type: 'reset' })).attempts === 5, 'a code allows five guesses in all, from anywhere');
}

part('Sessions');
{
  const s = (await login(V.email, PW, home)).j.token, keep = (await login(V.email, PW, home)).j.token;
  ok((await call('GET', '/api/plans', { token: s })).s === 200, 'a session works');
  let live = true; const ac = new AbortController(); void (await fetch(`${B}/api/notifications/stream`, { headers: { Authorization: `Bearer ${s}` }, signal: ac.signal })).body.pipeTo(new WritableStream()).then(() => { live = false; }, () => undefined);
  await call('POST', '/api/auth/logout', { token: s }); await new Promise((r) => setTimeout(r, 200));
  ok((await call('GET', '/api/plans', { token: s })).s === 401, 'a copy of it does not after signing out');
  ok(!live, 'and the connection it had open is closed'); ac.abort();
  ok((await call('GET', '/api/plans', { token: keep })).s === 200, 'another device stays signed in');
  const [h, p, sig] = keep.split('.'), claims = JSON.parse(Buffer.from(p, 'base64url')), put = (c) => `${h}.${Buffer.from(JSON.stringify({ ...claims, ...c })).toString('base64url')}.${sig}`;
  for (const [n, t] of [['somebody else’s id', put({ sub: A.id })], ['a longer life', put({ exp: 9e9 })], ['kind: admin', put({ kind: 'admin', role: 'admin' })], ['no signature', `${h}.${p}.`], ['"alg": "none"', `${Buffer.from('{"alg":"none"}').toString('base64url')}.${p}.`]]) ok((await call('GET', '/api/plans', { token: t })).s === 401, `a token changed to have ${n} is refused`);
  const cookie = (await call('POST', '/api/auth/login', { from: home, headers: { 'X-Forwarded-Proto': 'https' }, body: { email: V.email, password: PW } })).h.getSetCookie().find((c) => c.startsWith('__Host-repwise_session='));
  ok(/HttpOnly/.test(cookie) && /Secure/.test(cookie) && /SameSite=Lax/.test(cookie) && !/Domain/i.test(cookie), 'the cookie is for this host only, over HTTPS, out of reach of scripts and other websites', cookie?.replace(/=ey[^;]+/, '=…'));
  const cv = cookie.split(';')[0];
  for (const o of ['https://evil.example', 'null']) ok((await call('POST', '/api/plans', { headers: { Cookie: cv, Origin: o, 'X-Requested-With': '' }, body: {} })).s === 403, `a form on ${o} cannot use it`);
  ok((await call('GET', '/api/plans', { headers: { Cookie: cv } })).s === 200, 'the site itself can');
  const ch = await call('POST', '/api/account/password', { token: keep, body: { currentPassword: PW, newPassword: 'Harbour42Row', confirmNewPassword: 'Harbour42Row' } });
  ok(ch.s === 200 && (await call('GET', '/api/plans', { token: keep })).s === 401 && (await call('GET', '/api/plans', { token: ch.j.token })).s === 200, 'changing the password ends every other session at once');
  V.token = ch.j.token;
}

part('The admin area');
let boss, bossToken, secret;
{
  const anon = await call('POST', '/api/admin/login', { body: { passcode: PASS } });
  ok(anon.s === 401, 'the passcode alone opens nothing', anon.s);
  boss = await join('boss');
  const wrong = await call('POST', '/api/admin/login', { token: boss.token, body: { passcode: 'not-the-passcode' } });
  ok(wrong.s === 400 && !(await db.collection('users').findOne({ _id: boss.id, role: 'admin' })), 'a wrong passcode gives no role', wrong.s);
  const first = await call('POST', '/api/admin/login', { token: boss.token, body: { passcode: PASS } });
  ok(first.j.step === 'setup' && !first.j.token, 'the right one leads to setting up a second step, not into the admin area', first.j);
  ok((await call('GET', '/api/admin/overview', { token: first.j.setupToken })).s === 401, 'the ticket for that opens nothing else');
  ok((await call('POST', '/api/admin/second-step', { token: V.token, body: { setupToken: first.j.setupToken, code: totp(first.j.secret) } })).s === 400, 'and is worth nothing to somebody else');
  ok((await call('POST', '/api/admin/second-step', { token: boss.token, body: { setupToken: first.j.setupToken, code: '000000' } })).s === 400, 'a wrong code is refused');
  const stored = await db.collection('adminaccesses').findOne({ _id: boss.id });
  ok(!JSON.stringify(stored).includes(first.j.secret), 'the secret of the authenticator is stored encrypted');
  secret = first.j.secret;
  const code = totp(secret), done = await call('POST', '/api/admin/second-step', { token: boss.token, body: { setupToken: first.j.setupToken, code } });
  ok(done.s === 200 && done.j.recoveryCodes?.length === 8, 'with the right one the area opens', done.s); bossToken = done.j.token;
  ok((await call('GET', '/api/admin/overview', { token: bossToken })).s === 200, 'for the administrator');
  ok((await call('POST', '/api/admin/login', { token: boss.token, body: { passcode: PASS } })).j.step === 'code', 'the next time the passcode asks for a code');
  ok((await call('POST', '/api/admin/login', { token: boss.token, body: { passcode: PASS, code } })).s === 400, 'a code that was used is used up');
  const rc = done.j.recoveryCodes[0], r1 = await call('POST', '/api/admin/login', { token: boss.token, body: { passcode: PASS, code: rc } }), r2 = await call('POST', '/api/admin/login', { token: boss.token, body: { passcode: PASS, code: rc } });
  ok(r1.s === 200 && r1.j.recoveryLeft === 7 && r2.s === 400, 'a recovery code works once', [r1.s, r2.s]);

  ok((await call('POST', '/api/admin/login', { token: V.token, body: { passcode: PASS } })).s === 403, 'an ordinary account with the right passcode is refused');
  ok((await call('POST', '/api/admin/claim', { token: V.token, body: { passcode: 'a-new-passcode-1' } })).s === 403, 'nobody can choose a new passcode on a public server');
  for (const p of ['/api/admin/overview', '/api/admin/actions', '/api/admin/security', '/api/admin/xp/ledger']) ok((await call('GET', p, { token: V.token })).s === 401, `${p} is closed to an ordinary session`);
  ok((await call('PATCH', `/api/admin/users/${V.id}`, { token: V.token, body: { role: 'admin', planTier: 'pro' } })).s === 401, 'nobody can promote themselves');
  for (const body of [{ role: 'admin' }, { planTier: 'pro', proUntil: '2099-01-01' }, { name: 'V', role: 'admin', emailVerified: true, tokenVersion: 9 }]) await call('PUT', '/api/profile', { token: V.token, body });
  const v = await db.collection('users').findOne({ _id: V.id });
  ok(v.role === 'consumer' && v.planTier === 'free' && !v.proUntil, 'not by adding fields to their profile either', [v.role, v.planTier]);

  const made = await call('PATCH', `/api/admin/users/${A.id}`, { token: bossToken, body: { role: 'content_manager' } });
  ok(made.s === 200 && made.j.user.role === 'content_manager', 'an administrator can make somebody a content manager', made.j);
  const cm = await adminSignIn((p, b) => call('POST', p, { token: A.token, body: b }), PASS, { role: 'admin' });
  ok(cm.s === 200 && cm.j.role === 'content_manager', 'who cannot choose to be more than that', cm.j);
  const ov = await call('GET', '/api/admin/overview', { token: cm.token });
  ok(ov.s === 200 && ov.j.users.length === 0 && ov.j.payments.length === 0, 'sees no people and no payments');
  for (const [m, p, b] of [['PATCH', `/api/admin/users/${A.id}`, { role: 'admin' }], ['PUT', '/api/admin/settings', { pricing: { usdMonthly: 1 } }], ['GET', '/api/admin/actions'], ['GET', '/api/admin/security'], ['GET', '/api/admin/xp/ledger'], ['DELETE', `/api/admin/users/${boss.id}/second-step`, {}]]) ok((await call(m, p, { token: cm.token, body: b })).s === 403, `and is refused at ${m} ${p.replace(/usr[^/]+/, ':id')}`);
  await call('PATCH', `/api/admin/users/${A.id}`, { token: bossToken, body: { role: 'consumer' } });
  ok((await call('GET', '/api/admin/overview', { token: cm.token })).s === 401, 'taking the role away ends the open session');
  ok((await call('PATCH', `/api/admin/users/${boss.id}`, { token: bossToken, body: { role: 'consumer' } })).s === 400, 'the last administrator cannot remove themselves by mistake');

  await call('PATCH', `/api/admin/users/${V.id}`, { token: bossToken, body: { planTier: 'pro' } }); await call('PATCH', `/api/admin/users/${V.id}`, { token: bossToken, body: { planTier: 'free' } });
  const log = (await call('GET', '/api/admin/actions', { token: bossToken })).j.rows, acts = log.map((r) => r.action);
  ok(['first_administrator', 'admin_sign_in', 'user_change'].every((a) => acts.includes(a)) && log.every((r) => r.by), 'all of it is in the administrator log, with a name', acts);
  const sc = await call('GET', '/api/admin/security', { token: bossToken });
  ok(sc.j.items.length > 8 && !sc.t.includes(PASS) && !/mongodb:\/\/|testsecret|whsec/.test(sc.t) && sc.j.address.ip === '198.51.100.7', 'the security check shows no secret, and the visitor’s own address', sc.j.address);
  await call('POST', '/api/admin/logout', { token: bossToken });
  ok((await call('GET', '/api/admin/overview', { token: bossToken })).s === 401, 'locking ends the admin session, copies included');
  let n429 = 0; for (let i = 0; i < 14; i++) if ((await call('POST', '/api/admin/login', { from: ip(), token: boss.token, body: { passcode: `guess-${i}-xxxxxxx` } })).s === 429) n429 += 1;
  ok(n429 >= 5, 'guessing the passcode is stopped, whatever address it comes from', n429);
}

part('Filling the server up');
{
  const today = new Date().toISOString().slice(0, 10), T = A.token, food = (await call('GET', '/api/nutrition/foods?q=rice', { token: T })).j.foods[0];
  await call('POST', '/api/nutrition/log', { token: T, body: { date: today, meal: 'lunch', foodId: food.id, servingGrams: 100, quantity: 1 } });
  const self = await call('POST', '/api/nutrition/log/copy', { token: T, body: { fromDate: today, toDate: today } });
  ok(self.s === 400, 'copying a day onto itself is refused', self.s);
  const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  for (let i = 0; i < 12; i++) await Promise.all([call('POST', '/api/nutrition/log/copy', { token: T, body: { fromDate: today, toDate: y } }), call('POST', '/api/nutrition/log/copy', { token: T, body: { fromDate: y, toDate: today } })]);
  const most = Math.max(...(await db.collection('foodentries').aggregate([{ $match: { userId: A.id } }, { $group: { _id: '$date', n: { $sum: 1 } } }]).toArray()).map((d) => d.n));
  ok(most <= 120, 'copying back and forth stops at a day’s worth', most);
  const w = (sets, id) => ({ title: 'Big', clientId: `${id}-00000000`, durationSec: 3600, exercises: Array.from({ length: 40 }, () => ({ exerciseId: 'push-up', exerciseName: 'Push-Up', muscleGroup: 'Chest', sets: Array.from({ length: sets }, () => ({ reps: 10, weightKg: 20, completed: true })) })) });
  ok((await call('POST', '/api/workouts', { token: T, body: w(50, 'huge') })).s === 400, 'a workout of 2,000 sets is refused');
  const day = await Promise.all(Array.from({ length: 70 }, (_, i) => i)).then(async (l) => { const out = []; for (const i of l) out.push((await call('POST', '/api/workouts', { token: T, body: { ...w(1, `day${i}`), exercises: w(1, 'x').exercises.slice(0, 1) } })).s); return out; });
  ok(day.filter((s) => s === 201).length <= 60 && day.includes(429), 'and so is the 61st workout of one day', day.filter((s) => s === 201).length);
  const open = []; for (let i = 0; i < 30; i++) { const c = new AbortController(), r = await fetch(`${B}/api/notifications/stream`, { headers: { Authorization: `Bearer ${V.token}` }, signal: c.signal }); open.push({ c, r, over: false }); void r.body.pipeTo(new WritableStream()).then(() => { open[i].over = true; }, () => { open[i].over = true; }); }
  await new Promise((r) => setTimeout(r, 300));
  ok(open.filter((o) => !o.over).length === 6, 'one person holds at most six live connections', open.filter((o) => !o.over).length);
  await call('POST', '/api/account/sign-out-others', { token: V.token, body: {} }).then((r) => { V.token = r.j.token; }); await new Promise((r) => setTimeout(r, 200));
  ok(open.every((o) => o.over), 'which end with the sessions they belong to'); open.forEach((o) => o.c.abort());
  for (const [p, n] of [['/api/auth/login', 3e5], ['/api/auth/signup', 2e6], ['/api/admin/login', 1e6], ['/api/workouts', 3e5]]) ok((await call('POST', p, { from: ip(), token: p === '/api/workouts' ? T : undefined, raw: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(n) }) })).s === 413, `${p} does not read ${Math.round(n / 1000)} kB`);
  ok((await call('POST', '/api/food/recognize', { raw: JSON.stringify({ image: 'x'.repeat(1.9e6) }) })).s === 401, 'a large photo is not even read before signing in');
  const jobs = Array.from({ length: 40 }, (_, i) => login(`${i}@example.com`, 'wrongpass1', ip())); await new Promise((r) => setTimeout(r, 60));
  const ping = await call('GET', '/healthz'); ok(ping.ms < 250, '40 sign-ins at once do not stop the server answering others', `${Math.round(ping.ms)} ms`); await Promise.all(jobs);
  const C = await join('flood'); let n429 = 0; for (let k = 0; k < 8; k++) n429 += (await Promise.all(Array.from({ length: 40 }, () => call('PUT', '/api/nutrition/water', { from: ip(), token: C.token, body: { date: today, deltaMl: 1 } })))).filter((r) => r.s === 429).length;
  ok(n429 >= 100, '320 changes in a minute from one account are slowed down, whatever addresses they come from', n429);
  ok((await call('GET', '/api/plans', { token: C.token })).s === 200, 'reading still works for them');
}

part('Getting Pro without paying');
{
  const D = await join('thief');
  const now = Date.now(), event = { api_version: '1.0', event: { id: `atk-${run}`, type: 'INITIAL_PURCHASE', app_user_id: D.id, product_id: 'repwise_pro_annual', store: 'PLAY_STORE', environment: 'PRODUCTION', period_type: 'NORMAL', entitlement_ids: ['pro'], event_timestamp_ms: now, purchased_at_ms: now - 1000, expiration_at_ms: now + 3e10 } };
  for (const [n, h] of [['no secret', {}], ['a wrong secret', { Authorization: 'Bearer wrong' }], ['the secret cut short', { Authorization: `Bearer ${HOOK.slice(0, -1)}` }]]) ok((await call('POST', '/api/webhooks/revenuecat', { headers: h, body: event })).s === 401, `a purchase event with ${n} is refused`);
  for (const [p, h] of [['stripe', { 'Stripe-Signature': `t=${Math.floor(now / 1000)},v1=${'0'.repeat(64)}` }], ['stripe', { 'Stripe-Signature': 't=abc,v1=0' }], ['paystack', { 'X-Paystack-Signature': '0'.repeat(128) }], ['paystack', {}]]) ok((await call('POST', `/api/webhooks/${p}`, { headers: h, body: { type: 'checkout.session.completed', event: 'charge.success', data: { object: { id: 'x' }, reference: 'x' } } })).s === 400, `a forged ${p} event is refused`);
  await db.collection('payments').insertOne({ _id: `pay-${run}`, userId: V.id, userName: 'V', provider: 'paystack', reference: `ref-${run}`, amount: 10, currency: 'NGN', interval: 'yearly', status: 'pending', planLabel: 'Pro', createdAt: new Date() });
  ok((await call('POST', '/api/subscriptions/verify', { token: D.token, body: { reference: `ref-${run}` } })).s === 404, 'somebody else’s payment cannot be used');
  await call('POST', '/api/subscriptions/native/sync', { token: D.token, body: { planTier: 'pro', entitlements: ['pro'] } });
  await call('POST', '/api/subscriptions/checkout', { token: D.token, body: { provider: 'stripe', interval: 'yearly', amount: 0.01 } });
  ok((await call('GET', '/api/auth/me', { token: D.token })).j.user.planTier === 'free', 'claiming a purchase from the phone changes nothing');
  for (const [m, p, b] of [['POST', '/api/nutrition/log/copy', {}], ['GET', '/api/nutrition/meals'], ['GET', '/api/recovery/history'], ['GET', '/api/cardio/analytics'], ['POST', '/api/challenges', {}]]) ok((await call(m, p, { token: D.token, body: b })).s === 403, `${m} ${p} asks for Pro`);
  const good = { Authorization: `Bearer ${HOOK}` }, a1 = await call('POST', '/api/webhooks/revenuecat', { headers: good, body: event }), until = (await db.collection('users').findOne({ _id: D.id })).proUntil?.getTime();
  const a2 = await call('POST', '/api/webhooks/revenuecat', { headers: good, body: event });
  ok(a1.s === 200 && a2.s === 200 && (await db.collection('users').findOne({ _id: D.id })).proUntil?.getTime() === until && (await db.collection('storesubscriptions').countDocuments({ userId: D.id })) === 1, 'a real event delivered twice counts once');

  const mail = `trial.${run}@gmail.com`, again = (e) => call('POST', '/api/auth/signup', { from: ip(), body: { name: 'Trial Again', email: e, password: PW, confirmPassword: PW, startTrial: true } });
  const t1 = (await again(mail)).j; ok(t1.user.planTier === 'pro', 'the first trial starts');
  ok((await call('POST', '/api/account/delete', { token: t1.token, body: { confirm: 'DELETE', password: PW } })).s === 200, 'the account is deleted');
  for (const e of [mail, `trial${run}@gmail.com`, `trial.${run}+2@gmail.com`]) { const r = (await again(e)).j; ok(r.user?.planTier === 'free' && r.trialUsed === true, `no second trial for ${e.replace(run, '…')}`, r.user?.planTier); }
  ok(!JSON.stringify(await db.collection('trialclaims').find().toArray()).includes('gmail'), 'what remembers that holds no address');
}

part('Other people’s data');
{
  const P = (await call('POST', '/api/progress/measurement', { token: V.token, body: { weightKg: 80 } })).j;
  const E = await join('spy'), plan = (await call('GET', '/api/plans', { token: V.token })).j.plans?.[0]?.id ?? 'plan-x';
  for (const [m, p, b] of [['PUT', `/api/plans/${plan}`, { title: 'Mine now' }], ['DELETE', `/api/plans/${plan}`, {}], ['GET', `/api/workouts/${(await db.collection('workoutsessions').findOne({ userId: A.id }))._id}/summary`], ['DELETE', `/api/nutrition/log/${(await db.collection('foodentries').findOne({ userId: A.id }))._id}`, {}]]) ok([403, 404].includes((await call(m, p, { token: E.token, body: b })).s), `${m} ${p.replace(/[\w-]{12,}/g, ':id')} with somebody else’s id finds nothing`);
  const mine = (await call('GET', `/api/progress?userId=${V.id}`, { token: E.token })).j;
  ok(Boolean(P.measurement) && !JSON.stringify(mine).includes('"weightKg":80'), 'naming another user in the address shows nothing of them');
  const ex = await call('GET', `/api/account/export?userId=${V.id}`, { token: E.token });
  ok(ex.s === 200 && !ex.t.includes(V.email) && !/passwordHash|tokenVersion|knownNetworks/.test(ex.t), 'an export holds only the person who asks, and no secrets');
}

part('Input that is not what it seems');
{
  for (const body of [{ email: { $gt: '' }, password: { $gt: '' } }, { email: V.email, password: { $ne: 'x' } }, { email: [V.email], password: [PW] }]) ok([400, 401].includes((await call('POST', '/api/auth/login', { from: ip(), body })).s), `signing in with ${JSON.stringify(body).replace(V.email, '…').slice(0, 60)} is refused`);
  ok((await call('PUT', '/api/profile', { token: V.token, raw: '{"__proto__":{"role":"admin"},"name":"V"}' })).s === 400, 'a request that reaches for the prototype is refused');
  const deep = '{"a":'.repeat(3000) + '1' + '}'.repeat(3000); ok((await call('POST', '/api/plans', { token: V.token, raw: deep })).s === 400, 'so is one nested 3,000 deep');
  for (const p of ['/%', '/api/%E0%A4%A', '/..%2f..%2f.env', '/assets/..%2f..%2f.env', '/.env', '/.git/config', '/package.json', '/server.ts', '/api/../.env']) { const r = await call('GET', p); ok(r.s < 500 && !/JWT_SECRET|"dependencies"|\[core\]|initAuthSecret|at .*\.ts:/.test(r.t), `GET ${p} shows no file and no error details`, r.s); }
  const xss = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const wid = (await call('POST', '/api/workouts', { token: V.token, body: { title: xss, durationSec: 600, clientId: `xss-${run}-0000`, exercises: [{ exerciseId: 'push-up', exerciseName: xss, muscleGroup: 'Chest', sets: [{ reps: 10, weightKg: 0, completed: true }] }] } })).j.session.id;
  const share = (await call('POST', `/api/workouts/${wid}/share`, { token: V.token, body: {} })).j.path, page = await call('GET', share);
  ok(page.s === 200 && !page.t.includes('<script>') && !page.t.includes('<img') && /default-src 'none'/.test(page.h.get('content-security-policy')), 'a shared workout named after a script is only text, and no script could run there');
  ok((await call('POST', '/api/food/recognize', { token: V.token, body: { mode: 'meal', image: Buffer.from(`<svg onload=alert(1)>${' '.repeat(300)}`).toString('base64') } })).s === 415, 'an SVG sent as a photo is refused');
  ok((await call('POST', '/api/food/recognize', { token: V.token, body: { mode: 'meal', image: Buffer.concat([Buffer.from('ffd8ffe0', 'hex'), Buffer.from('<script>'.repeat(60))]).toString('base64') } })).s === 415, 'so is a script with the first bytes of one');
  ok((await call('POST', '/api/food/recognize', { token: V.token, body: { mode: 'meal', image: PHOTO } })).s !== 415, 'a real photo is not');
}

part('What the server gives away');
{
  const h = (await call('GET', '/')).h, a = await call('GET', '/api/auth/me', { token: V.token });
  ok(/script-src 'self'(;|$)/.test(h.get('content-security-policy')) && /frame-ancestors 'none'/.test(h.get('content-security-policy')) && /form-action 'self'/.test(h.get('content-security-policy')), 'pages run only their own scripts and cannot be framed');
  ok(h.get('x-content-type-options') === 'nosniff' && h.get('x-frame-options') === 'DENY' && h.get('referrer-policy') && !h.get('x-powered-by'), 'the usual headers are there');
  ok(/max-age=31536000/.test((await call('GET', '/', { headers: { 'X-Forwarded-Proto': 'https' } })).h.get('strict-transport-security') ?? ''), 'browsers are told to use HTTPS only');
  ok(/no-store/.test(a.h.get('cache-control')) && !a.h.get('access-control-allow-origin'), 'personal answers are not kept, and other websites may not read them');
  ok(/^[0-9a-f]{16}$/.test(a.h.get('x-request-id')), 'every answer has an id that leads to its line in the log');
  for (const [m, p, b] of [['POST', '/api/admin/claim', { passcode: '12345678' }], ['GET', '/api/admin/status'], ['POST', '/api/subscriptions/checkout', { provider: 'stripe' }], ['POST', '/api/auth/verify-email', {}], ['POST', '/api/ai/coach', { message: 'hi' }]]) { const r = await call(m, p, { token: V.token, body: b }); ok(!/[A-Z]+_(PASSCODE|SECRET|KEY|USER|PASS|HOST)|environment|\.env/.test(r.t), `${m} ${p} does not name the server’s settings`, r.t.slice(0, 120)); }
  const st = await call('GET', '/api/admin/status'); ok(JSON.stringify(st.j) === JSON.stringify({ signedIn: false, allowed: false, authenticated: false, envConfigured: true, claimed: true }), 'a stranger learns nothing about the admin area', st.j);
}
await mongoose.disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

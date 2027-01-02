// End-to-end checks for data export and account deletion against a running server.
// Usage: BASE=http://127.0.0.1:3055 node scripts/e2e-account.mjs   (needs a throwaway database)
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
function client() {
  let cookie = '', token = null;
  const call = async (method, path, body, headers = {}, raw = false) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    return { s: r.status, j, text, headers: r.headers };
  };
  return { call, setToken: (t) => { token = t; }, get cookie() { return cookie; }, set cookie(v) { cookie = v; } };
}
const sfx = Date.now().toString().slice(-7);
const a = client(), b = client(), anon = client();
const pw = 'Kestrel7Lift';
let r = await a.call('POST', '/auth/signup', { name: 'Ada Account', email: `ada${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup A', r.j);
const aToken = r.j.token; const aCookie = a.cookie; const aId = r.j.user.id;
r = await b.call('POST', '/auth/signup', { name: 'Ben Other', email: `ben${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup B');
const ex = (await a.call('GET', '/exercises')).j.exercises[0];
for (const [c, who] of [[a, 'ADA-SESSION'], [b, 'BEN-SECRET-SESSION']]) {
  r = await c.call('POST', '/workouts', { title: who, durationSec: 1200, exercises: [{ exerciseId: ex.id, exerciseName: ex.name, muscleGroup: ex.muscleGroup, sets: [{ reps: 8, weightKg: 40, completed: true }] }] }); ok(r.s === 201, 'workout ' + who, r.j);
  r = await c.call('POST', '/progress/measurement', { date: '2026-12-01', weightKg: 70 }); ok([200, 201].includes(r.s), 'measurement', r.j);
}

// ---- export boundaries
r = await anon.call('GET', '/account/export'); ok(r.s === 401, 'export needs sign-in', r.s);
r = await a.call('GET', '/account/export?format=json'); ok(r.s === 200 && /attachment/.test(r.headers.get('content-disposition') ?? ''), 'json export downloads', r.s);
ok(r.text.includes('ADA-SESSION') && !r.text.includes('BEN-SECRET-SESSION') && !r.text.includes(`ben${sfx}`), 'export contains only own data');
ok(!/passwordHash|tokenVersion/.test(r.text), 'export has no secrets');
r = await a.call('GET', '/account/export?format=csv&dataset=workouts'); ok(r.s === 200 && r.text.includes('ADA-SESSION') && !r.text.includes('BEN-SECRET'), 'csv export scoped', r.text.slice(0, 120));
r = await a.call('GET', '/account/export?format=csv&dataset=bogus'); ok(r.s === 400, 'bad dataset rejected');
r = await a.call('GET', '/account/export?format=xml'); ok(r.s === 400, 'bad format rejected');
const bearer = client(); bearer.setToken(aToken);
r = await bearer.call('GET', '/account/export?format=csv&dataset=measurements'); ok(r.s === 200, 'bearer token export works (mobile)');

// ---- deletion guards
r = await anon.call('POST', '/account/delete', { confirm: 'DELETE', password: pw }); ok(r.s === 401, 'delete needs sign-in');
r = await a.call('POST', '/account/delete', { confirm: 'nope', password: pw }); ok(r.s === 400, 'needs DELETE confirm', r.j);
r = await a.call('POST', '/account/delete', { confirm: 'DELETE', password: 'wrong-Password1' }); ok(r.s === 400, 'wrong password rejected', r.j);
r = await a.call('POST', '/account/delete', { confirm: 'DELETE' }); ok(r.s === 400, 'missing password rejected');
r = await a.call('GET', '/auth/me'); ok(r.j?.user?.id === aId, 'account still exists after failed attempts');
r = await a.call('GET', '/account/delete/info'); ok(r.j?.method === 'password', 'info says password');
r = await a.call('POST', '/account/delete/code', {}); ok(r.s === 400, 'code flow refused for password accounts', r.j);
r = await a.call('POST', '/account/delete', { confirm: 'DELETE', password: pw }, { 'X-Requested-With': 'x', Origin: 'https://evil.example' }); ok(r.s === 403, 'cross-origin browser request blocked', r.s);

// ---- deletion
r = await a.call('POST', '/account/delete', { confirm: 'DELETE', password: pw });
ok(r.s === 200 && r.j.status === 'completed' && r.j.deleted.workoutSessions === 1, 'delete succeeds with report', r.j);
ok(/repwise_session=;|Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(r.headers.get('set-cookie') ?? ''), 'session cookie cleared', r.headers.get('set-cookie'));
const old = client(); old.cookie = aCookie;
r = await old.call('GET', '/auth/me'); ok(!r.j?.user, 'old cookie no longer signs in', r.j);
r = await old.call('GET', '/workouts'); ok(r.s === 401, 'old cookie rejected on API', r.s);
r = await bearer.call('GET', '/workouts'); ok(r.s === 401, 'old bearer token rejected on API', r.s);
r = await bearer.call('GET', '/account/export?format=json'); ok(r.s === 401, 'export blocked after deletion');
r = await anon.call('POST', '/auth/login', { email: `ada${sfx}@t.com`, password: pw }); ok(r.s === 401, 'cannot log in again');
r = await b.call('GET', '/workouts'); ok(r.s === 200 && JSON.stringify(r.j).includes('BEN-SECRET-SESSION'), 'other user unaffected');
r = await anon.call('POST', '/auth/signup', { name: 'Ada Again', email: `ada${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201 && r.j.user.id !== aId, 'email can be reused for a fresh account');
r = await anon.call('GET', '/account/contact'); ok(r.s === 200 && 'email' in r.j, 'public contact endpoint');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

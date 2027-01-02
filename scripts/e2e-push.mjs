// End-to-end checks for push devices, notification preferences and email unsubscribe against a running server.
// Usage: BASE=http://127.0.0.1:3055 node scripts/e2e-push.mjs   (needs a throwaway database)
const ROOT = process.env.BASE ?? 'http://127.0.0.1:3055';
const BASE = ROOT + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
function client() {
  let cookie = '';
  const call = async (method, path, body, headers = {}, raw) => {
    const r = await fetch(BASE + path, { method, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    return { s: r.status, j, text };
  };
  return { call };
}
const sfx = Date.now().toString().slice(-7);
const a = client(), b = client(), anon = client();
const pw = 'Kestrel7Lift';
const TOKEN = `ExponentPushToken[e2etoken${sfx}abcdef]`;

let r = await a.call('POST', '/auth/signup', { name: 'Pushy Pat', email: `pat${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup A', r.j);
r = await b.call('POST', '/auth/signup', { name: 'Other Olu', email: `olu${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup B');

// Preferences: defaults, opt-in digest, validation
r = await a.call('GET', '/notifications/preferences');
ok(r.s === 200 && r.j.preferences.pushEnabled === true && r.j.preferences.weeklyDigest === false, 'defaults: push on, digest off', r.j);
ok(r.j.preferences.quietHours.enabled === true && r.j.preferences.quietHours.start === '22:00' && r.j.preferences.quietHours.end === '07:00', 'default quiet hours 22:00-07:00');
ok(r.j.categories.some((c) => c.id === 'winback'), 'winback category listed');
r = await a.call('PUT', '/notifications/preferences', { weeklyDigest: true, quietHours: { enabled: true, start: '23:30', end: '06:15' }, pushEnabled: false });
ok(r.s === 200 && r.j.preferences.weeklyDigest === true && r.j.preferences.quietHours.start === '23:30' && r.j.preferences.pushEnabled === false, 'preferences saved', r.j);
r = await a.call('PUT', '/notifications/preferences', { quietHours: { start: '25:00', end: 'abc' }, weeklyDigest: 'yes' });
ok(r.s === 200 && r.j.preferences.quietHours.start === '23:30' && r.j.preferences.weeklyDigest === true, 'invalid values ignored, not stored', r.j);
await a.call('PUT', '/notifications/preferences', { pushEnabled: true });

// Devices
r = await a.call('POST', '/notifications/devices', { token: 'garbage', platform: 'ios' }); ok(r.s === 400, 'invalid token rejected', r.s);
r = await a.call('POST', '/notifications/devices', { token: TOKEN, platform: 'plan9' }); ok(r.s === 400, 'invalid platform rejected');
r = await anon.call('POST', '/notifications/devices', { token: TOKEN, platform: 'ios' }); ok(r.s === 401, 'devices need sign-in', r.s);
r = await a.call('POST', '/notifications/devices', { token: TOKEN, platform: 'android' }); ok(r.s === 204, 'device registered', r.s);
r = await a.call('GET', '/notifications/push-status'); ok(r.s === 200 && r.j.devices === 1 && Array.isArray(r.j.history), 'push status shows one phone', r.j);
r = await b.call('POST', '/notifications/devices', { token: TOKEN, platform: 'android' }); ok(r.s === 204, 'same phone signs in as B');
r = await a.call('GET', '/notifications/push-status'); ok(r.j.devices === 0, 'A no longer has the phone');
r = await b.call('GET', '/notifications/push-status'); ok(r.j.devices === 1, 'B has the phone');
r = await a.call('DELETE', '/notifications/devices', { token: TOKEN }); ok(r.s === 204, 'A cannot remove B\'s phone (no-op)');
r = await b.call('GET', '/notifications/push-status'); ok(r.j.devices === 1, 'B still registered');
r = await b.call('DELETE', '/notifications/devices', { token: TOKEN }); ok(r.s === 204, 'B signs out of the phone');
r = await b.call('GET', '/notifications/push-status'); ok(r.j.devices === 0, 'no phones left');

// Unsubscribe link: GET only shows a button; POST with a valid token turns the digest off
r = await a.call('GET', '/notifications/unsubscribe?token=nonsense'); ok(r.s === 200 && /<form/.test(r.text) && !/unsubscribed/i.test(r.text.replace(/Stop weekly/gi, '')), 'GET shows a confirmation form only');
r = await anon.call('POST', '/notifications/unsubscribe', null, { 'Content-Type': 'application/x-www-form-urlencoded' }, 'token=nonsense'); ok(r.s === 404, 'bad token -> 404', r.s);
r = await a.call('GET', '/notifications/preferences'); ok(r.j.preferences.weeklyDigest === true, 'digest still on after bad token');

// Account export includes push history but never device tokens; deletion clears everything
r = await a.call('GET', '/account/export?format=json'); ok(r.s === 200 && !r.text.includes(TOKEN), 'export contains no push token');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

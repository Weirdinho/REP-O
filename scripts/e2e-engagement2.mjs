// End-to-end checks for friend challenges, mobility, steps consent and the admin XP ledger against a running server.
// Usage: BASE=http://127.0.0.1:3055 ADMIN_PASSCODE=... node scripts/e2e-engagement2.mjs   (throwaway database)
import { adminSignIn } from './totp.mjs';
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
const PASS = process.env.ADMIN_PASSCODE ?? 'adminpass-e2e-1234';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); } };
function client() {
  let cookie = ''; const jar = new Map(); // like a browser: the admin cookie comes next to the other one, it does not replace it
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...headers, ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.getSetCookie?.() ?? []; for (const c of sc) { const [k, v] = c.split(';')[0].split(/=(.*)/s); if (v) jar.set(k, v); else jar.delete(k); } cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { s: r.status, j };
  };
  return { call };
}
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const signup = async (name, tag) => { const c = client(); const r = await c.call('POST', '/auth/signup', { name, email: `${tag}${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, `signup ${name}`, r.j); return { c, id: r.j?.user?.id }; };
const ex = (id, group) => ({ exerciseId: id, exerciseName: id, muscleGroup: group, sets: [1, 2, 3, 4].map(() => ({ weightKg: 60, reps: 8, completed: true, type: 'normal' })) });
const workout = () => ({ title: 'Test session', durationSec: 2400, exercises: [ex('bench', 'Chest'), ex('row', 'Back'), ex('squat', 'Quadriceps')] });

const A = await signup('Duel A', 'da'), B = await signup('Duel B', 'db'), anon = client();
let r;
// ---- access control ----
for (const p of ['/duels', '/mobility', '/mobility/sessions']) { r = await anon.call('GET', p); ok(r.s === 401, `${p} needs sign-in`, r.s); }
r = await anon.call('GET', '/admin/xp/ledger'); ok(r.s === 401 || r.s === 403, 'admin ledger is closed to anonymous', r.s);
r = await A.c.call('GET', '/admin/xp/ledger'); ok(r.s === 401 || r.s === 403, 'admin ledger is closed to ordinary users', r.s);

// ---- friend challenges ----
for (const [cl, name, handle] of [[A.c, 'DuelA', `duela${sfx}`], [B.c, 'DuelB', `duelb${sfx}`]]) { r = await cl.call('PUT', '/leaderboard/profile', { optedIn: true, displayName: name, handle }); ok(r.s === 200, `${name} opts in`, r.j); }
r = await A.c.call('POST', '/duels', { handle: `duelb${sfx}`, format: 'workouts', days: 7 }); ok(r.s === 403, 'cannot challenge someone who is not a friend', r);
r = await A.c.call('POST', '/leaderboard/friends', { handle: `duelb${sfx}` }); ok(r.s < 300, 'A adds B', r);
r = await B.c.call('POST', '/leaderboard/friends', { handle: `duela${sfx}` }); ok(r.s < 300, 'B adds A', r);
r = await A.c.call('POST', '/duels', { handle: `duelb${sfx}`, format: 'workouts', days: 7, score: 99 }); ok(r.s === 201 && r.j.duel.status === 'pending', 'invite sent; extra score field ignored', r);
const duelId = r.j?.duel?.id;
r = await A.c.call('POST', `/duels/${duelId}/accept`); ok(r.s >= 400, 'challenger cannot accept their own invite', r.s);
r = await B.c.call('POST', `/duels/${duelId}/accept`); ok(r.s === 200 && r.j.duel.status === 'active', 'friend accepts', r);
r = await B.c.call('GET', `/duels/${duelId}`); ok(r.s === 200 && r.j.duel.live && r.j.duel.live.me.score === 0, 'live comparison starts at zero (nothing invented)', r.j);
r = await A.c.call('POST', '/workouts', workout()); ok(r.s < 300, 'A saves a real workout', r.s);
r = await A.c.call('GET', `/duels/${duelId}`); ok(r.j?.duel?.live?.me.score === 1 && r.j.duel.live.opponent.score === 0 && r.j.duel.live.leader === 'me', 'A leads after a counted workout', r.j?.duel?.live);
const C = await signup('Outsider', 'dc'); r = await C.c.call('GET', `/duels/${duelId}`); ok(r.s === 404 || r.s === 403, 'a third person cannot view the duel', r.s);
r = await C.c.call('POST', `/duels/${duelId}/cancel`); ok(r.s >= 400, 'a third person cannot cancel the duel', r.s);

// ---- mobility ----
r = await A.c.call('GET', '/mobility'); ok(r.s === 200 && r.j.routines.length >= 4 && r.j.moves.length >= 10, 'catalogue lists routines and moves');
r = await A.c.call('POST', '/mobility/start', { routineId: 'bogus' }); ok(r.s === 400, 'unknown routine rejected');
r = await A.c.call('POST', '/mobility/start', { routineId: 'quick-reset' }); ok(r.s === 201, 'timed session starts', r);
const run = r.j;
r = await A.c.call('POST', `/mobility/${run.id}/finish`, { movesDone: 6 }); ok(r.s === 200 && r.j.counted === false && r.j.xp === 0, 'finishing instantly is saved but not counted', r.j);
r = await A.c.call('POST', '/mobility/manual', { routineId: 'custom', minutes: 30 }); ok(r.s === 201 && r.j.counted === false, 'typed-in session is history only', r.j);
r = await A.c.call('GET', '/mobility/sessions'); ok(r.j.sessions.length === 2 && r.j.sessions.every((s) => !s.verified), 'neither session is verified', r.j);
r = await A.c.call('GET', '/gamification/summary'); ok(!JSON.stringify(r.j).includes('Mobility session'), 'no mobility XP was granted');

// ---- step tracking has been removed ----
for (const [m, p] of [['GET', '/steps'], ['GET', '/steps/summary'], ['POST', '/steps/sync'], ['POST', '/steps/consent'], ['PUT', '/steps/goal']]) { r = await A.c.call(m, p, m === 'GET' ? undefined : {}); ok(r.s === 404, `${m} /api${p} no longer exists`, r.s); }
r = await A.c.call('GET', '/challenges?status=active'); ok(r.s === 200 && !(r.j.challenges ?? []).some((c) => c.category === 'steps' || /steps_/.test(c.metric)), 'no step challenge is ever offered', (r.j.challenges ?? []).map((c) => c.category));
r = await A.c.call('GET', '/badges'); ok(r.s === 200 && !JSON.stringify(r.j).toLowerCase().includes('step'), 'no step badge exists', r.s);
r = await A.c.call('GET', '/account/export'); ok(r.s === 200 && !JSON.stringify(r.j).includes('stepDays'), 'export has no step data', r.s);

// ---- admin XP ledger ----
r = await anon.call('POST', '/admin/login', { passcode: PASS }); ok(r.s === 401, 'the passcode needs an account behind it', r.s);
const { c: adm } = await signup('Test Operator', 'op'), asAdmin = (o) => adminSignIn((path, body) => adm.call('POST', path.slice(4), body), PASS, o);
r = await adm.call('POST', '/admin/login', { passcode: 'wrong-passcode' }); ok(r.s === 400, 'wrong passcode refused');
r = await asAdmin({ role: 'content_manager' }); ok(r.s === 200 && r.j.role === 'content_manager', 'signed in, with a second step, to work as a content manager', r); const secret = r.secret;
r = await adm.call('GET', '/admin/xp/ledger'); ok(r.s === 403, 'content managers cannot read the XP ledger', r.s);
r = await asAdmin({ role: 'admin', secret, shift: 1 }); ok(r.s === 200 && r.j.role === 'admin', 'admin login', r);
r = await adm.call('GET', '/admin/xp/ledger?limit=20'); ok(r.s === 200 && Array.isArray(r.j.rows ?? r.j.items) , 'ledger lists', r.j && Object.keys(r.j));
const rows = r.j.rows ?? r.j.items ?? [];
ok(rows.length > 0 && rows.every((x) => x.userId && typeof x.amount === 'number' && x.source && x.status), 'every row has user, amount, source, status', rows[0]);
r = await adm.call('GET', `/admin/xp/ledger?userId=${A.id}&source=workout`); ok(r.s === 200 && (r.j.rows ?? r.j.items).every((x) => x.source === 'workout'), 'filter by user and activity works');
r = await adm.call('GET', '/admin/xp/ledger?page=0&limit=100000'); ok(r.s === 200 || r.s === 400, 'bad paging is handled', r.s);
const adj = (o) => adm.call('POST', '/admin/xp/adjust', { userId: A.id, amount: 25, reason: 'Support correction for a missed workout', confirm: true, requestId: `req-${sfx}-1`, ...o });
r = await adj({ reason: 'short' }); ok(r.s === 400, 'reason is mandatory and meaningful', r.j);
r = await adj({ confirm: false }); ok(r.s === 400, 'confirmation required');
r = await adj({ amount: 100000 }); ok(r.s === 400, 'oversized adjustment refused');
const before = (await A.c.call('GET', '/gamification/summary')).j.level.xp;
r = await adj({}); ok(r.s < 300, 'valid adjustment applied', r);
r = await adj({ operator: 'Somebody Else' }); ok(!JSON.stringify(r.j).includes('Somebody Else'), 'a name sent along is not believed');
const again = await adj({}); ok(again.s < 300, 'repeat with same requestId is idempotent', again.s);
const afterXp = (await A.c.call('GET', '/gamification/summary')).j.level.xp; ok(afterXp - before === 25, 'balance moved by exactly 25 once', { before, afterXp });
r = await adm.call('GET', '/admin/xp/audit'); ok(r.s === 200 && JSON.stringify(r.j).includes('Test Operator'), 'the audit trail has the name of the account', r.s);
r = await adm.call('GET', `/admin/xp/users/${A.id}`); ok(r.s === 200, 'user progression view', r.s);
r = await adm.call('GET', '/admin/xp/suspicious'); ok(r.s === 200, 'review list loads', r.s);
r = await adm.call('GET', `/admin/xp/ledger?userId=${A.id}&type=adjustment`); const adjRow = (r.j.rows ?? r.j.items ?? [])[0];
ok(adjRow && adjRow.amount === 25 && adjRow.reason, 'adjustment row shows amount and reason', adjRow);
r = await adm.call('POST', `/admin/xp/${adjRow?.id}/reverse`, { reason: 'Reversing the e2e test adjustment', confirm: true, requestId: `req-${sfx}-2` }); ok(r.s < 300, 'reversal creates a new row', r);
const end = (await A.c.call('GET', '/gamification/summary')).j.level.xp; ok(end === before, 'balance back to start; history kept', { before, end });
r = await adm.call('POST', `/admin/xp/${adjRow?.id}/reverse`, { reason: 'Reversing the e2e test adjustment', confirm: true, requestId: `req-${sfx}-3` }); ok(r.s >= 400, 'cannot reverse twice', r.s);

console.log(`engagement2 e2e: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

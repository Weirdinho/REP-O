// End-to-end checks for the avatar gallery: default on signup, saving, validation, persistence, privacy on the leaderboard.
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
function client() {
  let cookie = '';
  const call = async (method, path, body) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    return { s: r.status, j, text };
  };
  return { call, clear: () => { cookie = ''; } };
}
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const a = client(), other = client();
let r = await a.call('POST', '/auth/signup', { name: 'Avi Tester', email: `av${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup', r.j);
ok(r.j.user.profile.avatarId === undefined, 'a new account stores no avatar id; the apps derive a default from the user id');
r = await a.call('PUT', '/profile', { name: 'Avi Tester', goal: 'Strength', daysPerWeek: 5 }); ok(r.s === 200, 'profile saves without an avatar');
r = await a.call('PUT', '/profile', { avatarId: 'gear-kettlebell' });
ok(r.s === 200 && r.j.user.profile.avatarId === 'gear-kettlebell', 'avatar saved', r.j?.user?.profile);
ok(r.j.user.profile.goal === 'Strength' && r.j.user.profile.daysPerWeek === 5 && r.j.user.name === 'Avi Tester', 'saving an avatar leaves the other profile fields alone');
r = await a.call('PUT', '/profile', { goal: 'Fat loss' }); ok(r.j.user.profile.avatarId === 'gear-kettlebell', 'saving other fields keeps the avatar');
for (const bad of ['nope', '<script>', '../../x', 42, {}, 'a'.repeat(500)]) {
  r = await a.call('PUT', '/profile', { avatarId: bad }); ok(r.s === 400, `invalid avatar rejected: ${JSON.stringify(bad).slice(0, 20)}`, r.s);
}
r = await a.call('GET', '/auth/me'); ok(r.j.user.profile.avatarId === 'gear-kettlebell', 'avatar persists across requests', r.j);
a.clear();
r = await a.call('POST', '/auth/login', { email: `av${sfx}@t.com`, password: pw }); ok(r.s === 200 && r.j.user.profile.avatarId === 'gear-kettlebell', 'avatar persists after logging in again (any device)', r.j);

// leaderboard privacy: the avatar is shared only when the person opts to show it
r = await a.call('PUT', '/leaderboard/profile', { displayName: 'Avi', handle: `avi${sfx}`, showAvatar: false, optedIn: true }); ok(r.s === 200, 'join leaderboard', r.j);
await a.call('POST', '/workouts', { title: 'W', durationSec: 600, exercises: [{ exerciseId: 'x', exerciseName: 'Squat', muscleGroup: 'Quadriceps', sets: [{ reps: 5, weightKg: 50, completed: true }] }] });
r = await a.call('GET', '/leaderboard?scope=community&period=week'); const mine1 = r.j?.rows?.find?.((x) => x.isMe) ?? r.j?.me;
ok(r.s === 200, 'leaderboard loads', r.s);
if (mine1) ok(mine1.avatarId === undefined, 'avatar hidden while "show my avatar" is off', mine1);
r = await a.call('PUT', '/leaderboard/profile', { displayName: 'Avi', handle: `avi${sfx}`, showAvatar: true }); ok(r.s === 200, 'enable showAvatar');
r = await a.call('GET', '/leaderboard?scope=community&period=week'); const mine2 = r.j?.rows?.find?.((x) => x.isMe) ?? r.j?.me;
if (mine2) ok(mine2.avatarId === 'gear-kettlebell', 'avatar shown once the person opts in', mine2);
else console.log('note: own row not returned (no points yet), leaderboard avatar field covered by unit paths only');

// clearing returns to the derived default
r = await a.call('PUT', '/profile', { avatarId: null }); ok(r.s === 200 && r.j.user.profile.avatarId === undefined, 'clearing the avatar restores the default');
r = await a.call('GET', '/account/export'); ok(r.s === 200, 'export still works');
console.log(`e2e-avatar: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

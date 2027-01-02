// End-to-end checks for the exercise library additions: new exercises served, favourites, recently viewed, access rules.
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
const mk = () => { let cookie = ''; return async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { s: r.status, j };
}; };
const A = mk(), B = mk(), anon = mk();
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';

let r = await anon('GET', '/exercises'); ok(r.s === 200 && r.j.exercises.length >= 250, 'library served', r.j?.exercises?.length);
const ids = new Set(r.j.exercises.map((e) => e.id));
const NEW = ['farmers-hold', 'dead-hang', 'plate-pinch-hold', 'dumbbell-reverse-curl', 'barbell-reverse-curl', 'kettlebell-romanian-deadlift', 'band-good-morning', 'bodyweight-calf-raise', 'barbell-standing-calf-raise', 'kettlebell-calf-raise', 'dumbbell-thruster', 'kettlebell-overhead-press', 'band-overhead-press', 'band-triceps-pushdown', 'band-squat'];
ok(NEW.every((id) => ids.has(id)), 'new exercises are served', NEW.filter((i) => !ids.has(i)));
const dh = r.j.exercises.find((e) => e.id === 'dead-hang');
ok(dh && dh.poses.length >= 2 && dh.sidePoses.length >= 2 && dh.anatomy?.basis === 'curated' && dh.movementSequence.length >= 2, 'new exercise is complete with curated anatomy', dh?.anatomy);
ok(r.j.exercises.every((e) => !e.media), 'no media is served until licensed media exists');
ok(new Set(r.j.exercises.map((e) => e.name.toLowerCase())).size === r.j.exercises.length, 'no duplicate names');
ok(r.j.exercises.every((e) => e.relatedIds.every((x) => ids.has(x))), 'related ids all resolve');

r = await anon('GET', '/exercises/prefs'); ok(r.s === 401, 'prefs need sign-in', r.s);
r = await anon('PUT', '/exercises/dead-hang/favorite', { favorite: true }); ok(r.s === 401, 'favouriting needs sign-in', r.s);
r = await A('POST', '/auth/signup', { name: 'Lib A', email: `la${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup A', r.j);
r = await B('POST', '/auth/signup', { name: 'Lib B', email: `lb${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup B', r.j);

r = await A('GET', '/exercises/prefs'); ok(r.s === 200 && r.j.favorites.length === 0 && r.j.recent.length === 0, 'starts empty', r.j);
r = await A('PUT', '/exercises/dead-hang/favorite', { favorite: true }); ok(r.s === 200 && r.j.favorites[0] === 'dead-hang', 'favourite added', r.j);
r = await A('PUT', '/exercises/band-squat/favorite', {}); ok(r.j.favorites.join() === 'band-squat,dead-hang', 'newest favourite first', r.j);
r = await A('PUT', '/exercises/band-squat/favorite', { favorite: true }); ok(r.j.favorites.length === 2, 'no duplicates', r.j);
r = await A('PUT', '/exercises/nope-nope/favorite', { favorite: true }); ok(r.s === 404, 'unknown exercise refused', r.s);
r = await A('POST', '/exercises/recent', { id: 'farmers-hold' }); ok(r.s === 200 && r.j.recent[0] === 'farmers-hold', 'viewed recorded', r.j);
r = await A('POST', '/exercises/recent', { id: 'dead-hang' }); ok(r.j.recent.join() === 'dead-hang,farmers-hold', 'most recent first', r.j);
r = await A('POST', '/exercises/recent', {}); ok(r.s === 400, 'missing id refused', r.s);
r = await B('GET', '/exercises/prefs'); ok(r.j.favorites.length === 0 && r.j.recent.length === 0, "other people's lists are separate", r.j);
r = await A('PUT', '/exercises/band-squat/favorite', { favorite: false }); ok(r.j.favorites.join() === 'dead-hang', 'favourite removed', r.j);
r = await A('GET', '/exercises/prefs'); ok(r.j.favorites.join() === 'dead-hang' && r.j.recent.length === 2, 'lists persist', r.j);
console.log(`e2e-library: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

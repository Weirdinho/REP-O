// End-to-end checks for opt-in workout share links against a running server (throwaway database).
const ROOT = process.env.BASE ?? 'http://127.0.0.1:3055';
const BASE = ROOT + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
function client() {
  let cookie = '';
  const call = async (method, path, body, abs) => {
    const r = await fetch(abs ? ROOT + path : BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
    return { s: r.status, j, text, h: r.headers };
  };
  return { call };
}
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const a = client(), b = client(), anon = client();
let r = await a.call('POST', '/auth/signup', { name: 'Shary Sharer', email: `sh${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup A');
r = await b.call('POST', '/auth/signup', { name: 'Other Bo', email: `sb${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup B');
const ex = (await a.call('GET', '/exercises')).j.exercises[0];
r = await a.call('POST', '/workouts', { title: 'Leg Day <b>X</b>', notes: 'PRIVATE-NOTE-XYZ', durationSec: 1800, exercises: [{ exerciseId: ex.id, exerciseName: ex.name, muscleGroup: ex.muscleGroup, sets: [{ reps: 8, weightKg: 62.5, completed: true }] }] });
const id = r.j.session.id;
await a.call('PUT', `/workouts/${id}/feedback`, { effort: 4, note: 'PRIVATE-FEEDBACK-ABC' });

r = await anon.call('POST', `/workouts/${id}/share`, {}); ok(r.s === 401, 'share needs sign-in');
r = await b.call('POST', `/workouts/${id}/share`, {}); ok(r.s === 404, 'cannot share someone else\'s workout', r.s);
r = await a.call('GET', `/workouts/${id}/share`); ok(r.j.shared === false, 'not shared yet');
r = await a.call('POST', `/workouts/${id}/share`, {}); ok(r.s === 201 && /\/api\/share\/workout\/[\w-]{30,}$/.test(r.j.path), 'link created', r.j);
const path1 = r.j.path;
r = await anon.call('GET', path1, null, true);
ok(r.s === 200 && /Leg Day &lt;b&gt;X&lt;\/b&gt;/.test(r.text) && /62\.5 kg × 8/.test(r.text), 'public page shows the workout, escaped', r.text.slice(0, 200));
ok(!/PRIVATE-NOTE|PRIVATE-FEEDBACK|Shary|@t\.com|usr-/.test(r.text), 'no notes, feedback, name, email or id on the page');
ok(/noindex/.test(r.h.get('x-robots-tag') ?? '') && /no-store/.test(r.h.get('cache-control') ?? ''), 'noindex and no-store headers');
r = await a.call('POST', `/workouts/${id}/share`, { showName: true }); const path2 = r.j.path;
ok(path2 !== path1, 'new link replaces the old one');
r = await anon.call('GET', path1, null, true); ok(r.s === 404, 'old link stops working', r.s);
r = await anon.call('GET', path2, null, true); ok(r.s === 200 && /Shary ·/.test(r.text) && !/Sharer/.test(r.text), 'first name only, only when chosen');
r = await anon.call('GET', '/api/share/workout/nonsense', null, true); ok(r.s === 404, 'bad token 404');
r = await b.call('DELETE', `/workouts/${id}/share`); ok(r.s === 204, 'B revoke is a no-op');
r = await anon.call('GET', path2, null, true); ok(r.s === 200, 'still live after B\'s attempt');
r = await a.call('DELETE', `/workouts/${id}/share`); ok(r.s === 204, 'owner revokes');
r = await anon.call('GET', path2, null, true); ok(r.s === 404, 'revoked link 404');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

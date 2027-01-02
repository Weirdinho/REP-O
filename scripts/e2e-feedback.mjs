// End-to-end checks for post-workout feedback and the weekly review against a running server.
// Usage: BASE=http://127.0.0.1:3055 node scripts/e2e-feedback.mjs   (needs a throwaway database)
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
  return { call };
}
const sfx = Date.now().toString().slice(-7);
const a = client(), b = client(), anon = client();
const pw = 'Kestrel7Lift';
let r = await a.call('POST', '/auth/signup', { name: 'Fee Dback', email: `fee${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup A', r.j);
r = await b.call('POST', '/auth/signup', { name: 'Other Bo', email: `bo${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup B');
r = await a.call('GET', '/exercises'); const ex = r.j.exercises[0];
r = await a.call('POST', '/workouts', { title: 'Feedback day', durationSec: 1200, exercises: [{ exerciseId: ex.id, exerciseName: ex.name, muscleGroup: ex.muscleGroup, sets: [{ reps: 8, weightKg: 40, completed: true }] }] });
ok(r.s === 201, 'workout saved', r.j);
const id = r.j.session.id;

r = await anon.call('PUT', `/workouts/${id}/feedback`, { effort: 3 }); ok(r.s === 401, 'feedback needs sign-in', r.s);
r = await a.call('PUT', `/workouts/${id}/feedback`, { effort: 9 }); ok(r.s === 400, 'effort out of range rejected', r.s);
r = await a.call('PUT', `/workouts/${id}/feedback`, { effort: 3, painAreas: ['Left pinky toe'] }); ok(r.s === 400, 'unknown pain area rejected', r.s);
r = await b.call('PUT', `/workouts/${id}/feedback`, { effort: 3 }); ok(r.s === 404, 'cannot give feedback on someone else\'s workout', r.s);
r = await a.call('PUT', '/workouts/nope/feedback', { effort: 3 }); ok(r.s === 404, 'unknown workout 404', r.s);
r = await a.call('GET', `/workouts/${id}/feedback`); ok(r.s === 200 && r.j.feedback === null, 'no feedback yet', r.j);
r = await a.call('PUT', `/workouts/${id}/feedback`, { effort: 4, painAreas: ['Knee'], note: 'felt strong' }); ok(r.s === 200 && r.j.feedback.effort === 4, 'feedback saved', r.j);
r = await a.call('PUT', `/workouts/${id}/feedback`, { effort: 2, painAreas: [], note: '' }); ok(r.s === 200 && r.j.feedback.effort === 2, 'feedback updated (upsert)');
r = await a.call('GET', `/workouts/${id}/feedback`); ok(r.j.feedback.effort === 2 && r.j.feedback.painAreas.length === 0, 'update persisted', r.j);
r = await b.call('GET', `/workouts/${id}/feedback`); ok(r.s === 404 || r.j?.feedback == null, 'B cannot read A\'s feedback', r.s);

r = await a.call('GET', '/training/weekly-review?week=current');
ok(r.s === 200 && r.j.review.consistency.workouts === 1 && r.j.review.feedback.responses === 1 && r.j.plan === 'free', 'review counts this week\'s workout and feedback', r.j);
ok(r.j.text === undefined && !r.text.includes('felt strong'), 'no private note or raw text in the review response');
ok(r.j.proLocked.includes('ai_explanation'), 'AI wording is locked for free');
r = await a.call('GET', '/training/weekly-review?week=current&explain=true'); ok(r.s === 200 && r.j.explanation == null, 'free user cannot get AI wording', r.j?.explanationSource);
r = await a.call('GET', '/training/weekly-review?week=2999-01-01'); ok(r.s === 400, 'future week rejected', r.s);
r = await a.call('GET', '/training/weekly-review?week=banana'); ok(r.s === 400, 'bad week rejected', r.s);
r = await a.call('GET', '/training/weekly-review?week=last'); ok(r.s === 200 && r.j.review.hasData === false, 'last week empty, no invented data', r.j?.review?.hasData);
r = await anon.call('GET', '/training/weekly-review'); ok(r.s === 401, 'review needs sign-in', r.s);

r = await a.call('GET', '/account/export?format=json'); ok(r.s === 200 && /workoutFeedback/.test(r.text), 'export includes feedback');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

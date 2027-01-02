// End-to-end checks for the adaptive calorie target: not enough data, a suggestion from real logs, explicit apply/snooze/undo, safeguards.
const BASE = (process.env.BASE ?? 'http://127.0.0.1:3055') + '/api';
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL', m, extra !== undefined ? JSON.stringify(extra).slice(0, 500) : ''); } };
const mk = () => { let cookie = ''; return async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { s: r.status, j };
}; };
const A = mk(), B = mk(), anon = mk();
const sfx = Date.now().toString().slice(-7), pw = 'Kestrel7Lift';
const ymd = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);

let r = await anon('GET', '/nutrition/adaptive'); ok(r.s === 401, 'needs sign-in', r.s);
r = await A('POST', '/auth/signup', { name: 'Adapt A', email: `aa${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup A', r.j);
r = await B('POST', '/auth/signup', { name: 'Adapt B', email: `ab${sfx}@t.com`, password: pw, confirmPassword: pw }); ok(r.s === 201, 'signup B');

r = await A('GET', '/nutrition/adaptive'); ok(r.s === 200 && r.j.hasGoals === false, 'no goals yet -> says so', r.j);
r = await A('POST', '/nutrition/adaptive/apply', { newTarget: 2000 }); ok(r.s === 404, 'cannot apply without goals', r.s);

r = await A('PUT', '/nutrition/goals', { sex: 'male', age: 30, heightCm: 180, weightKg: 80, activity: 'moderate', objective: 'lose' }); ok(r.s === 200, 'goals saved', r.j);
const start = r.j.goals.calorieTarget;
r = await A('GET', '/nutrition/adaptive');
ok(r.j.hasGoals && r.j.analysis.status === 'insufficient_data' && r.j.analysis.missing.length >= 1 && r.j.analysis.suggestion === null, 'not enough data -> nothing suggested, says what is missing', r.j.analysis);
ok(r.j.target.calories === start && /estimate|not medical advice/i.test(r.j.analysis.disclaimer), 'target shown with estimate wording');

// 8 weigh-ins over 21 days (flat at ~80 kg) and food logged on 16 of the last 21 days at roughly the current target.
const backs = [20, 17, 14, 11, 8, 5, 2, 0];
for (let i = 0; i < 8; i++) { r = await A('POST', '/progress/measurement', { date: ymd(backs[i]), weightKg: 80 + (i % 2 ? 0.1 : -0.1) }); if (r.s >= 300) ok(false, 'weigh-in saved', r.j); }
const foods = (await A('GET', '/nutrition/foods?q=rice')).j.foods; const food = foods[0];
const grams = Math.round((start / food.per100g.kcal) * 100);
let logged = 0;
for (let back = 0; back < 21 && logged < 16; back++) {
  r = await A('POST', '/nutrition/log', { date: ymd(back), meal: 'lunch', foodId: food.id, servingGrams: grams, quantity: 1, servingLabel: `${grams} g` });
  if (r.s === 201) logged++; else { ok(false, 'food logged', r.j); break; }
}
ok(logged === 16, '16 days logged');
r = await A('GET', '/nutrition/adaptive'); const a = r.j.analysis;
ok(a.status === 'suggest' && a.suggestion && a.suggestion.change < 0 && a.suggestion.change >= -100, 'stalled weight on a deficit -> small step down suggested', a);
ok(a.explanation.join(' ').includes('Nothing changes unless you accept') && ['low', 'medium', 'high'].includes(a.confidence), 'explanation and confidence shown');
ok(r.j.target.calories === start, 'target has NOT changed by itself');
r = await A('GET', '/nutrition/goals'); ok(r.j.goals.calorieTarget === start, 'saved goals untouched until accepted');
const newT = a.suggestion.newTarget;

for (const bad of ['abc', null, 1.5, 99999, [], {}]) { r = await A('POST', '/nutrition/adaptive/apply', { newTarget: bad }); ok(r.s === 400, 'bad newTarget '+JSON.stringify(bad)+' -> 400', r.s); }
r = await A('POST', '/nutrition/adaptive/apply', {}); ok(r.s === 400, 'missing newTarget -> 400', r.s);
r = await A('POST', '/nutrition/adaptive/apply', { newTarget: newT + 50 }); ok(r.s === 409, 'a stale or tampered number is refused', r.s);
r = await B('POST', '/nutrition/adaptive/apply', { newTarget: newT }); ok(r.s === 404, "another person's apply does nothing", r.s);
r = await A('POST', '/nutrition/adaptive/apply', { newTarget: newT }); ok(r.s === 200 && r.j.target.calories === newT && r.j.history[0].kind === 'accepted' && r.j.history[0].from === start, 'accepted suggestion applied and logged', r.j.target);
ok(r.j.target.proteinG > 0 && r.j.target.carbsG >= 0 && r.j.analysis.status === 'steady' && r.j.analysis.nextChangeOn, 'macros recomputed; pause before the next change', r.j.analysis);
r = await A('POST', '/nutrition/adaptive/apply', { newTarget: newT - 100 }); ok(r.s === 409, 'cannot chain changes during the pause', r.s);
r = await A('POST', '/nutrition/adaptive/undo'); ok(r.s === 200 && r.j.target.calories === start && r.j.history[0].kind === 'undo', 'undo restores the previous target', r.j.target);
r = await A('POST', '/nutrition/adaptive/undo'); ok(r.s === 409, 'nothing left to undo', r.s);

// Manual override: own targets switch adaptive suggestions off.
r = await A('PUT', '/nutrition/goals', { sex: 'male', age: 30, heightCm: 180, weightKg: 80, activity: 'moderate', objective: 'lose', manual: { calorieTarget: 2000, proteinG: 150, carbsG: 200, fatG: 60 } });
ok(r.s === 200 && r.j.goals.manual === true, 'manual targets saved');
r = await A('GET', '/nutrition/adaptive'); ok(r.j.analysis.status === 'manual' && r.j.analysis.suggestion === null && r.j.target.calories === 2000, 'manual targets are respected', r.j.analysis.status);

// Under 18 get no suggestions.
r = await B('PUT', '/nutrition/goals', { sex: 'female', age: 16, heightCm: 165, weightKg: 55, activity: 'light', objective: 'maintain' }); ok(r.s === 200, 'B goals');
r = await B('GET', '/nutrition/adaptive'); ok(r.j.analysis.status === 'not_eligible' && r.j.analysis.suggestion === null, 'under 18: no automatic adjustments', r.j.analysis.status);
r = await B('POST', '/nutrition/adaptive/snooze'); ok(r.s === 200, 'snooze accepted');
console.log(`e2e-adaptive: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

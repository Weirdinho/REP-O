/**
 * Making a workout by hand, and every number box on the way: three sets with their own repetitions and weights, clearing, zero, decimals,
 * switching between exercises, leaving and coming back, saving, editing, starting and finishing. Run as described in scripts/ui/README.md.
 */
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const B = process.env.BASE || 'http://127.0.0.1:3000', H = { 'Content-Type': 'application/json', 'X-Requested-With': 'REPWISE-App' };
let bad = 0; const ok = (c, m, x) => { if (!c) { bad++; process.exitCode = 1; } console.log(c ? 'ok  ' : 'FAIL', m, c || x === undefined ? '' : JSON.stringify(x)); };
const b = await chromium.launch(); let n = 0;
const SHOTS = process.env.SHOTS;

for (const [view, opts] of Object.entries({ phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, small: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }, desktop: { viewport: { width: 1280, height: 900 } } })) {
  const lb = view === 'small', u = lb ? 'lb' : 'kg';
  const c = await b.newContext({ ...opts, serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(9000);
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await c.request.post(`${B}/api/auth/signup`, { headers: H, data: { name: 'Ada Obi', email: `manual${Date.now()}${n++}@t.com`, password: 'Kestrel7Lift', confirmPassword: 'Kestrel7Lift' } });
  await c.request.put(`${B}/api/profile`, { headers: H, data: { experience: 'Intermediate', goal: 'Strength', location: 'Gym', daysPerWeek: 3, onboardingCompleted: true, units: { weight: u, length: lb ? 'in' : 'cm' } } });
  const api = async (path, o = {}) => { const r = await c.request.fetch(B + path, { headers: H, ...o }); return { status: r.status(), ...(await r.json().catch(() => ({}))) }; };
  const quiet = async () => { await p.getByTestId('floating-coach').waitFor(); await p.waitForTimeout(900); for (let i = 0; i < 3; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } };
  const workouts = async () => { await p.goto(`${B}/app`); await quiet(); await p.getByRole('button', { name: 'Workouts' }).locator('visible=true').first().click(); await p.getByRole('radiogroup', { name: 'New plan type' }).waitFor(); };
  const shot = async (name) => SHOTS && p.screenshot({ path: `${SHOTS}/manual-${view}-${name}.png`, fullPage: true });
  const fits = async (m) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${view}: ${m} fits the width`);
  const w = (i) => p.getByLabel(`Set ${i} weight in ${u}`, { exact: true }), r = (i) => p.getByLabel(`Set ${i} reps`, { exact: true });
  const val = (f) => f.inputValue(), vals = async () => { const out = []; for (let i = 1; await r(i).count(); i++) out.push([await val(w(i)), await val(r(i))]); return out; };
  const erase = async (f) => { const seen = []; await f.click(); await p.keyboard.press('End'); for (let i = (await val(f)).length; i > 0; i--) { await p.keyboard.press('Backspace'); seen.push(await val(f)); } return seen; };
  const press = (label) => p.getByRole('button', { name: label, exact: true }).click();
  const choose = async (names) => { const d = p.getByRole('dialog', { name: 'Add exercises' }); for (const x of names) { await d.getByLabel('Search exercises').fill(x); await d.getByRole('button', { name: new RegExp(`^${x}`) }).first().click(); } await d.getByRole('button', { name: new RegExp(`^Add ${names.length} `) }).click(); };

  // ---- build
  await workouts(); await p.getByRole('radio', { name: 'My own', exact: true }).click(); await p.getByRole('button', { name: 'Choose exercises' }).click();
  await choose(['Barbell Bench Press', 'Standing Dumbbell Curl', 'Diamond Push-Up']);
  ok(JSON.stringify((await vals()).flat().filter(Boolean)) === '[]', `${view}: a new exercise starts with empty boxes, not with 1`, await vals());
  for (const k of ['5', '2', '1']) await p.getByRole('radio', { name: `${k} ${k === '1' ? 'set' : 'sets'}`, exact: true }).click();
  await p.getByRole('radio', { name: '3 sets', exact: true }).click();
  ok((await vals()).length === 3 && await p.getByRole('radio', { name: '3 sets', exact: true }).getAttribute('aria-checked') === 'true', `${view}: one tap on 3 gives three sets`);
  await press('10 reps, all sets'); ok(JSON.stringify((await vals()).map((x) => x[1])) === '["10","10","10"]', `${view}: a preset fills the reps of every set`);
  ok(await p.evaluate(() => document.activeElement?.tagName !== 'INPUT'), `${view}: the quick buttons do not open a keyboard`);
  const step = lb ? '5 lb' : '2.5 kg';
  await press(`Set 1 weight in ${u}: ${step} more`); ok(await val(w(1)) === (lb ? '45' : '20'), `${view}: + on an empty barbell weight starts at the empty bar`, await val(w(1)));
  await press(`Set 1 weight in ${u}: ${step} more`); ok(await val(w(1)) === (lb ? '50' : '22.5'), `${view}: + adds one step`, await val(w(1)));
  await w(1).fill('60'); await w(2).fill(lb ? '62.5' : '62,5'); await w(3).fill('65'); await r(2).fill('8'); await r(3).fill('6'); await p.keyboard.press('Tab');
  const want = [['60', '10'], ['62.5', '8'], ['65', '6']]; ok(JSON.stringify(await vals()) === JSON.stringify(want), `${view}: every set has its own reps and weight, decimals too`, await vals());
  await shot('editor'); await fits('the editor');
  // clearing
  const a = await erase(r(1)); await p.keyboard.press('Tab'); ok(a.at(-1) === '' && await val(r(1)) === '', `${view}: cleared reps stay empty`, [a, await val(r(1))]);
  await w(1).fill('100'); const z = await erase(w(1)); await p.keyboard.press('Tab'); ok(z.at(-1) === '' && await val(w(1)) === '', `${view}: a cleared weight stays empty`, [z, await val(w(1))]);
  ok(JSON.stringify((await vals()).slice(1)) === JSON.stringify(want.slice(1)), `${view}: clearing one box leaves the others alone`, await vals());
  await w(1).fill('0'); await p.keyboard.press('Tab'); ok(await val(w(1)) === '0', `${view}: 0 is kept as a weight`);
  await r(1).fill('12'); await p.keyboard.press('Tab');
  await p.getByRole('radio', { name: '1 set', exact: true }).click(); await p.getByRole('radio', { name: '3 sets', exact: true }).click();
  const mine = [['0', '12'], ['62.5', '8'], ['65', '6']]; ok(JSON.stringify(await vals()) === JSON.stringify(mine), `${view}: going to 1 set and back to 3 brings the numbers back`, await vals());
  // other exercises
  await p.getByRole('button', { name: /^Next: Standing Dumbbell/ }).click(); ok((await vals()).flat().every((x) => x === ''), `${view}: the next exercise has its own empty boxes`, await vals());
  await p.getByRole('radio', { name: '3 sets', exact: true }).click(); await press('12 reps, all sets'); await r(3).fill('9');
  await p.getByRole('button', { name: /3\. Diamond Push-Up/ }).click(); ok(await w(1).count() === 0 && await p.getByRole('button', { name: 'Add weight' }).isVisible(), `${view}: a bodyweight exercise does not ask for a weight`);
  await p.getByRole('button', { name: /1\. Barbell Bench Press/ }).click(); ok(JSON.stringify(await vals()) === JSON.stringify(mine), `${view}: switching between exercises changes nothing`, await vals());
  await r(2).fill('0'); await p.getByRole('button', { name: 'Save workout' }).click(); ok(await p.getByRole('alert').filter({ hasText: /set 2: use at least 1 rep/ }).isVisible(), `${view}: 0 reps is explained, not changed to 1`); await r(2).fill('8');

  // ---- leave without saving, reload, come back
  await p.getByRole('button', { name: /^(Home|Today)/ }).locator('visible=true').first().click(); await p.waitForTimeout(300); await workouts();
  ok(await p.getByText('Your unfinished workout is back.').isVisible() && JSON.stringify(await vals()) === JSON.stringify(mine), `${view}: leaving and reloading keeps the unfinished workout`, await vals());
  await p.getByLabel('Name', { exact: true }).fill('Arms and bench'); await p.getByRole('button', { name: 'Save workout' }).click(); await p.getByRole('button', { name: 'Edit Arms and bench' }).waitFor();
  const saved = (await api('/api/plans')).plans[0], kg = (x) => (lb ? Math.round(x * 0.45359237 * 100) / 100 : x);
  ok(saved.exercises[0].sets === 3 && saved.exercises[0].reps === '12, 8, 6' && JSON.stringify(saved.exercises[0].setTargets) === JSON.stringify([{ reps: 12, weightKg: 0 }, { reps: 8, weightKg: kg(62.5) }, { reps: 6, weightKg: kg(65) }]), `${view}: the plan is stored with three separate sets`, saved.exercises[0]);
  ok(saved.exercises[1].reps === '12, 12, 9' && saved.exercises[1].setTargets.every((t) => !('weightKg' in t)), `${view}: an empty weight is stored as empty`, saved.exercises[1]); ok(saved.exercises[2].setTargets === undefined && /-/.test(saved.exercises[2].reps), `${view}: an exercise that was not touched keeps its range`, saved.exercises[2]);
  await shot('saved'); await fits('the saved plan');

  // ---- reopen and edit
  await workouts(); await p.getByRole('button', { name: 'Edit Arms and bench' }).click(); ok(JSON.stringify(await vals()) === JSON.stringify(mine), `${view}: editing opens with the saved numbers`, await vals());
  await w(3).fill('67.5'); await erase(r(1)); await p.keyboard.press('Tab'); await p.getByRole('button', { name: 'Save changes' }).click(); await p.getByText('Changes saved.').waitFor();
  await workouts(); await p.getByRole('button', { name: 'Edit Arms and bench' }).click(); ok(JSON.stringify(await vals()) === JSON.stringify([['0', ''], ['62.5', '8'], ['67.5', '6']]), `${view}: a cleared box is still empty after saving and reopening`, await vals());
  await r(1).fill('11'); await p.getByRole('button', { name: 'Cancel editing' }).click(); await p.getByRole('button', { name: 'Edit Arms and bench' }).click(); ok(await val(r(1)) === '', `${view}: Cancel leaves the plan as it was`); await r(1).fill('12'); await p.getByRole('button', { name: 'Save changes' }).click(); await p.getByText('Changes saved.').last().waitFor();

  // ---- do it
  await p.getByRole('button', { name: 'Start', exact: true }).first().click(); await p.getByRole('button', { name: 'Mark set 1 complete' }).waitFor();
  const R = (i) => p.getByLabel(`Set ${i} repetitions`, { exact: true }), log = async () => { const out = []; for (let i = 1; await R(i).count(); i++) out.push([await val(w(i)), await val(R(i))]); return out; };
  const go = [['0', '12'], ['62.5', '8'], ['67.5', '6']]; ok(JSON.stringify(await log()) === JSON.stringify(go), `${view}: the workout opens with three sets and the planned numbers`, await log()); await shot('workout'); await fits('the workout');
  const e1 = await erase(w(2)), e2 = await erase(R(2)); await p.keyboard.press('Tab'); ok(e1.at(-1) === '' && e2.at(-1) === '' && await val(w(2)) === '' && await val(R(2)) === '', `${view}: clearing weight and reps in a workout stays empty`, [e1, e2]);
  await p.getByRole('button', { name: 'Mark set 2 complete' }).click(); ok(await p.getByRole('alert').filter({ hasText: /Enter your reps first/ }).isVisible() && await p.getByRole('button', { name: 'Mark set 2 complete' }).isVisible(), `${view}: an empty set is not ticked`);
  await R(2).fill('7'); await p.getByRole('button', { name: 'Mark set 2 complete' }).click(); await p.getByRole('button', { name: 'No weight (0)' }).click(); ok(await val(w(2)) === '0', `${view}: no weight is one tap`); await w(2).fill('61.25'); await p.keyboard.press('Tab');
  await p.getByRole('button', { name: 'Next exercise' }).click(); ok(JSON.stringify(await log()) === JSON.stringify([['', '12'], ['', '12'], ['', '9']]), `${view}: a dumbbell weight that is not known is empty, not 0 or 1`, await log());
  await p.getByRole('button', { name: 'Previous exercise' }).click(); ok(JSON.stringify(await log()) === JSON.stringify([['0', '12'], ['61.25', '7'], ['67.5', '6']]), `${view}: switching exercises in a workout keeps the numbers`, await log());
  for (const i of [1, 2, 3]) await p.getByRole('button', { name: `Mark set ${i} complete` }).click();
  await p.getByRole('radio', { name: '4 sets', exact: true }).click(); ok((await log()).length === 4 && await p.getByRole('radio', { name: '2 sets', exact: true }).isDisabled(), `${view}: a set can be added, and finished sets cannot be taken away`); await p.getByRole('radio', { name: '3 sets', exact: true }).click();
  await p.getByRole('button', { name: 'Add RPE' }).click(); await p.getByLabel('Set 1 RPE, 1 to 10').fill('0'); await p.keyboard.press('Tab'); ok(await val(p.getByLabel('Set 1 RPE, 1 to 10')) === '', `${view}: RPE 0 does not become 1`);
  await p.getByRole('button', { name: 'Finish' }).click(); await p.getByRole('button', { name: 'Finish now' }).click(); await p.getByText('Workout complete', { exact: true }).waitFor();
  const s = (await api('/api/workouts')).sessions?.[0]; ok(s && JSON.stringify(s.exercises[0].sets.map((x) => [x.weightKg, x.reps, x.completed])) === JSON.stringify([[0, 12, true], [kg(61.25), 7, true], [kg(67.5), 6, true]]), `${view}: history has exactly what was entered`, s?.exercises?.[0]?.sets);

  // ---- last time
  await workouts(); await p.getByRole('radio', { name: 'My own', exact: true }).click(); await p.getByRole('button', { name: 'Choose exercises' }).click(); await choose(['Barbell Bench Press']);
  await p.getByRole('button', { name: /^Use last time/ }).click(); ok(JSON.stringify((await vals()).map((x) => x[1])) === '["12","7","6"]', `${view}: last time's sets are filled in with one tap`, await vals());
  await p.getByRole('button', { name: 'Start over' }).count(); await p.getByRole('button', { name: 'Remove Barbell Bench Press' }).click();

  // ---- the builder's result
  await p.getByRole('radio', { name: 'Build for me', exact: true }).click(); await p.getByRole('button', { name: 'Build my workout' }).click(); const first = p.getByRole('button', { name: /^Change sets, reps and weight of/ }).first(); await first.click();
  await p.getByRole('radio', { name: '3 sets', exact: true }).first().click(); await r(1).fill('12'); const g = await erase(r(1)); await p.keyboard.press('Tab'); ok(g.at(-1) === '' && await val(r(1)) === '' && await r(3).count() === 1, `${view}: the same boxes in a generated workout`, g); await shot('generated'); await fits('a generated workout');
  // ---- circuits use the same boxes
  await p.getByRole('radio', { name: 'Circuit', exact: true }).click(); const box = (name) => p.getByLabel(name, { exact: true }), one = async (x) => { await p.getByRole('button', { name: 'Add exercise', exact: true }).click(); const d = p.getByRole('dialog', { name: 'Add exercise' }); await d.getByLabel('Search exercises').fill(x); await d.getByRole('button', { name: new RegExp(`^${x}`) }).first().click(); };
  await one('Diamond Push-Up'); await one('Barbell Bench Press'); await p.getByLabel('Circuit name').fill('Quick circuit'); const o = await erase(box('Rounds')); await p.keyboard.press('Tab'); ok(o.at(-1) === '' && await val(box('Rounds')) === '', `${view}: circuit rounds can be cleared`, o);
  await p.getByRole('button', { name: 'Save circuit' }).click(); ok(await p.getByRole('alert').filter({ hasText: /Rounds must be/ }).isVisible(), `${view}: and are asked for, not set to 1`); await box('Rounds').fill('2'); await box('Rest between exercises in seconds').fill('0'); await erase(box('Reps for Diamond Push-Up')); await p.keyboard.press('Tab'); ok(await val(box('Reps for Diamond Push-Up')) === '', `${view}: circuit reps can be cleared`); await box('Reps for Diamond Push-Up').fill('14'); await box(`Weight for Barbell Bench Press in ${u}`).fill('42.5'); await shot('circuit'); await fits('the circuit builder');
  await p.getByRole('button', { name: 'Save circuit' }).click(); await p.getByText('Circuit saved to your library.').waitFor(); const q = (await api('/api/plans')).plans.find((x) => x.kind === 'circuit'); ok(q.circuit.rounds === 2 && q.circuit.restBetweenExercisesSec === 0 && q.exercises[0].reps === '14' && q.exercises[1].suggestedWeightKg === kg(42.5), `${view}: the circuit is stored as entered`, q);
  await p.getByRole('button', { name: 'Start', exact: true }).first().click(); await p.getByRole('button', { name: 'Start circuit' }).click(); await erase(box('Reps done')); await p.getByRole('button', { name: 'Done', exact: true }).click(); ok(await p.getByRole('alert').filter({ hasText: /how many reps/ }).isVisible(), `${view}: empty reps in a circuit are asked for, not counted as 0`); await shot('circuit-run'); await fits('a running circuit'); await box('Reps done').fill('13'); await p.getByRole('button', { name: 'Done', exact: true }).click(); ok(await p.getByText(/Exercise 2 of 2/).isVisible(), `${view}: and then it goes on`);
  ok(errors.length === 0, `${view}: no errors in the page`, errors); await c.close();
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK');

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test, { after } from 'node:test';
import mongoose from 'mongoose';

const uri = process.env.TEST_MONGODB_URI, skip = !uri;
if (uri) await mongoose.connect(uri);
const { WorkoutPlanModel } = await import('../models/index.ts');
const { planLimits } = await import('./entitlements.ts');
const { addPlans, addStarterPlan } = await import('./savedPlans.ts');
after(async () => { if (uri) { await WorkoutPlanModel.deleteMany({ userId: /^sp-/ }); await mongoose.disconnect(); } });

const LIMIT = planLimits.savedPlans;
const doc = (title: string) => ({ title, exercises: [{ exerciseId: 'barbell-bench-press', exerciseName: 'Barbell Bench Press', targetMuscles: [], sets: 3, reps: '8-12', restSec: 90 }] }) as never;
const person = (planTier: 'free' | 'pro') => ({ id: `sp-${planTier}-${Math.random().toString(36).slice(2)}`, planTier });
const stored = (id: string) => WorkoutPlanModel.countDocuments({ userId: id });
const refused = (e: any) => e.status === 403 && e.extra?.gate === 'saved_plans' && e.extra.upgradeRequired === true;

test('Free saves five, not six; deleting one frees its place; Pro has no limit', { skip }, async () => {
  assert.equal(LIMIT, 5);
  const free = person('free'), pro = person('pro');
  for (let i = 1; i <= LIMIT; i++) assert.equal((await addPlans(free, [doc(`P${i}`)])).length, 1, `plan ${i}`);
  await assert.rejects(addPlans(free, [doc('P6')]), refused); assert.equal(await stored(free.id), LIMIT);
  await WorkoutPlanModel.deleteOne({ userId: free.id }); await addPlans(free, [doc('again')]); await assert.rejects(addPlans(free, [doc('P6')]), refused); assert.equal(await stored(free.id), LIMIT);
  for (let i = 0; i < LIMIT * 3; i++) await addPlans(pro, [doc(`P${i}`)]); assert.equal(await stored(pro.id), LIMIT * 3);
});

test('a split is saved whole or not at all', { skip }, async () => {
  const free = person('free'); await addPlans(free, [doc('a'), doc('b'), doc('c')]);
  await assert.rejects(addPlans(free, [doc('d'), doc('e'), doc('f')]), (e: any) => refused(e) && /2 of 5 left/.test(e.message)); assert.equal(await stored(free.id), 3);
  assert.equal((await addPlans(free, [doc('d'), doc('e')])).length, 2); assert.equal(await stored(free.id), LIMIT);
});

test('plans from before the limit applied are kept, and nothing can be added until there is room', { skip }, async () => {
  const was = person('pro'); for (let i = 0; i < 8; i++) await addPlans(was, [doc(`P${i}`)]);
  const now = { ...was, planTier: 'free' as const }; await assert.rejects(addPlans(now, [doc('one more')]), (e: any) => refused(e) && /You keep all 8/.test(e.message)); assert.equal(await stored(was.id), 8);
  await WorkoutPlanModel.deleteMany({ userId: was.id, title: { $in: ['P0', 'P1', 'P2', 'P3'] } }); await addPlans(now, [doc('room again')]); assert.equal(await stored(was.id), LIMIT);
});

test('many requests at the same moment fill exactly the free places', { skip }, async () => {
  const free = person('free'), r = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => addPlans(free, [doc(`R${i}`)])));
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, LIMIT); assert.ok(r.every((x) => x.status === 'fulfilled' || refused(x.reason))); assert.equal(await stored(free.id), LIMIT);
});

test('finishing the setup twice makes one starter plan', { skip }, async () => {
  const free = person('free'); await Promise.all(Array.from({ length: 10 }, () => addStarterPlan(free, doc('Starter')))); assert.equal(await stored(free.id), 1);
});

test('two copies of the server together never pass the limit', { skip }, async () => {
  const free = person('free'), url = new URL('.', import.meta.url).href;
  const code = `import mongoose from 'mongoose'; await mongoose.connect(process.env.U); const { addPlans } = await import('${url}savedPlans.ts'); const at = Number(process.env.AT); while (Date.now() < at); const r = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => addPlans({ id: process.env.ID, planTier: 'free' }, [{ title: 'X' + i, exercises: [{ exerciseId: 'barbell-bench-press', exerciseName: 'B', targetMuscles: [], sets: 3, reps: '8', restSec: 90 }] }]))); console.log(r.filter((x) => x.status === 'fulfilled').length); await mongoose.disconnect();`;
  const at = String(Date.now() + 4000), run = () => new Promise<number>((done, fail) => { const p = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, U: uri, ID: free.id, AT: at } }); let out = '', err = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d)); p.on('close', (c) => (c ? fail(new Error(err)) : done(Number(out.trim())))); });
  const [a, b] = await Promise.all([run(), run()]);
  const n = await stored(free.id); assert.ok(n <= LIMIT && n > 0, `${n} stored`); assert.equal(a + b, n, 'everything reported as saved is there');
});

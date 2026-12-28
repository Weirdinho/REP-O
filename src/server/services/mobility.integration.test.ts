/** Mobility and step rules against a real database. Skipped unless TEST_MONGODB_URI is set (name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { MobilitySessionModel, NotificationPrefModel, StepDayModel, UserProgressModel, XpEventModel } from '../models/index.ts';
import { loadMobilityDays, loadNutritionIndex, loadStepDays } from './activity.ts';
import { finishSession, logManual, setStepConsent, startSession, stepStatus, syncSteps } from './mobility.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const U = `usr-mo${Math.random().toString(36).slice(2, 7)}`;
const ago = (id: string, sec: number) => MobilitySessionModel.updateOne({ _id: id }, { $set: { startedAt: new Date(Date.now() - sec * 1000) } });

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  await NotificationPrefModel.updateOne({ _id: U }, { $set: { timezone: 'UTC' } }, { upsert: true });
});
after(async () => {
  if (skip) return;
  await Promise.all([MobilitySessionModel.deleteMany({ userId: U }), StepDayModel.deleteMany({ userId: U }), UserProgressModel.deleteMany({ _id: U }), XpEventModel.deleteMany({ userId: U }), NotificationPrefModel.deleteMany({ _id: U })]);
  await mongoose.disconnect();
});

test('a routine finished too fast is saved but not counted', { skip }, async () => {
  await assert.rejects(startSession(U, 'nope'), /listed routines/);
  const s = await startSession(U, 'quick-reset');
  const out = await finishSession(U, s.id, 6);
  assert.equal(out.counted, false);
  assert.equal(out.xp, 0);
  assert.equal((await loadMobilityDays(U)).length, 0);
});

test('a routine that really ran is counted once, with XP, and shows in the index', { skip }, async () => {
  const s = await startSession(U, 'quick-reset');
  await ago(s.id, s.plannedSec + 5);
  const out = await finishSession(U, s.id, 6);
  assert.equal(out.counted, true);
  assert.ok(out.xp > 0);
  assert.ok(out.session.durationSec <= s.plannedSec, 'credit never exceeds the planned time');
  const idx = await loadNutritionIndex(U);
  assert.equal(idx.mobility?.length, 1);
  assert.equal(idx.mobility?.[0].sessions, 1);
  await assert.rejects(finishSession(U, s.id, 6), /not running/, 'cannot finish twice');
});

test('only two sessions a day count', { skip }, async () => {
  for (let i = 0; i < 2; i++) {
    const s = await startSession(U, 'full-flow');
    await ago(s.id, s.plannedSec + 5);
    await finishSession(U, s.id, 10);
  }
  const days = await loadMobilityDays(U);
  assert.equal(days.reduce((n, d) => n + d.sessions, 0), 2);
});

test('typed-in sessions are kept but never counted', { skip }, async () => {
  const before = await loadMobilityDays(U);
  const out = await logManual(U, { routineId: 'custom', minutes: 40 });
  assert.equal(out.counted, false);
  assert.deepEqual(await loadMobilityDays(U), before);
  await assert.rejects(logManual(U, { minutes: 0 }), /1 and 180/);
  await assert.rejects(logManual(U, { minutes: 10, date: '2099-01-01' }), /last 30 days/);
});

test('steps need consent, a platform source and sane values', { skip }, async () => {
  const today = new Date().toISOString().slice(0, 10);
  await assert.rejects(syncSteps(U, { source: 'healthkit', days: [{ date: today, steps: 100 }] }), /Allow step syncing/);
  assert.equal((await stepStatus(U)).consent, false);
  await setStepConsent(U, true);
  await assert.rejects(syncSteps(U, { source: 'manual', days: [{ date: today, steps: 100 }] }), /Apple Health or Health Connect/);
  await assert.rejects(syncSteps(U, { source: 'healthkit', days: [{ date: today, steps: 999999 }] }), /100,000/);
  await assert.rejects(syncSteps(U, { source: 'healthkit', days: [{ date: '2099-01-01', steps: 5 }] }), /90 days/);
  const st = await syncSteps(U, { source: 'healthkit', days: [{ date: today, steps: 4200 }] });
  assert.equal(st.daysStored, 1);
  assert.equal((await loadStepDays(U)).days[0].steps, 4200);
});

test('revoking consent deletes stored steps and hides them from the engine', { skip }, async () => {
  const st = await setStepConsent(U, false);
  assert.equal(st.consent, false);
  assert.equal(st.daysStored, 0);
  assert.equal((await loadStepDays(U)).days.length, 0);
});

test('step rewards: only from the day of connecting, once per day, never from history', { skip }, async () => {
  const { addDays, localDate } = await import('../../utils/tz.ts');
  const { loadNutritionIndex } = await import('./activity.ts');
  const { stepSummary, setStepGoal } = await import('./mobility.ts');
  const today = localDate(new Date(), 'UTC');
  await setStepConsent(U, true);
  await assert.rejects(setStepGoal(U, 10), /1,000 and 50,000/);
  await setStepGoal(U, 6000);
  const history = Array.from({ length: 20 }, (_, i) => ({ date: addDays(today, -(i + 1)), steps: 9000 + i }));
  const first = await syncSteps(U, { source: 'health_connect', tz: 'UTC', days: history.slice(0, 20) });
  assert.equal(first.xp, 0, 'history before connecting earns nothing');
  assert.equal((await loadStepDays(U)).days.length, 0, 'history is not visible to the reward engine');
  const sum = await stepSummary(U);
  assert.equal(sum.summary!.week.filter((d) => d.steps !== null).length, 6, 'history is visible in the Steps card');
  assert.ok(sum.summary!.bestDay && sum.summary!.bestWeek, 'records appear once two weeks of data exist');
  await assert.rejects(syncSteps(U, { source: 'health_connect', days: [{ date: today, steps: 1 }, { date: today, steps: 2 }] }), /only once/);
  const a = await syncSteps(U, { source: 'health_connect', tz: 'UTC', days: [{ date: today, steps: 5200 }] });
  assert.equal(a.xp, 10, 'a verified 5,000+ step day earns 10 XP');
  const b = await syncSteps(U, { source: 'health_connect', tz: 'UTC', days: [{ date: today, steps: 7400 }] });
  assert.equal(b.xp, 0, 'syncing the same day again awards nothing more');
  assert.equal(await XpEventModel.countDocuments({ userId: U, source: 'steps' }), 1);
  const idx = await loadNutritionIndex(U);
  assert.equal(idx.steps?.length, 1);
  assert.equal(idx.stepGoal, 6000);
  const low = await syncSteps(U, { source: 'health_connect', tz: 'UTC', days: [{ date: today, steps: 3000 }] });
  assert.equal(low.xp, 0);
  assert.equal(await XpEventModel.countDocuments({ userId: U, source: 'steps' }), 1, 'a later lower total does not take XP back or add any');
});

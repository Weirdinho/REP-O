import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ANSWERS_KEY, dropAnswers, forgetAfter, forgetAll, keepAnswers, lastAnswer, loadAnswers, remember } from './answers.ts';

const store = () => { const m = new Map<string, string>(); return { m, get: async (k: string) => m.get(k) ?? null, set: async (k: string, v: string) => void m.set(k, v), remove: async (k: string) => void m.delete(k) }; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
beforeEach(() => forgetAll());

test('an answer is there on the next visit, and nothing private to signing in is kept', () => {
  remember('/api/cardio/summary', { a: 1 }); remember('/api/auth/me', { user: 1 }); remember('/api/ai/conversations', {});
  assert.deepEqual(lastAnswer('/api/cardio/summary'), { a: 1 });
  assert.equal(lastAnswer('/api/auth/me'), null); assert.equal(lastAnswer('/api/ai/conversations'), null); assert.equal(lastAnswer(null), null);
});
test("yesterday's Today is not shown, and nothing older than a week", () => {
  const now = Date.now();
  remember('/api/today', { x: 1 }, now - 86_400_000); remember('/api/cardio/summary', { x: 1 }, now - 2 * 86_400_000); remember('/api/progress/insights', { x: 1 }, now - 8 * 86_400_000);
  assert.equal(lastAnswer('/api/today', now), null); assert.ok(lastAnswer('/api/cardio/summary', now)); assert.equal(lastAnswer('/api/progress/insights', now), null);
});
test('after a change, numbers that may be wrong are gone and catalogues stay', () => {
  for (const u of ['/api/today', '/api/gamification/summary', '/api/nutrition/log?date=1', '/api/challenges?status=active', '/api/meals?q=', '/api/leaderboard/friends']) remember(u, 1);
  forgetAfter('/api/nutrition/log');
  for (const u of ['/api/today', '/api/gamification/summary', '/api/nutrition/log?date=1', '/api/challenges?status=active']) assert.equal(lastAnswer(u), null, u);
  assert.ok(lastAnswer('/api/meals?q=') && lastAnswer('/api/leaderboard/friends'));
});
test('small notes of the app change nothing; a new profile (units, goal) changes everything', () => {
  remember('/api/today', 1); remember('/api/meals?q=', 1);
  forgetAfter('/api/exercises/recent'); forgetAfter('/api/gamification/celebrations/seen');
  assert.ok(lastAnswer('/api/today'));
  forgetAfter('/api/profile');
  assert.equal(lastAnswer('/api/meals?q='), null);
});
test('the first screens survive a restart, for the same person only, and go at sign-out', async () => {
  const s = store(), stop = keepAnswers(s, 'u1', 5);
  remember('/api/today', { hi: 1 }); remember('/api/challenges?status=active', { no: 1 });
  await wait(25); stop();
  forgetAll();
  await loadAnswers(s, 'u2'); assert.equal(lastAnswer('/api/today'), null);
  await loadAnswers(s, 'u1'); assert.deepEqual(lastAnswer('/api/today'), { hi: 1 }); assert.equal(lastAnswer('/api/challenges?status=active'), null);
  await dropAnswers(s);
  assert.equal(lastAnswer('/api/today'), null); assert.equal(s.m.has(ANSWERS_KEY), false);
});
test('a broken or foreign copy is ignored', async () => {
  for (const bad of ['{', 'null', '{"v":9}', '{"v":1,"user":"u","list":5}']) { await loadAnswers({ ...store(), get: async () => bad }, 'u'); assert.equal(lastAnswer('/api/today'), null); }
});

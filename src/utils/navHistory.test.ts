import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leaveFor, openLayer, pathOf, placeOf, samePlace, startHistory } from './navHistory.ts';

const TABS = ['home', 'explore', 'workouts', 'exercises', 'progress', 'coach', 'nutrition', 'learn', 'profile', 'pricing', 'cardio', 'community', 'notifications'];
test('every place has its own address and is found again by it', () => {
  const paths = TABS.map((tab) => pathOf({ tab }));
  assert.equal(new Set(paths).size, TABS.length);
  TABS.forEach((tab, i) => assert.deepEqual(placeOf(paths[i]), { tab }));
  assert.equal(pathOf({ tab: 'profile' }), '/app/settings'); assert.equal(pathOf({ tab: 'explore' }), '/app/videos');
});
test('exercises and videos have one each, whatever their id looks like', () => {
  for (const id of ['barbell-bench-press', 'a b/ü?#']) assert.deepEqual(placeOf(pathOf({ tab: 'exercises', id })), { tab: 'exercises', id });
  assert.equal(pathOf({ tab: 'workouts', id: 'x' }), '/app/workouts', 'other tabs have no inner address');
});
test('anything else is not a place', () => {
  for (const p of ['/', '/admin', '/privacy', '/app/nope', '/app/workouts/1', '/app/exercises/a/b', '/app/exercises/%E0%A4%A', '/app/constructor']) assert.equal(placeOf(p), null, p);
  assert.deepEqual(placeOf('/app/'), { tab: 'home' });
  assert.ok(samePlace({ tab: 'home' }, { tab: 'home' }) && !samePlace({ tab: 'exercises', id: 'a' }, { tab: 'exercises' }) && !samePlace(null, null));
});

test('leaving for a payment page waits until the step of a closed sheet has been taken back', async () => {
  const log: string[] = [], on = new Map<string, (e: unknown) => void>(), states: unknown[] = [null]; let at = 0;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const history = {
    scrollRestoration: 'auto', get state() { return states[at]; },
    pushState(s: unknown) { states.splice(at + 1); states.push(s); at += 1; }, replaceState(s: unknown) { states[at] = s; },
    go(by: number) { log.push(`back ${by}`); setTimeout(() => { at += by; log.push('arrived'); on.get('popstate')?.({ state: states[at] }); }, 50); }, back() { this.go(-1); },
  };
  const g = globalThis as Record<string, unknown>, before = g.window;
  g.window = { history, scrollY: 0, location: { pathname: '/app/subscription', search: '', hash: '', assign: (u: string) => log.push(u) }, addEventListener: (t: string, f: (e: unknown) => void) => on.set(t, f), removeEventListener: () => undefined, setTimeout, clearTimeout };
  const stop = startHistory({ show: () => undefined, showView: () => undefined, hold: () => false });
  try {
    const close = openLayer(() => undefined);
    await wait(20); assert.equal(at, 1, 'an open sheet is one step');
    close(); leaveFor('https://pay.example/1');
    assert.deepEqual(log, ['back -1'], 'not yet');
    await wait(150); assert.deepEqual(log, ['back -1', 'arrived', 'https://pay.example/1']);
    leaveFor('https://pay.example/2'); assert.equal(log.at(-1), 'https://pay.example/2', 'nothing to wait for: at once');
  } finally { stop(); g.window = before; }
});

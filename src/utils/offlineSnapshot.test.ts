import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCOUNT_KEY, KEEP_SESSIONS, LIBRARY_KEY, MAX_AGE_MS, clearSnapshot, isUnreachable, loadSnapshot, saveAccount, saveLibrary, type SnapshotStore } from './offlineSnapshot.ts';

const memory = () => { const m = new Map<string, string>(); const store: SnapshotStore = { get: async (k) => m.get(k) ?? null, set: async (k, v) => void m.set(k, v), remove: async (k) => void m.delete(k) }; return { m, store }; };
const NOW = Date.parse('2026-12-31T12:00:00Z');
const account = (user = {}) => ({ user: { id: 'u1', planTier: 'free', profile: { onboardingCompleted: true }, ...user }, plans: [{ id: 'p' }], sessions: Array.from({ length: 300 }, (_, i) => ({ id: String(i) })), personalRecords: [], measurements: [] }) as any;

test('what was saved comes back, with the newest workouts only', async () => {
  const { store } = memory(); await saveAccount(store, account(), NOW); await saveLibrary(store, [{ id: 'e' }] as any, NOW);
  const s = (await loadSnapshot(store, NOW + 1000))!;
  assert.equal(s.user.id, 'u1'); assert.equal(s.sessions.length, KEEP_SESSIONS); assert.equal(s.sessions[0].id, '0'); assert.equal(s.exercises.length, 1);
});
test('half a snapshot, an old one, a broken one or an unfinished account is not used', async () => {
  const { m, store } = memory(); await saveAccount(store, account(), NOW); assert.equal(await loadSnapshot(store, NOW), null, 'no library');
  await saveLibrary(store, [{ id: 'e' }] as any, NOW); assert.ok(await loadSnapshot(store, NOW)); assert.equal(await loadSnapshot(store, NOW + MAX_AGE_MS + 1), null, 'too old');
  m.set(ACCOUNT_KEY, '{"v":1,'); assert.equal(await loadSnapshot(store, NOW), null, 'broken');
  await saveAccount(store, account({ profile: { onboardingCompleted: false } }), NOW); assert.equal(await loadSnapshot(store, NOW), null, 'onboarding needs the server');
});
test('Pro that ended while offline opens as free', async () => {
  const { store } = memory(); await saveLibrary(store, [{ id: 'e' }] as any, NOW); await saveAccount(store, account({ planTier: 'pro', proUntil: '2027-01-02T00:00:00Z' }), NOW);
  assert.equal((await loadSnapshot(store, NOW))!.user.planTier, 'pro'); assert.equal((await loadSnapshot(store, NOW + 3 * 86_400_000))!.user.planTier, 'free');
});
test('sign-out removes the account and keeps the shared library', async () => {
  const { m, store } = memory(); await saveAccount(store, account(), NOW); await saveLibrary(store, [{ id: 'e' }] as any, NOW); await clearSnapshot(store);
  assert.deepEqual([...m.keys()], [LIBRARY_KEY]); assert.equal(await loadSnapshot(store, NOW), null);
});
test('a full or blocked storage never breaks a load', async () => {
  const bad: SnapshotStore = { get: async () => { throw new Error('blocked'); }, set: async () => { throw new Error('full'); }, remove: async () => { throw new Error('blocked'); } };
  await saveAccount(bad, account()); await saveLibrary(bad, [{ id: 'e' }] as any); await clearSnapshot(bad); assert.equal(await loadSnapshot(bad), null);
});
test('only a missing answer or a server that is down counts as unreachable', () => {
  assert.equal(isUnreachable(new TypeError('Failed to fetch')), true); assert.equal(isUnreachable({ status: 0 }), true); assert.equal(isUnreachable({ status: 503 }), true);
  assert.equal(isUnreachable({ status: 401 }), false); assert.equal(isUnreachable({ status: 404 }), false);
});

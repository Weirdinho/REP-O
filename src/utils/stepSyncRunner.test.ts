import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_CACHE, eachDay, type StepCache, type StepDayTotal } from './stepSync.ts';
import { runSync, type SyncDeps } from './stepSyncRunner.ts';

function rig(over: Partial<SyncDeps> = {}, platformSteps: (date: string) => number = () => 4000) {
  const state = { cache: EMPTY_CACHE as StepCache, uploads: [] as StepDayTotal[][], reads: [] as string[][], now: 1_000_000, today: '2026-12-28', tz: 'Africa/Lagos', online: true };
  const deps: SyncDeps = {
    platformId: 'healthkit',
    ready: async () => true,
    read: async (dates) => { state.reads.push(dates); return dates.map((date) => ({ date, steps: platformSteps(date) })); },
    upload: async (part) => { if (!state.online) throw new Error('Network request failed'); state.uploads.push(part); return { xp: 0 }; },
    loadCache: async () => state.cache,
    saveCache: async (c) => { state.cache = c; },
    today: () => state.today,
    tz: () => state.tz,
    now: () => state.now,
    ...over,
  };
  return { state, deps };
}

test('first sync reads 30 days and uploads them; a second run inside 10 minutes does nothing', async () => {
  const { state, deps } = rig();
  const r = await runSync(deps);
  assert.equal(r.ok, true);
  assert.equal(state.reads[0].length, 30);
  assert.equal(state.uploads.flat().length, 30);
  assert.equal(state.cache.lastSyncedDate, '2026-12-28');
  await runSync(deps);
  assert.equal(state.reads.length, 1, 'fresh cache is not re-read');
  state.now += 11 * 60_000;
  await runSync(deps);
  assert.equal(state.reads.length, 2);
  assert.equal(state.reads[1].length, 3, 'later syncs re-read only the last three days');
});

test('offline: numbers still update locally, nothing is marked synced, and the next run re-sends everything', async () => {
  const { state, deps } = rig();
  state.online = false;
  const r = await runSync(deps);
  assert.equal(r.ok, false);
  assert.equal(r.uploaded, false);
  assert.equal(Object.keys(state.cache.days).length, 30, 'the screen still has fresh numbers');
  assert.equal(state.cache.lastSyncedDate, null, 'but the sync point did not move');
  state.online = true;
  state.now += 60_000;
  const again = await runSync(deps, { force: true });
  assert.equal(again.ok, true);
  assert.equal(state.reads[1].length, 30, 'the full window is sent again');
  assert.equal(state.uploads.flat().length, 30);
});

test('a re-read replaces totals, it never adds to them', async () => {
  let steps = 3000;
  const { state, deps } = rig({}, () => steps);
  await runSync(deps);
  steps = 5200;
  state.now += 11 * 60_000;
  await runSync(deps);
  assert.equal(state.cache.days['2026-12-28'], 5200);
  assert.equal(state.cache.days['2026-12-20'], 3000, 'older days not re-read stay as they were');
});

test('a time-zone change re-reads the whole recent window and records the new zone', async () => {
  const { state, deps } = rig();
  await runSync(deps);
  state.tz = 'America/New_York';
  state.today = '2026-12-28';
  state.now += 11 * 60_000;
  await runSync(deps);
  assert.equal(state.reads[1].length, 30);
  assert.equal(state.cache.tz, 'America/New_York');
});

test('a day rollover reads the new day and the days before it', async () => {
  const { state, deps } = rig();
  await runSync(deps);
  state.today = '2026-12-29';
  state.now += 11 * 60_000;
  await runSync(deps);
  assert.deepEqual(state.reads[1], eachDay('2026-12-26', '2026-12-29'));
});

test('empty health data is reported honestly as zeros, not invented', async () => {
  const { deps } = rig({}, () => 0);
  const r = await runSync(deps);
  assert.equal(r.readAllZero, true);
});

test('revoked permission or an unreadable platform stops cleanly', async () => {
  const revoked = rig({ ready: async () => false });
  const r1 = await runSync(revoked.deps, { force: true });
  assert.equal(r1.ok, false);
  assert.equal(revoked.state.uploads.length, 0);
  const broken = rig({ read: async () => { throw new Error('Permission denied'); } });
  const r2 = await runSync(broken.deps, { force: true });
  assert.equal(r2.ok, false);
  assert.match(r2.error!, /Permission denied/);
  assert.equal(Object.keys(broken.state.cache.days).length, 0, 'nothing is cached from a failed read');
});

test('long absences are capped to 90 days and uploaded in chunks the server accepts', async () => {
  const { state, deps } = rig();
  state.cache = { ...EMPTY_CACHE, lastSyncedDate: '2026-01-01', lastSyncedAt: 1, tz: 'Africa/Lagos', source: 'healthkit' };
  await runSync(deps, { force: true });
  assert.equal(state.reads[0].length, 90);
  assert.deepEqual(state.uploads.map((u) => u.length), [31, 31, 28]);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WINBACK_COPY, countRecent, decidePush, isQuietHours, winbackStage } from './pushPolicy.ts';
import type { DecideInput } from './pushPolicy.ts';

const base = (over: Partial<DecideInput> = {}): DecideInput => ({
  category: 'workout_reminder',
  now: new Date('2026-12-28T12:00:00Z'), // 13:00 in Lagos
  tz: 'Africa/Lagos',
  pushEnabled: true,
  categoryDisabled: false,
  hasDevice: true,
  quiet: { enabled: true, start: '22:00', end: '07:00' },
  sentAt: [],
  ...over,
});

test('quiet hours handle windows that cross midnight and use the person\'s time zone', () => {
  const q = (iso: string, tz = 'Africa/Lagos') => isQuietHours(new Date(iso), tz, '22:00', '07:00');
  assert.equal(q('2026-12-28T21:30:00Z'), true); // 22:30 Lagos
  assert.equal(q('2026-12-28T03:00:00Z'), true); // 04:00 Lagos
});

test('quiet window end is exclusive, and time zones shift it', () => {
  assert.equal(isQuietHours(new Date('2026-12-28T06:00:00Z'), 'Africa/Lagos', '22:00', '07:00'), false); // exactly 07:00
  assert.equal(isQuietHours(new Date('2026-12-28T12:00:00Z'), 'Africa/Lagos', '22:00', '07:00'), false);
  // the same instant is deep night in New York
  assert.equal(isQuietHours(new Date('2026-12-28T06:00:00Z'), 'America/New_York', '22:00', '07:00'), true); // 01:00
  assert.equal(isQuietHours(new Date('2026-12-28T23:00:00Z'), 'UTC', '12:00', '12:00'), false); // empty window
  assert.equal(isQuietHours(new Date('2026-12-28T03:00:00Z'), 'UTC', '22:00', '07:00', false), false); // switched off
  assert.equal(isQuietHours(new Date('2026-12-28T13:00:00Z'), 'UTC', '12:00', '14:00'), true); // same-day window
});

test('a normal push is sent when allowed', () => {
  assert.deepEqual(decidePush(base()), { action: 'send' });
});

test('daily cap: one non-transactional push per local day', () => {
  const sentEarlier = [new Date('2026-12-28T08:00:00Z')]; // same Lagos day
  assert.deepEqual(decidePush(base({ sentAt: sentEarlier })), { action: 'skip', reason: 'daily_cap' });
  const yesterday = [new Date('2026-12-27T10:00:00Z')];
  assert.deepEqual(decidePush(base({ sentAt: yesterday })), { action: 'send' });
});

test('the local day boundary follows the time zone, not UTC', () => {
  // 23:30 Lagos on the 27th is 22:30 UTC on the 27th; "now" is 00:10 Lagos on the 28th (23:10 UTC on the 27th)
  const now = new Date('2026-12-27T23:10:00Z');
  const sent = [new Date('2026-12-27T22:30:00Z')];
  assert.equal(countRecent(sent, now, 'UTC').today, 1);
  assert.equal(countRecent(sent, now, 'Africa/Lagos').today, 0, 'it is already the next day in Lagos');
});

test('weekly cap: three in any rolling 7 days', () => {
  const sent = ['2026-12-22T10:00:00Z', '2026-12-24T10:00:00Z', '2026-12-26T10:00:00Z'].map((s) => new Date(s));
  assert.deepEqual(decidePush(base({ sentAt: sent })), { action: 'skip', reason: 'weekly_cap' });
  const old = ['2026-12-10T10:00:00Z', '2026-12-12T10:00:00Z', '2026-12-26T10:00:00Z'].map((s) => new Date(s));
  assert.deepEqual(decidePush(base({ sentAt: old })), { action: 'send' });
});

test('quiet hours defer instead of dropping', () => {
  assert.deepEqual(decidePush(base({ now: new Date('2026-12-28T23:00:00Z') })), { action: 'defer', reason: 'quiet_hours' }); // midnight Lagos
});

test('billing and security ignore caps and quiet hours but still need a device and push on', () => {
  const heavy = Array.from({ length: 5 }, (_, i) => new Date(Date.parse('2026-12-28T08:00:00Z') - i * 3600_000));
  assert.deepEqual(decidePush(base({ category: 'billing', sentAt: heavy, now: new Date('2026-12-28T23:00:00Z') })), { action: 'send' });
  assert.deepEqual(decidePush(base({ category: 'security', hasDevice: false })), { action: 'skip', reason: 'no_device' });
  assert.deepEqual(decidePush(base({ category: 'security', pushEnabled: false })), { action: 'skip', reason: 'push_off' });
});

test('switched-off categories, push off and no device all skip', () => {
  assert.deepEqual(decidePush(base({ categoryDisabled: true })), { action: 'skip', reason: 'category_off' });
  assert.deepEqual(decidePush(base({ pushEnabled: false })), { action: 'skip', reason: 'push_off' });
  assert.deepEqual(decidePush(base({ hasDevice: false })), { action: 'skip', reason: 'no_device' });
});

test('custom limits are honoured', () => {
  assert.deepEqual(decidePush(base({ sentAt: [new Date('2026-12-28T08:00:00Z')], limits: { perDay: 2, perWeek: 5 } })), { action: 'send' });
});

test('win-back: stage 1 at 10 days, stage 2 at 30, each once, nothing after 60 or without history', () => {
  assert.equal(winbackStage('2026-12-20', '2026-12-28', []), null); // 8 days
  assert.equal(winbackStage('2026-12-18', '2026-12-28', []), 1); // 10 days
  assert.equal(winbackStage('2026-12-18', '2026-12-28', [1]), null); // already sent
  assert.equal(winbackStage('2026-11-20', '2026-12-28', [1]), 2); // 38 days
  assert.equal(winbackStage('2026-11-20', '2026-12-28', [1, 2]), null);
  assert.equal(winbackStage('2026-09-01', '2026-12-28', []), null); // too long ago
  assert.equal(winbackStage(null, '2026-12-28', []), null); // never trained
});

test('win-back copy has no guilt, pressure or urgency', () => {
  const banned = /miss(ed|ing)? you|lost|losing|streak|don'?t give up|last chance|hurry|now or|only \d|expires|falling behind|behind|waste|lazy|disappoint/i;
  for (const c of Object.values(WINBACK_COPY)) assert.ok(!banned.test(`${c.title} ${c.body}`), c.title);
  for (const c of Object.values(WINBACK_COPY)) assert.ok(!/!/.test(c.title + c.body), 'no exclamation marks');
});

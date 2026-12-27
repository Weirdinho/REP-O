import test from 'node:test';
import assert from 'node:assert/strict';
import { dayBucket, relativeTime, resolveNotificationLink } from './notificationLinks.ts';

test('resolves links to tab + intent', () => {
  assert.deepEqual(resolveNotificationLink({ tab: 'community', section: 'challenges', id: 'abc' }), { tab: 'community', intent: { section: 'challenges', id: 'abc' } });
  assert.deepEqual(resolveNotificationLink({ tab: 'profile' }), { tab: 'profile' });
  assert.deepEqual(resolveNotificationLink({ tab: 'notifications', section: 'settings' }), { tab: 'notifications', intent: { section: 'settings' } });
});

test('rejects unknown or missing links', () => {
  assert.equal(resolveNotificationLink(undefined), null);
  assert.equal(resolveNotificationLink(null), null);
  assert.equal(resolveNotificationLink({ tab: 'admin' } as never), null);
});

test('day buckets', () => {
  const now = new Date(2026, 5, 10, 12, 0, 0);
  assert.equal(dayBucket(new Date(2026, 5, 10, 1).toISOString(), now), 'today');
  assert.equal(dayBucket(new Date(2026, 5, 9, 23).toISOString(), now), 'yesterday');
  assert.equal(dayBucket(new Date(2026, 5, 1, 9).toISOString(), now), '2026-06-01');
  assert.equal(dayBucket('nonsense', now), 'earlier');
});

test('relative time', () => {
  const now = new Date('2026-06-10T12:00:00Z');
  assert.equal(relativeTime('2026-06-10T11:59:50Z', now), 'just now');
  assert.equal(relativeTime('2026-06-10T11:55:00Z', now), '5 min ago');
  assert.equal(relativeTime('2026-06-10T09:00:00Z', now), '3 h ago');
  assert.equal(relativeTime('2026-06-08T12:00:00Z', now), '2 d ago');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeEntitlement, intervalOfProduct, mergePatch, patchFromEvent, subState, type StoreSubLike } from './entitlement.ts';

const D = (iso: string) => new Date(iso);
const now = D('2026-06-15T12:00:00Z');
const sub = (o: Partial<StoreSubLike> = {}): StoreSubLike => ({ store: 'app_store', productId: 'repwise_pro_monthly', expiresAt: D('2026-07-15T12:00:00Z'), willRenew: true, ...o });

test('product ids map to billing intervals', () => {
  assert.equal(intervalOfProduct('repwise_pro_annual'), 'yearly');
  assert.equal(intervalOfProduct('repwise_pro:yearly-plan'), 'yearly');
  assert.equal(intervalOfProduct('repwise_pro_monthly'), 'monthly');
  assert.equal(intervalOfProduct('mystery'), undefined);
});

test('an active renewing subscription is Pro until its period ends', () => {
  const e = computeEntitlement({ webUntil: null, subs: [sub()] }, now);
  assert.equal(e.active, true);
  assert.equal(e.status, 'active');
  assert.equal(e.willRenew, true);
  assert.equal(e.until, '2026-07-15T12:00:00.000Z');
  assert.match(e.manageUrl!, /apps\.apple\.com/);
  assert.equal(e.interval, 'monthly');
});

test('a free trial and an intro price are labelled as such', () => {
  assert.equal(computeEntitlement({ webUntil: null, subs: [sub({ periodType: 'trial' })] }, now).status, 'trial');
  assert.equal(computeEntitlement({ webUntil: null, subs: [sub({ periodType: 'intro' })] }, now).status, 'intro');
});

test('cancelling keeps access until the paid period ends, then it ends', () => {
  const cancelled = sub({ willRenew: false });
  const during = computeEntitlement({ webUntil: null, subs: [cancelled] }, now);
  assert.equal(during.active, true);
  assert.equal(during.status, 'cancelled');
  assert.equal(during.willRenew, false);
  const after = computeEntitlement({ webUntil: null, subs: [cancelled] }, D('2026-07-15T12:00:01Z'));
  assert.equal(after.active, false);
  assert.equal(after.status, 'expired');
});

test('a failed charge keeps access through the grace period, then ends', () => {
  const issue = sub({ billingIssueAt: D('2026-07-15T12:00:00Z'), graceUntil: D('2026-07-22T12:00:00Z'), willRenew: false });
  assert.equal(computeEntitlement({ webUntil: null, subs: [issue] }, D('2026-07-10T00:00:00Z')).status, 'billing_issue');
  const grace = computeEntitlement({ webUntil: null, subs: [issue] }, D('2026-07-18T00:00:00Z'));
  assert.equal(grace.active, true);
  assert.equal(grace.status, 'grace');
  assert.equal(computeEntitlement({ webUntil: null, subs: [issue] }, D('2026-07-23T00:00:00Z')).active, false);
});

test('a refund ends access immediately even with time left', () => {
  const e = computeEntitlement({ webUntil: null, subs: [sub({ refundedAt: D('2026-06-14T00:00:00Z') })] }, now);
  assert.equal(e.active, false);
  assert.equal(e.status, 'refunded');
});

test('web payments, store subscriptions and grants combine: the latest end wins, no end date beats all', () => {
  const web = D('2026-09-01T00:00:00Z');
  const both = computeEntitlement({ webUntil: web, webInterval: 'yearly', subs: [sub()] }, now);
  assert.equal(both.source, 'web');
  assert.equal(both.until, web.toISOString());
  const storeLater = computeEntitlement({ webUntil: D('2026-06-20T00:00:00Z'), subs: [sub()] }, now);
  assert.equal(storeLater.source, 'app_store');
  assert.equal(computeEntitlement({ webUntil: 'forever', subs: [sub()] }, now).source, 'granted');
  assert.equal(computeEntitlement({ webUntil: 'forever', subs: [] }, now).until, undefined);
  // An expired store subscription does not remove time paid on the web.
  const webOnly = computeEntitlement({ webUntil: web, subs: [sub({ expiresAt: D('2026-01-01T00:00:00Z') })] }, now);
  assert.equal(webOnly.active, true);
  assert.equal(webOnly.source, 'web');
});

test('web trial is reported as a trial; no sources means no access', () => {
  assert.equal(computeEntitlement({ webUntil: D('2026-06-20T00:00:00Z'), webIsTrial: true, subs: [] }, now).status, 'trial');
  assert.deepEqual(computeEntitlement({ webUntil: null, subs: [] }, now), { active: false, status: 'none', source: 'none', willRenew: false, until: undefined, manageUrl: undefined });
});

test('subState reports each case', () => {
  assert.equal(subState(sub({ expiresAt: null }), now).access, false);
  assert.equal(subState(sub({ paused: true }), now).status, 'cancelled');
});

const base = { id: 'e1', app_user_id: 'usr-1', product_id: 'repwise_pro_annual', store: 'APP_STORE', environment: 'PRODUCTION', event_timestamp_ms: Date.parse('2026-06-15T12:00:00Z'), purchased_at_ms: Date.parse('2026-06-15T11:59:00Z'), expiration_at_ms: Date.parse('2027-06-15T11:59:00Z'), period_type: 'NORMAL', entitlement_ids: ['pro'] };

test('events map to stored changes', () => {
  const buy = patchFromEvent({ ...base, type: 'INITIAL_PURCHASE' }, 'pro')!;
  assert.equal(buy.interval, 'yearly');
  assert.equal(buy.willRenew, true);
  assert.equal(buy.expiresAt?.toISOString(), '2027-06-15T11:59:00.000Z');
  assert.equal(patchFromEvent({ ...base, type: 'INITIAL_PURCHASE', period_type: 'TRIAL' }, 'pro')!.periodType, 'trial');
  assert.equal(patchFromEvent({ ...base, type: 'INITIAL_PURCHASE', environment: 'SANDBOX' }, 'pro')!.environment, 'sandbox');
  const cancel = patchFromEvent({ ...base, type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' }, 'pro')!;
  assert.equal(cancel.willRenew, false);
  assert.ok(cancel.expiresAt && !cancel.refundedAt);
  assert.ok(patchFromEvent({ ...base, type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' }, 'pro')!.refundedAt);
  const bill = patchFromEvent({ ...base, type: 'CANCELLATION', cancel_reason: 'BILLING_ERROR', grace_period_expiration_at_ms: Date.parse('2027-06-22T00:00:00Z') }, 'pro')!;
  assert.ok(bill.billingIssueAt && bill.graceUntil);
  const exp = patchFromEvent({ ...base, type: 'EXPIRATION', expiration_at_ms: Date.parse('2026-07-01T00:00:00Z') }, 'pro')!;
  assert.equal(exp.expiresAt?.toISOString(), '2026-07-01T00:00:00.000Z');
  assert.equal(exp.graceUntil, null);
  assert.equal(patchFromEvent({ ...base, type: 'RENEWAL' }, 'pro')!.billingIssueAt, null);
});

test('events for another store, another entitlement, or an unhandled type are ignored', () => {
  assert.equal(patchFromEvent({ ...base, type: 'INITIAL_PURCHASE', store: 'STRIPE' }, 'pro'), null);
  assert.equal(patchFromEvent({ ...base, type: 'INITIAL_PURCHASE', entitlement_ids: ['other'] }, 'pro'), null);
  assert.equal(patchFromEvent({ ...base, type: 'TEST' }, 'pro'), null);
  assert.equal(patchFromEvent({ ...base, type: 'INITIAL_PURCHASE', product_id: undefined }, 'pro'), null);
});

test('merging keeps fields an event does not mention', () => {
  const first = patchFromEvent({ ...base, type: 'INITIAL_PURCHASE' }, 'pro')!;
  const next = mergePatch(first, patchFromEvent({ ...base, type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE', event_timestamp_ms: base.event_timestamp_ms + 1000 }, 'pro')!);
  assert.equal(next.willRenew, false);
  assert.ok(next.purchasedAt, 'purchase date kept');
});

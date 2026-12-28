/** Store subscriptions against a real database. Skipped unless TEST_MONGODB_URI is set (name must contain "test"). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { BillingEventModel, StoreSubscriptionModel, UserModel } from '../models/index.ts';
import { applyRevenueCatEvent, entitlementFor, syncFromRevenueCat } from './storeBilling.ts';

const uri = process.env.TEST_MONGODB_URI;
const skip = !uri;
const tag = Math.random().toString(36).slice(2, 7);
const U = `usr-sb${tag}`;
const U2 = `usr-sc${tag}`;
const T = (iso: string) => Date.parse(iso);
const NOW = new Date('2026-06-15T12:00:00Z');
let n = 0;
const ev = (o: Record<string, unknown>) => ({ id: `evt-${tag}-${++n}`, app_user_id: U, product_id: 'repwise_pro_monthly', store: 'APP_STORE', environment: 'PRODUCTION', period_type: 'NORMAL', entitlement_ids: ['pro'], event_timestamp_ms: NOW.getTime(), purchased_at_ms: T('2026-06-15T11:00:00Z'), expiration_at_ms: T('2026-07-15T11:00:00Z'), ...o }) as any;
const user = async (id = U) => (await UserModel.findById(id).lean()) as any;

before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  for (const id of [U, U2]) await UserModel.create({ _id: id, name: id, email: `${id}@example.test`, profile: { name: id } });
});
after(async () => {
  if (skip) return;
  await Promise.all([UserModel.deleteMany({ _id: { $in: [U, U2] } }), StoreSubscriptionModel.deleteMany({ userId: { $in: [U, U2] } }), BillingEventModel.deleteMany({ _id: new RegExp(`^evt-${tag}`) })]);
  await mongoose.disconnect();
});

test('a purchase turns Pro on, and a repeated event changes nothing', { skip }, async () => {
  const buy = ev({ type: 'INITIAL_PURCHASE' });
  assert.equal(await applyRevenueCatEvent(buy, NOW), 'applied');
  const u = await user();
  assert.equal(u.planTier, 'pro');
  assert.equal(u.subscriptionStatus, 'active');
  assert.equal(u.billingInterval, 'monthly');
  assert.equal(u.proUntil.toISOString(), '2026-07-15T11:00:00.000Z');
  assert.equal(await applyRevenueCatEvent(buy, NOW), 'duplicate');
  assert.equal(await StoreSubscriptionModel.countDocuments({ userId: U }), 1);
});

test('renewal extends access; cancelling keeps it until the period ends; expiry ends it', { skip }, async () => {
  await applyRevenueCatEvent(ev({ type: 'RENEWAL', event_timestamp_ms: NOW.getTime() + 1000, expiration_at_ms: T('2026-08-15T11:00:00Z') }), NOW);
  assert.equal((await user()).proUntil.toISOString(), '2026-08-15T11:00:00.000Z');

  await applyRevenueCatEvent(ev({ type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE', event_timestamp_ms: NOW.getTime() + 2000, expiration_at_ms: T('2026-08-15T11:00:00Z') }), NOW);
  let u = await user();
  assert.equal(u.planTier, 'pro', 'still Pro after turning renewal off');
  assert.equal(u.subscriptionStatus, 'cancelled');
  const ent = await entitlementFor(U, NOW);
  assert.equal(ent.active, true);
  assert.equal(ent.willRenew, false);
  assert.equal((await entitlementFor(U, new Date('2026-08-16T00:00:00Z'))).active, false, 'but not after it ends');

  await applyRevenueCatEvent(ev({ type: 'EXPIRATION', event_timestamp_ms: T('2026-08-15T11:00:05Z'), expiration_at_ms: T('2026-08-15T11:00:00Z') }), new Date('2026-08-15T12:00:00Z'));
  u = await user();
  assert.equal(u.planTier, 'free');
  assert.equal(u.proUntil, undefined);
});

test('a resubscription after expiry restores access; an older event arriving late is ignored', { skip }, async () => {
  const later = T('2026-09-01T00:00:00Z');
  assert.equal(await applyRevenueCatEvent(ev({ type: 'INITIAL_PURCHASE', event_timestamp_ms: later, expiration_at_ms: T('2026-12-01T00:00:00Z') }), new Date(later)), 'applied');
  assert.equal((await user()).planTier, 'pro');
  // A stale cancellation (older than the purchase) must not undo it.
  assert.equal(await applyRevenueCatEvent(ev({ type: 'EXPIRATION', event_timestamp_ms: NOW.getTime() + 5000, expiration_at_ms: T('2026-06-01T00:00:00Z') }), new Date(later)), 'stale');
  assert.equal((await user()).planTier, 'pro');
});

test('a failed charge keeps access during grace; a refund ends it at once', { skip }, async () => {
  let t = T('2026-12-20T00:00:00Z');
  await applyRevenueCatEvent(ev({ type: 'BILLING_ISSUE', event_timestamp_ms: ++t, grace_period_expiration_at_ms: T('2027-01-05T00:00:00Z'), expiration_at_ms: T('2026-12-29T00:00:00Z') }), new Date(t));
  const e = await entitlementFor(U, new Date('2026-12-30T00:00:00Z'));
  assert.equal(e.active, true);
  assert.equal(e.status, 'grace', 'past the paid period but inside the store grace period');
  await applyRevenueCatEvent(ev({ type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', event_timestamp_ms: ++t }), new Date(t));
  const after = await user();
  assert.equal(after.planTier, 'free');
  assert.equal((await entitlementFor(U, NOW)).status, 'refunded');
  // Buying again after the refund works.
  await applyRevenueCatEvent(ev({ type: 'INITIAL_PURCHASE', event_timestamp_ms: ++t, purchased_at_ms: t, expiration_at_ms: T('2027-03-01T00:00:00Z') }), new Date(t));
  assert.equal((await user()).planTier, 'pro');
});

test('web-paid time is never lost when a store subscription comes and goes', { skip }, async () => {
  const id = U2;
  const webEnd = new Date('2026-11-01T00:00:00Z');
  await UserModel.updateOne({ _id: id }, { $set: { planTier: 'pro', subscriptionStatus: 'active', billingInterval: 'yearly', proUntil: webEnd } });
  const t0 = NOW.getTime();
  await applyRevenueCatEvent(ev({ app_user_id: id, type: 'INITIAL_PURCHASE', event_timestamp_ms: t0, expiration_at_ms: T('2026-07-15T00:00:00Z') }), NOW);
  let u = await user(id);
  assert.equal(u.proUntil.toISOString(), webEnd.toISOString(), 'the later web end date still wins');
  await applyRevenueCatEvent(ev({ app_user_id: id, type: 'EXPIRATION', event_timestamp_ms: t0 + 5000, expiration_at_ms: T('2026-07-15T00:00:00Z') }), new Date('2026-07-16T00:00:00Z'));
  u = await user(id);
  assert.equal(u.planTier, 'pro');
  assert.equal(u.proUntil.toISOString(), webEnd.toISOString());
});

test('administrator grants with no end date survive store events', { skip }, async () => {
  const id = `usr-sg${tag}`;
  await UserModel.create({ _id: id, name: id, email: `${id}@example.test`, profile: { name: id }, planTier: 'pro', subscriptionStatus: 'active' });
  await applyRevenueCatEvent(ev({ app_user_id: id, type: 'INITIAL_PURCHASE', expiration_at_ms: T('2026-07-15T00:00:00Z') }), NOW);
  await applyRevenueCatEvent(ev({ app_user_id: id, type: 'EXPIRATION', event_timestamp_ms: NOW.getTime() + 9000, expiration_at_ms: T('2026-07-15T00:00:00Z') }), new Date('2026-08-01T00:00:00Z'));
  const u = await user(id);
  assert.equal(u.planTier, 'pro');
  assert.equal(u.proUntil, undefined);
  await UserModel.deleteOne({ _id: id });
  await StoreSubscriptionModel.deleteMany({ userId: id });
});

test('events for unknown people, anonymous ids, other stores and other entitlements change nothing', { skip }, async () => {
  assert.equal(await applyRevenueCatEvent(ev({ type: 'INITIAL_PURCHASE', app_user_id: 'usr-nobody', aliases: [] }), NOW), 'unknown_user');
  assert.equal(await applyRevenueCatEvent(ev({ type: 'INITIAL_PURCHASE', app_user_id: '$RCAnonymousID:abc', original_app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc'] }), NOW), 'unknown_user');
  assert.equal(await applyRevenueCatEvent(ev({ type: 'INITIAL_PURCHASE', store: 'STRIPE' }), NOW), 'ignored');
  assert.equal(await applyRevenueCatEvent(ev({ type: 'INITIAL_PURCHASE', entitlement_ids: ['other'] }), NOW), 'ignored');
  assert.equal(await applyRevenueCatEvent(ev({ type: 'TEST' }), NOW), 'ignored');
  assert.equal(await applyRevenueCatEvent({} as any, NOW), 'ignored');
});

test('a failed event is not marked as processed, so the provider retry can succeed', { skip }, async () => {
  const bad = ev({ type: 'INITIAL_PURCHASE', app_user_id: U2, event_timestamp_ms: T('2030-01-01T00:00:00Z') });
  const real = StoreSubscriptionModel.updateOne.bind(StoreSubscriptionModel);
  (StoreSubscriptionModel as any).updateOne = () => { throw new Error('database down'); };
  await assert.rejects(applyRevenueCatEvent(bad, NOW), /database down/);
  (StoreSubscriptionModel as any).updateOne = real;
  assert.equal(await BillingEventModel.countDocuments({ _id: bad.id }), 0);
  assert.notEqual(await applyRevenueCatEvent(bad, NOW), 'duplicate');
});

test('transfer moves the subscription to the new account', { skip }, async () => {
  const from = `usr-tf${tag}`, to = `usr-tt${tag}`;
  for (const id of [from, to]) await UserModel.create({ _id: id, name: id, email: `${id}@example.test`, profile: { name: id } });
  await applyRevenueCatEvent(ev({ app_user_id: from, type: 'INITIAL_PURCHASE', product_id: 'repwise_pro_annual', expiration_at_ms: T('2027-06-01T00:00:00Z') }), NOW);
  assert.equal((await user(from)).planTier, 'pro');
  await applyRevenueCatEvent(ev({ type: 'TRANSFER', transferred_from: [from], transferred_to: [to], event_timestamp_ms: NOW.getTime() + 1 }), NOW);
  assert.equal((await user(from)).planTier, 'free');
  assert.equal((await user(to)).planTier, 'pro');
  await UserModel.deleteMany({ _id: { $in: [from, to] } });
  await StoreSubscriptionModel.deleteMany({ userId: { $in: [from, to] } });
});

test('a RevenueCat lookup is the only thing that can turn Pro on from the app; without a key it does nothing', { skip }, async () => {
  const id = `usr-sy${tag}`;
  await UserModel.create({ _id: id, name: id, email: `${id}@example.test`, profile: { name: id } });
  const saved = process.env.REVENUECAT_SECRET_API_KEY;
  delete process.env.REVENUECAT_SECRET_API_KEY;
  assert.equal(await syncFromRevenueCat(id, (() => { throw new Error('should not be called'); }) as any, NOW), false);
  assert.equal((await user(id)).planTier, 'free');

  process.env.REVENUECAT_SECRET_API_KEY = 'sk_test_fixture_key_1234567890';
  let called = '';
  const fake = (async (url: string, init: any) => {
    called = `${url}|${init.headers.Authorization}`;
    return { ok: true, json: async () => ({ subscriber: { subscriptions: {
      repwise_pro_annual: { store: 'app_store', expires_date: '2027-06-01T00:00:00Z', purchase_date: '2026-06-01T00:00:00Z', period_type: 'trial', unsubscribe_detected_at: null, billing_issues_detected_at: null, is_sandbox: true },
      web_thing: { store: 'stripe', expires_date: '2030-01-01T00:00:00Z' },
    } } }) };
  }) as any;
  assert.equal(await syncFromRevenueCat(id, fake, NOW), true);
  assert.match(called, new RegExp(`/v1/subscribers/${id}\\|Bearer sk_test_fixture_key_1234567890`));
  const u = await user(id);
  assert.equal(u.planTier, 'pro');
  assert.equal(u.subscriptionStatus, 'trial');
  assert.equal(await StoreSubscriptionModel.countDocuments({ userId: id }), 1, 'the Stripe row is not a store subscription');
  const e = await entitlementFor(id, NOW);
  assert.equal(e.sandbox, true);
  // A failing lookup surfaces as an error and changes nothing.
  await assert.rejects(syncFromRevenueCat(id, (async () => ({ ok: false, status: 500 })) as any, NOW), /confirm your subscription/);
  if (saved) process.env.REVENUECAT_SECRET_API_KEY = saved; else delete process.env.REVENUECAT_SECRET_API_KEY;
  await UserModel.deleteOne({ _id: id });
  await StoreSubscriptionModel.deleteMany({ userId: id });
});

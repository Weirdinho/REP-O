/** Money that goes back takes its access with it. Runs against a real MongoDB with stand-ins for Stripe and Paystack; skipped unless TEST_MONGODB_URI is set. */
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import mongoose from 'mongoose';
import { PaymentModel, UserModel } from '../models/index.ts';
import { applyPaystackReversal, applyStripeReversal, confirmPayment } from './payments.ts';

const uri = process.env.TEST_MONGODB_URI, skip = !uri, tag = Math.random().toString(36).slice(2, 8), DAY = 86_400_000;
process.env.STRIPE_SECRET_KEY = 'sk_test_standin'; process.env.PAYSTACK_SECRET_KEY = 'sk_test_standin';
/** What the providers say right now, by address. */
let says: Record<string, any> = {};
const real = globalThis.fetch;
before(async () => {
  if (skip) return;
  assert.match(new URL(uri!).pathname, /test/i);
  await mongoose.connect(uri!);
  await Promise.all([PaymentModel.init(), UserModel.init()]);
  globalThis.fetch = (async (url: string) => { const key = Object.keys(says).filter((k) => String(url).includes(k)).sort((a, b) => b.length - a.length)[0]; return { ok: Boolean(key), status: key ? 200 : 404, json: async () => says[key] ?? { error: { message: 'unknown' } } }; }) as any;
});
afterEach(() => { says = {}; });
after(async () => { globalThis.fetch = real; if (skip) return; await PaymentModel.deleteMany({ userId: new RegExp(tag) }); await UserModel.deleteMany({ _id: new RegExp(tag) }); await mongoose.disconnect(); });

let n = 0;
async function buyer(extra: Record<string, unknown> = {}) {
  const id = `usr-${tag}${n++}`;
  await UserModel.create({ _id: id, name: 'Buyer', email: `${id}@example.com`, profile: { name: 'Buyer' }, ...extra });
  return id;
}
async function pay(userId: string, provider: 'stripe' | 'paystack', interval: 'monthly' | 'yearly' = 'monthly', more: Record<string, unknown> = {}) {
  const ref = provider === 'stripe' ? `cs_${tag}${n++}` : `ps_${tag}${n++}`, intent = `pi_${tag}${n}`;
  const p = await PaymentModel.create({ userId, userName: 'Buyer', provider, interval, amount: 10, currency: provider === 'stripe' ? 'USD' : 'NGN', planLabel: 'Pro', reference: ref, ...more });
  if (provider === 'stripe') says[`/checkout/sessions/${ref}`] = { id: ref, payment_status: 'paid', amount_total: 1000, currency: 'usd', payment_intent: intent };
  else says[`/verify/${ref}`] = { status: true, data: { status: 'success', amount: 1000, currency: 'NGN' } };
  return { id: String(p._id), ref, intent };
}
const user = async (id: string) => (await UserModel.findById(id).lean()) as any;
const status = async (id: string) => (await PaymentModel.findById(id).lean())!.status;

test('a full refund ends the access it paid for; the same event again changes nothing', { skip }, async () => {
  const u = await buyer(), p = await pay(u, 'stripe');
  assert.equal(await confirmPayment(p.ref), true);
  assert.equal((await user(u)).planTier, 'pro');
  says['/charges/ch_1'] = { id: 'ch_1', refunded: true, payment_intent: p.intent };
  await Promise.all([applyStripeReversal('charge.refunded', { id: 'ch_1' }), applyStripeReversal('charge.refunded', { id: 'ch_1' })]);
  const after = await user(u);
  assert.deepEqual([after.planTier, after.proUntil, after.webProUntil, after.appliedPaymentIds.length], ['free', undefined, undefined, 0]);
  assert.equal(await status(p.id), 'refunded');
  assert.equal(await confirmPayment(p.ref), false, 'a late "paid" event, or asking again, does not bring it back');
  assert.equal((await user(u)).planTier, 'free');
});
test('only what this payment gave is taken; time from another payment stays', { skip }, async () => {
  const u = await buyer(), a = await pay(u, 'stripe', 'yearly'), b = await pay(u, 'stripe', 'monthly');
  await confirmPayment(a.ref);
  const year = (await user(u)).proUntil.getTime();
  await confirmPayment(b.ref);
  says['/charges/ch_2'] = { id: 'ch_2', refunded: true, payment_intent: b.intent };
  await applyStripeReversal('charge.refunded', { id: 'ch_2' });
  const after = await user(u);
  assert.equal(after.planTier, 'pro');
  assert.ok(Math.abs(after.proUntil.getTime() - year) < 1000);
});
test('part of the money back, or a claim Stripe does not confirm, changes nothing', { skip }, async () => {
  const u = await buyer(), p = await pay(u, 'stripe');
  await confirmPayment(p.ref);
  says['/charges/ch_3'] = { id: 'ch_3', refunded: false, amount_refunded: 100, payment_intent: p.intent };
  await applyStripeReversal('charge.refunded', { id: 'ch_3', refunded: true });
  assert.equal((await user(u)).planTier, 'pro');
  await applyStripeReversal('charge.refunded', { id: '../accounts' }); // not an id: nothing is asked
});
test('a dispute takes access away, winning it gives the time back, a question from the bank does neither', { skip }, async () => {
  const u = await buyer(), p = await pay(u, 'stripe');
  await confirmPayment(p.ref);
  const end = (await user(u)).proUntil.getTime();
  says['/disputes/du_1'] = { id: 'du_1', status: 'warning_needs_response', payment_intent: p.intent };
  await applyStripeReversal('charge.dispute.created', { id: 'du_1' });
  assert.equal((await user(u)).planTier, 'pro');
  says['/disputes/du_1'].status = 'needs_response';
  await applyStripeReversal('charge.dispute.created', { id: 'du_1' });
  assert.equal((await user(u)).planTier, 'free');
  says['/disputes/du_1'].status = 'won';
  await applyStripeReversal('charge.dispute.closed', { id: 'du_1' });
  await applyStripeReversal('charge.dispute.created', { id: 'du_1' }); // delivered late
  const after = await user(u);
  assert.equal(after.planTier, 'pro');
  assert.ok(Math.abs(after.proUntil.getTime() - end) < 5000);
  assert.equal(await status(p.id), 'succeeded');
});
test('paid, never came back, got a refund, then asks for Pro: no', { skip }, async () => {
  const u = await buyer(), p = await pay(u, 'stripe', 'monthly', { createdAt: new Date(Date.now() - 2 * DAY) });
  says[`/payment_intents/${p.intent}`] = { latest_charge: { refunded: true } };
  assert.equal(await confirmPayment(p.ref), false);
  assert.equal((await user(u)).planTier, 'free');
  const v = await buyer(), q = await pay(v, 'stripe', 'monthly', { createdAt: new Date(Date.now() - 2 * DAY) });
  says[`/payment_intents/${q.intent}`] = { latest_charge: { refunded: false, disputed: false } };
  assert.equal(await confirmPayment(q.ref), true, 'somebody who simply comes back later still gets what they paid for');
});
test('a payment from before this was recorded is found through its checkout', { skip }, async () => {
  const u = await buyer(), p = await pay(u, 'stripe');
  await confirmPayment(p.ref);
  await PaymentModel.updateOne({ _id: p.id }, { $unset: { providerRef: 1, accessMs: 1 } });
  says['/charges/ch_4'] = { id: 'ch_4', refunded: true, payment_intent: p.intent };
  says[`/checkout/sessions?payment_intent=${p.intent}`] = { data: [{ id: p.ref }] };
  await applyStripeReversal('charge.refunded', { id: 'ch_4' });
  assert.ok(['free', 'pro'].includes((await user(u)).planTier));
  assert.ok(((await user(u)).proUntil?.getTime() ?? 0) < Date.now() + 2 * DAY);
  assert.equal(await status(p.id), 'refunded');
});
test('Paystack: only a transaction it calls reversed is taken back', { skip }, async () => {
  const u = await buyer(), p = await pay(u, 'paystack');
  await confirmPayment(p.ref);
  await applyPaystackReversal({ transaction_reference: p.ref, amount: '100' });
  assert.equal((await user(u)).planTier, 'pro');
  says[`/verify/${p.ref}`].data.status = 'reversed';
  await applyPaystackReversal({ transaction: { reference: p.ref } });
  assert.equal((await user(u)).planTier, 'free');
  await applyPaystackReversal({}); await applyPaystackReversal({ reference: { $ne: null } });
});
test('access an administrator gave for good is not touched by a refund', { skip }, async () => {
  const u = await buyer({ planTier: 'pro', subscriptionStatus: 'active' }), p = await pay(u, 'paystack', 'monthly', { status: 'succeeded' });
  says[`/verify/${p.ref}`] = { status: true, data: { status: 'reversed' } };
  await applyPaystackReversal({ transaction_reference: p.ref });
  assert.equal((await user(u)).planTier, 'pro');
});

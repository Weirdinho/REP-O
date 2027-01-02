/**
 * Stripe (USD) and Paystack (NGN) hosted checkout. Pro access is granted only after the
 * provider confirms the money was received, never on the word of the browser.
 */
import crypto from 'node:crypto';
import { config } from '../config.ts';
import { safeEqual } from '../auth.ts';
import { HttpError } from '../utils/http.ts';
import { PaymentModel, UserModel } from '../models/index.ts';
import { logSecurity } from '../utils/log.ts';
import { notify } from './notifications.ts';
import { recomputeUserEntitlement } from './storeBilling.ts';

async function providerRequest(url: string, secret: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${secret}`, ...(init.headers ?? {}) },
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json?.status === false) {
    console.error('Payment provider error', res.status, json?.error?.message ?? json?.message);
    throw new HttpError(502, 'The payment provider could not process this request. Please try again.');
  }
  return json;
}

export async function createCheckout(params: {
  provider: 'stripe' | 'paystack';
  interval: 'monthly' | 'yearly';
  amount: number;
  user: { id: string; name: string; email: string };
  returnUrl: string;
}): Promise<string> {
  const { provider, interval, amount, user, returnUrl } = params;
  const planLabel = `REPWISE Pro · ${interval === 'yearly' ? 'Annual' : 'Monthly'}`;
  const payment = new PaymentModel({
    userId: user.id,
    userName: user.name,
    provider,
    interval,
    amount,
    currency: provider === 'paystack' ? 'NGN' : 'USD',
    planLabel,
  });

  let checkoutUrl: string;
  if (provider === 'stripe') {
    const form = new URLSearchParams({
      mode: 'payment',
      success_url: `${returnUrl}/?checkout=success&reference={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnUrl}/?checkout=cancelled`,
      client_reference_id: user.id,
      customer_email: user.email,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(Math.round(amount * 100)),
      'line_items[0][price_data][product_data][name]': planLabel,
      'metadata[paymentId]': String(payment._id),
    });
    const session = await providerRequest('https://api.stripe.com/v1/checkout/sessions', config.stripeSecretKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    payment.reference = session.id;
    checkoutUrl = session.url;
  } else {
    payment.reference = String(payment._id);
    const tx = await providerRequest('https://api.paystack.co/transaction/initialize', config.paystackSecretKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: user.email,
        amount: Math.round(amount * 100),
        currency: 'NGN',
        reference: payment.reference,
        callback_url: `${returnUrl}/?checkout=success`,
      }),
    });
    checkoutUrl = tx.data.authorization_url;
  }

  await payment.save();
  return checkoutUrl;
}

/** Asks the provider for the truth about a transaction and, if paid, grants access once. */
export async function confirmPayment(reference: string): Promise<boolean> {
  const payment = await PaymentModel.findOne({ reference });
  if (!payment) return false;
  if (payment.status === 'succeeded') return true;
  if (payment.status !== 'pending') return false;

  const expected = Math.round(payment.amount * 100);
  if (payment.provider === 'stripe') {
    const s = await providerRequest(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(reference)}`,
      config.stripeSecretKey
    );
    if (s.payment_status !== 'paid' || s.amount_total !== expected || s.currency !== 'usd') return false;
    if (typeof s.payment_intent === 'string') payment.providerRef = s.payment_intent;
    // A session stays "paid" after the money was given back. Somebody who never returned from the payment page could come back for Pro after a refund.
    if (payment.providerRef && Date.now() - new Date(payment.createdAt as Date).getTime() > 3_600_000) {
      const pi = await providerRequest(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(payment.providerRef)}?expand[]=latest_charge`, config.stripeSecretKey);
      if (pi.latest_charge?.refunded === true || pi.latest_charge?.disputed === true) {
        await PaymentModel.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status: 'refunded', providerRef: payment.providerRef, reversedAt: new Date(), reversedFor: pi.latest_charge.refunded ? 'refund' : 'dispute' } });
        return false;
      }
    }
  } else {
    const r = await providerRequest(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      config.paystackSecretKey
    );
    if (r.data?.status !== 'success' || r.data.amount !== expected || r.data.currency !== 'NGN') return false;
  }

  const user = await UserModel.findById(payment.userId);
  if (user) {
    // Extend from the end of time already paid for on the web, so renewing early does not lose days.
    // (`proUntil` can be later than that when an App Store or Google Play subscription is also running.)
    const webBase = user.webProUntil ?? (user.storeProUntil ? undefined : user.proUntil);
    const from = webBase && webBase > new Date() ? new Date(webBase) : new Date(), start = from.getTime();
    if (payment.interval === 'yearly') from.setUTCFullYear(from.getUTCFullYear() + 1);
    else from.setUTCMonth(from.getUTCMonth() + 1);
    payment.accessMs = from.getTime() - start;
    // The filter makes this idempotent when the webhook and the browser redirect race.
    const applied = await UserModel.updateOne(
      { _id: user._id, appliedPaymentIds: { $ne: payment._id } },
      {
        $set: {
          planTier: 'pro',
          subscriptionStatus: 'active',
          billingInterval: payment.interval,
          proUntil: from,
          webProUntil: from,
        },
        $push: { appliedPaymentIds: payment._id },
      }
    );
    // With a store subscription also running, the latest end date across both wins. No-op for web-only accounts.
    if (applied.modifiedCount > 0) await recomputeUserEntitlement(String(user._id));
    if (applied.modifiedCount > 0) {
      await notify(String(user._id), {
        category: 'billing',
        title: 'Payment received: REPWISE Pro is active',
        body: `Your Pro access runs until ${from.toISOString().slice(0, 10)}.`,
        link: { tab: 'pricing' },
        dedupeKey: `payment:${payment._id}`,
      });
    }
  }
  // Only from "pending": a refund that was recorded in the meantime stays.
  await PaymentModel.updateOne({ _id: payment._id, status: 'pending' }, { $set: { status: 'succeeded', ...(payment.providerRef ? { providerRef: payment.providerRef } : {}), ...(payment.accessMs ? { accessMs: payment.accessMs } : {}) } });
  return true;
}

// ---------- money that went back ----------
const DAY = 86_400_000;
const webEnd = (u: any): Date | undefined => u.webProUntil ?? (u.storeProUntil ? undefined : u.proUntil) ?? undefined;

/** Takes back the access one payment gave, once. What other payments, a store subscription or an administrator gave stays. */
export async function reversePayment(paymentId: string, why: 'refund' | 'dispute'): Promise<boolean> {
  const payment = await PaymentModel.findById(paymentId).lean<any>();
  if (!payment || payment.status === 'refunded') return false;
  let taken = 0;
  const user = await UserModel.findOne({ _id: payment.userId, appliedPaymentIds: paymentId }).lean<any>();
  if (user) {
    const end = webEnd(user), now = Date.now();
    if (end) {
      const until = Math.max(now, end.getTime() - (payment.accessMs ?? (payment.interval === 'yearly' ? 365 : 30) * DAY));
      taken = Math.max(0, end.getTime() - until);
      const over = until <= now;
      const r = await UserModel.updateOne({ _id: user._id, appliedPaymentIds: paymentId }, {
        $pull: { appliedPaymentIds: paymentId },
        ...(over ? { $set: { planTier: 'free', subscriptionStatus: 'free' }, $unset: { proUntil: 1, webProUntil: 1, billingInterval: 1 } } : { $set: { proUntil: new Date(until), webProUntil: new Date(until) } }),
      });
      if (!r.modifiedCount) return false; // another delivery of the same event was faster
      await recomputeUserEntitlement(String(user._id));
      await notify(String(user._id), {
        category: 'billing',
        title: why === 'refund' ? 'Your payment was refunded' : 'Your payment is disputed',
        body: over ? 'The Pro access it paid for has ended.' : `Your Pro access now runs until ${new Date(until).toISOString().slice(0, 10)}.`,
        link: { tab: 'pricing' },
        dedupeKey: `reversed:${paymentId}:${why}`,
      });
    }
  }
  await PaymentModel.updateOne({ _id: paymentId, status: { $ne: 'refunded' } }, { $set: { status: 'refunded', reversedAt: new Date(), reversedFor: why, takenMs: taken } });
  logSecurity('payment-reversed', null, { payment: paymentId, why });
  return true;
}

/** A dispute that was won: the time that was taken away comes back. */
export async function restorePayment(paymentId: string): Promise<boolean> {
  const payment = await PaymentModel.findOneAndUpdate({ _id: paymentId, status: 'refunded', reversedFor: 'dispute' }, { $set: { status: 'succeeded' }, $unset: { reversedAt: 1, reversedFor: 1, takenMs: 1 } }).lean<any>();
  if (!payment?.takenMs) return Boolean(payment);
  const user = await UserModel.findById(payment.userId).lean<any>();
  if (!user) return true;
  const end = webEnd(user), until = new Date(Math.max(Date.now(), end?.getTime() ?? 0) + payment.takenMs);
  const r = await UserModel.updateOne({ _id: user._id, appliedPaymentIds: { $ne: paymentId } }, { $set: { planTier: 'pro', subscriptionStatus: 'active', billingInterval: payment.interval, proUntil: until, webProUntil: until }, $push: { appliedPaymentIds: paymentId } });
  if (r.modifiedCount) {
    await recomputeUserEntitlement(String(user._id));
    await notify(String(user._id), { category: 'billing', title: 'REPWISE Pro is active again', body: `The dispute is settled. Your Pro access runs until ${until.toISOString().slice(0, 10)}.`, link: { tab: 'pricing' }, dedupeKey: `restored:${paymentId}` });
  }
  return true;
}

async function stripePaymentId(intent: unknown): Promise<string | null> {
  if (typeof intent !== 'string' || !/^pi_\w+$/.test(intent)) return null;
  const known = await PaymentModel.findOne({ providerRef: intent }).select('_id').lean();
  if (known) return String(known._id);
  // Paid before this was recorded: Stripe knows which checkout it belonged to.
  const list = await providerRequest(`https://api.stripe.com/v1/checkout/sessions?payment_intent=${intent}&limit=1`, config.stripeSecretKey);
  const found = list.data?.[0]?.id ? await PaymentModel.findOne({ reference: String(list.data[0].id) }).select('_id').lean() : null;
  return found ? String(found._id) : null;
}

/** Events only say where to look. What happened is asked from Stripe, so late or repeated events cannot undo something newer. */
export async function applyStripeReversal(type: string, object: any): Promise<void> {
  if (type === 'charge.refunded' && /^(ch|py)_\w+$/.test(String(object?.id))) {
    const charge = await providerRequest(`https://api.stripe.com/v1/charges/${object.id}`, config.stripeSecretKey);
    const id = charge.refunded === true ? await stripePaymentId(charge.payment_intent) : null; // false for a part of the amount: the access stays
    if (id) await reversePayment(id, 'refund');
  } else if (type.startsWith('charge.dispute.') && /^(du|dp)_\w+$/.test(String(object?.id))) {
    const dispute = await providerRequest(`https://api.stripe.com/v1/disputes/${object.id}`, config.stripeSecretKey), status = String(dispute.status);
    if (status.startsWith('warning_')) return; // only a question from the bank, no money has moved
    const id = await stripePaymentId(dispute.payment_intent);
    if (id) await (status === 'won' ? restorePayment(id) : reversePayment(id, 'dispute'));
  }
}

/** Paystack reports a transaction as "reversed" once it was refunded in full or a dispute was lost. */
export async function applyPaystackReversal(data: any): Promise<void> {
  const reference = [data?.transaction_reference, data?.transaction?.reference, data?.reference].find((r) => typeof r === 'string' && r);
  const payment = reference ? await PaymentModel.findOne({ reference: String(reference) }).select('_id').lean() : null;
  if (!payment) return;
  const r = await providerRequest(`https://api.paystack.co/transaction/verify/${encodeURIComponent(String(reference))}`, config.paystackSecretKey);
  if (r.data?.status === 'reversed') await reversePayment(String(payment._id), 'refund');
}

export function verifyStripeSignature(rawBody: Buffer, header: string): boolean {
  if (!config.stripeWebhookSecret) return false;
  const parts = header.split(',').map((p) => p.split('='));
  const timestamp = parts.find(([k]) => k === 't')?.[1];
  if (!/^\d{9,11}$/.test(timestamp ?? '') || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const expected = crypto
    .createHmac('sha256', config.stripeWebhookSecret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest('hex');
  return parts.some(([k, v]) => k === 'v1' && safeEqual(v ?? '', expected));
}

export function verifyPaystackSignature(rawBody: Buffer, header: string): boolean {
  if (!config.paystackSecretKey) return false;
  return safeEqual(header, crypto.createHmac('sha512', config.paystackSecretKey).update(rawBody).digest('hex'));
}

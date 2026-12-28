/**
 * Stripe (USD) and Paystack (NGN) hosted checkout. Pro access is granted only after the
 * provider confirms the money was received, never on the word of the browser.
 */
import crypto from 'node:crypto';
import { config } from '../config.ts';
import { safeEqual } from '../auth.ts';
import { HttpError } from '../utils/http.ts';
import { PaymentModel, UserModel } from '../models/index.ts';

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

import { notify } from './notifications.ts';
import { recomputeUserEntitlement } from './storeBilling.ts';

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
    const from = webBase && webBase > new Date() ? new Date(webBase) : new Date();
    if (payment.interval === 'yearly') from.setUTCFullYear(from.getUTCFullYear() + 1);
    else from.setUTCMonth(from.getUTCMonth() + 1);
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
  payment.status = 'succeeded';
  await payment.save();
  return true;
}

export function verifyStripeSignature(rawBody: Buffer, header: string): boolean {
  if (!config.stripeWebhookSecret) return false;
  const parts = header.split(',').map((p) => p.split('='));
  const timestamp = parts.find(([k]) => k === 't')?.[1];
  if (!timestamp || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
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

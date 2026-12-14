import type { Request } from 'express';
import type { AuthedRequest } from '../auth.ts';
import { PaymentModel, UserModel } from '../models/index.ts';
import { getPricingConfig, listPayments, serializeUser } from '../repository.ts';
import { getPlatformIntegrations } from '../services/integrations.ts';
import {
  confirmPayment,
  createCheckout,
  verifyPaystackSignature,
  verifyStripeSignature,
} from '../services/payments.ts';
import { HttpError, originOf, route, text } from '../utils/http.ts';

type RawRequest = Request & { rawBody?: Buffer };

export const getSubscription = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  res.json({
    planTier: user.planTier,
    subscriptionStatus: user.subscriptionStatus,
    billingInterval: user.billingInterval ?? 'monthly',
    pricing: await getPricingConfig(),
    integrations: getPlatformIntegrations(),
    payments: await listPayments(user.id),
  });
});

export const startCheckout = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const provider = req.body?.provider === 'paystack' ? 'paystack' : 'stripe';
  const interval = req.body?.interval === 'yearly' ? 'yearly' : 'monthly';
  const integrations = getPlatformIntegrations();
  const label = provider === 'paystack' ? 'Paystack' : 'Stripe';

  if (user.isSample) throw new HttpError(403, 'Create a free account to subscribe. This is a sample profile.');
  if (!(provider === 'paystack' ? integrations.paystackConfigured : integrations.stripeConfigured)) {
    throw new HttpError(503, `${label} checkout is not available yet. Please try again later.`, {
      configured: false,
      provider,
    });
  }

  const pricing = await getPricingConfig();
  const amount =
    provider === 'paystack'
      ? interval === 'yearly'
        ? pricing.ngnYearly
        : pricing.ngnMonthly
      : interval === 'yearly'
        ? pricing.usdYearly
        : pricing.usdMonthly;

  const checkoutUrl = await createCheckout({ provider, interval, amount, user, returnUrl: originOf(req) });
  res.json({ checkoutUrl });
});

/** Called when the provider sends the athlete back to the app. */
export const verifyCheckout = route(async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const reference = text(req.body?.reference, 200);
  if (!(await PaymentModel.exists({ reference, userId }))) throw new HttpError(404, 'Payment not found.');
  const paid = await confirmPayment(reference);
  res.json({ paid, user: serializeUser(await UserModel.findById(userId)), payments: await listPayments(userId) });
});

export const cancelSubscription = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  // Time already paid for is kept until it runs out; nothing renews automatically.
  // Trials and complimentary access end immediately.
  const keepsPaidTime = Boolean(user.proUntil && user.billingInterval && user.subscriptionStatus !== 'trial');
  const updated = await UserModel.findByIdAndUpdate(
    user.id,
    keepsPaidTime
      ? { $set: { subscriptionStatus: 'cancelled' } }
      : { $set: { planTier: 'free', subscriptionStatus: 'cancelled' }, $unset: { proUntil: 1 } },
    { returnDocument: 'after' },
  );
  res.json({ user: serializeUser(updated) });
});

export const stripeWebhook = route(async (req: RawRequest, res) => {
  if (!req.rawBody || !verifyStripeSignature(req.rawBody, String(req.headers['stripe-signature'] ?? ''))) {
    throw new HttpError(400, 'Invalid signature.');
  }
  if (String(req.body?.type).startsWith('checkout.session.')) {
    await confirmPayment(text(req.body?.data?.object?.id, 200));
  }
  res.json({ received: true });
});

export const paystackWebhook = route(async (req: RawRequest, res) => {
  if (!req.rawBody || !verifyPaystackSignature(req.rawBody, String(req.headers['x-paystack-signature'] ?? ''))) {
    throw new HttpError(400, 'Invalid signature.');
  }
  if (req.body?.event === 'charge.success') await confirmPayment(text(req.body?.data?.reference, 200));
  res.json({ received: true });
});

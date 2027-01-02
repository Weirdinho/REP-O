import type { Request, Response } from 'express';
import type { AuthedRequest } from '../auth.ts';
import { PaymentModel, UserModel } from '../models/index.ts';
import { getPricingConfig, listPayments, serializeUser } from '../repository.ts';
import { getPlatformIntegrations } from '../services/integrations.ts';
import {
  applyPaystackReversal,
  applyStripeReversal,
  confirmPayment,
  createCheckout,
  verifyPaystackSignature,
  verifyStripeSignature,
} from '../services/payments.ts';
import { HttpError, originOf, route, text } from '../utils/http.ts';
import { config } from '../config.ts';
import { safeEqual } from '../auth.ts';
import { applyRevenueCatEvent, entitlementFor, isStoreBillingEnabled, recomputeUserEntitlement, syncFromRevenueCat } from '../services/storeBilling.ts';
import { notify } from '../services/notifications.ts';
import { logSecurity } from '../utils/log.ts';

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
    // Computed here from every source (web payments, App Store, Google Play, grants). The apps only display it.
    entitlement: await entitlementFor(user.id),
    store: { enabled: isStoreBillingEnabled(), entitlementId: config.revenueCatEntitlementId },
  });
});

/**
 * The app calls this right after a store purchase or "Restore purchases". The request carries no proof and grants nothing:
 * the server asks RevenueCat what the person owns and applies only that. Without a RevenueCat secret key it can only
 * re-read what the webhook already recorded.
 */
export const syncNativeSubscription = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  if (user.isSample) throw new HttpError(403, 'Create a free account to subscribe. This is a sample profile.');
  let verified = false;
  try {
    verified = await syncFromRevenueCat(user.id);
  } catch (err) {
    throw new HttpError(502, (err as Error).message || 'Could not confirm your subscription right now. Please try again.');
  }
  if (!verified) await recomputeUserEntitlement(user.id);
  res.json({
    verified,
    entitlement: await entitlementFor(user.id),
    user: serializeUser(await UserModel.findById(user.id)),
  });
});

/** RevenueCat posts every subscription event here, with the shared secret in the Authorization header. */
export const revenueCatWebhook = route(async (req: Request, res: Response) => {
  const secret = config.revenueCatWebhookSecret;
  if (!secret) throw new HttpError(503, 'Store billing is not configured.');
  const header = String(req.headers.authorization ?? '').trim();
  const given = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : header;
  if (!given || !safeEqual(given, secret)) {
    logSecurity('webhook-refused', req, { from: 'revenuecat' });
    throw new HttpError(401, 'Invalid authorization.');
  }
  const outcome = await applyRevenueCatEvent(req.body?.event ?? {});
  res.json({ received: true, outcome });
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

  // The mobile app asks for a return address that bounces back into the app (see appCheckoutReturn).
  const returnUrl = req.body?.client === 'app' ? `${originOf(req)}/api/app-return` : originOf(req);
  const checkoutUrl = await createCheckout({ provider, interval, amount, user, returnUrl });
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

/** Payment pages send people here afterwards; it forwards them into the mobile app, which then confirms the payment. */
export const appCheckoutReturn = (req: Request, res: Response) => {
  const params = new URLSearchParams();
  for (const key of ['checkout', 'reference', 'trxref'] as const) {
    const value = text(req.query[key], 200);
    if (value) params.set(key, value);
  }
  res.redirect(`repwise://checkout?${params.toString()}`);
};

export const cancelSubscription = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  // Store subscriptions can only be cancelled in the store; pretending otherwise would keep charging the person.
  const ent = await entitlementFor(user.id);
  if (ent.active && (ent.source === 'app_store' || ent.source === 'play_store')) {
    throw new HttpError(409, `This subscription is managed in ${ent.source === 'app_store' ? 'the App Store' : 'Google Play'}. Cancel it there and you will keep Pro until ${ent.until?.slice(0, 10) ?? 'the end of the period'}.`, { manageUrl: ent.manageUrl });
  }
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
  await notify(user.id, {
    category: 'billing',
    title: 'Subscription cancelled',
    body: keepsPaidTime ? `You keep Pro until ${user.proUntil?.slice(0, 10)}. Nothing renews automatically.` : 'Your Pro access has ended.',
    link: { tab: 'pricing' },
    dedupeKey: `cancel:${user.id}:${new Date().toISOString().slice(0, 10)}`,
  });
  res.json({ user: serializeUser(updated) });
});

export const stripeWebhook = route(async (req: RawRequest, res) => {
  if (!req.rawBody || !verifyStripeSignature(req.rawBody, String(req.headers['stripe-signature'] ?? ''))) {
    logSecurity('webhook-refused', req, { from: 'stripe' });
    throw new HttpError(400, 'Invalid signature.');
  }
  const type = String(req.body?.type);
  if (type.startsWith('checkout.session.')) await confirmPayment(text(req.body?.data?.object?.id, 200));
  else if (type.startsWith('charge.')) await applyStripeReversal(type, req.body?.data?.object);
  res.json({ received: true });
});

export const paystackWebhook = route(async (req: RawRequest, res) => {
  if (!req.rawBody || !verifyPaystackSignature(req.rawBody, String(req.headers['x-paystack-signature'] ?? ''))) {
    logSecurity('webhook-refused', req, { from: 'paystack' });
    throw new HttpError(400, 'Invalid signature.');
  }
  const event = req.body?.event;
  if (event === 'charge.success') await confirmPayment(text(req.body?.data?.reference, 200));
  else if (event === 'refund.processed' || event === 'charge.dispute.resolve') await applyPaystackReversal(req.body?.data);
  res.json({ received: true });
});

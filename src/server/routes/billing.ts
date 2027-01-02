import { Router } from 'express';
import {
  appCheckoutReturn,
  cancelSubscription,
  getSubscription,
  paystackWebhook,
  revenueCatWebhook,
  syncNativeSubscription,
  startCheckout,
  stripeWebhook,
  verifyCheckout,
} from '../controllers/billingController.ts';
import { requireUser } from '../middleware/auth.ts';
import { network, rateLimit } from '../middleware/rateLimit.ts';

export const billingRouter = Router();

billingRouter.get('/subscriptions/me', requireUser, getSubscription);
billingRouter.get('/app-return', appCheckoutReturn);
billingRouter.post('/subscriptions/checkout', requireUser, rateLimit(20, 60 * 60_000), startCheckout);
billingRouter.post('/subscriptions/verify', requireUser, rateLimit(30, 10 * 60_000), verifyCheckout);
billingRouter.post('/subscriptions/cancel', requireUser, rateLimit(20, 60 * 60_000), cancelSubscription);
billingRouter.post('/subscriptions/native/sync', requireUser, rateLimit(20, 10 * 60_000), syncNativeSubscription);
const webhookLimit = rateLimit(300, 60_000, network);
billingRouter.post('/webhooks/stripe', webhookLimit, stripeWebhook);
billingRouter.post('/webhooks/paystack', webhookLimit, paystackWebhook);
billingRouter.post('/webhooks/revenuecat', webhookLimit, revenueCatWebhook);

import { Router } from 'express';
import {
  appCheckoutReturn,
  cancelSubscription,
  getSubscription,
  paystackWebhook,
  startCheckout,
  stripeWebhook,
  verifyCheckout,
} from '../controllers/billingController.ts';
import { requireUser } from '../middleware/auth.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const billingRouter = Router();

billingRouter.get('/subscriptions/me', requireUser, getSubscription);
billingRouter.get('/app-return', appCheckoutReturn);
billingRouter.post('/subscriptions/checkout', requireUser, rateLimit(20, 60 * 60_000), startCheckout);
billingRouter.post('/subscriptions/verify', requireUser, rateLimit(30, 10 * 60_000), verifyCheckout);
billingRouter.post('/subscriptions/cancel', requireUser, cancelSubscription);
billingRouter.post('/webhooks/stripe', stripeWebhook);
billingRouter.post('/webhooks/paystack', paystackWebhook);

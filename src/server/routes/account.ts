import { Router } from 'express';
import { deletionInfo, exportData, setAnalyticsConsent, removeAccount, requestDeletionCode } from '../controllers/accountController.ts';
import { requireUser } from '../middleware/auth.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const accountRouter = Router();
const HOUR = 60 * 60_000;

accountRouter.get('/export', requireUser, rateLimit(10, HOUR), exportData);
accountRouter.get('/delete/info', requireUser, deletionInfo);
accountRouter.post('/delete/code', requireUser, rateLimit(5, 15 * 60_000), requestDeletionCode);
accountRouter.post('/consent', requireUser, rateLimit(60, HOUR), setAnalyticsConsent);
accountRouter.post('/delete', requireUser, rateLimit(10, 15 * 60_000), removeAccount);

/** Public: where people can send privacy and support requests. Empty until the operator sets SUPPORT_EMAIL. */
accountRouter.get('/contact', (_req, res) => {
  res.json({ email: (process.env.SUPPORT_EMAIL ?? '').trim() });
});

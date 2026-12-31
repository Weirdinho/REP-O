import { Router } from 'express';
import { changePassword, deletionInfo, getSecurity, signOutOthers, exportData, removeAccount, requestDeletionCode } from '../controllers/accountController.ts';
import { requireUser } from '../middleware/auth.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const accountRouter = Router();
const HOUR = 60 * 60_000;

accountRouter.get('/export', requireUser, rateLimit(10, HOUR), exportData);
accountRouter.get('/security', requireUser, getSecurity);
accountRouter.post('/password', requireUser, rateLimit(10, 15 * 60_000), changePassword);
accountRouter.post('/sign-out-others', requireUser, rateLimit(10, 15 * 60_000), signOutOthers);
accountRouter.get('/delete/info', requireUser, deletionInfo);
accountRouter.post('/delete/code', requireUser, rateLimit(5, 15 * 60_000), requestDeletionCode);
accountRouter.post('/delete', requireUser, rateLimit(10, 15 * 60_000), removeAccount);

/** Public: where people can send privacy and support requests. Empty until the operator sets SUPPORT_EMAIL. */
accountRouter.get('/contact', (_req, res) => {
  res.json({ email: (process.env.SUPPORT_EMAIL ?? '').trim() });
});

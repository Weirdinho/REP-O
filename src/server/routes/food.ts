import { Router } from 'express';
import { lookupBarcode } from '../controllers/barcodeController.ts';
import { requireUser } from '../middleware/auth.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const foodRouter = Router();
// Product lookups call a third-party service, so each person is limited.
foodRouter.get('/barcode/:code', requireUser, rateLimit(60, 10 * 60_000, (req: any) => req.authUser?.id ?? ''), lookupBarcode);

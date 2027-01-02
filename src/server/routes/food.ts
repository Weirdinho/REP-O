import { Router } from 'express';
import { recognizeFood } from '../controllers/recognitionController.ts';
import { requireUser } from '../middleware/auth.ts';
import { largeJson } from '../middleware/input.ts';
import { rateLimit } from '../middleware/rateLimit.ts';

export const foodRouter = Router();
// Photo recognition costs money per call: short-term limit here, daily allowance in the controller.
foodRouter.post('/recognize', requireUser, rateLimit(12, 10 * 60_000), largeJson('2mb'), recognizeFood);

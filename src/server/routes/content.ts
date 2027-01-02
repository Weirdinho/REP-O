import { Router } from 'express';
import { getContent, recordEngagement, toggleFavorite } from '../controllers/contentController.ts';
import { optionalUser, requireUser } from '../middleware/auth.ts';
import { network, rateLimit } from '../middleware/rateLimit.ts';

export const contentRouter = Router();

const engagementLimit = rateLimit(60, 60_000, network);

contentRouter.get('/', optionalUser, getContent);
contentRouter.post('/:id/favorite', requireUser, toggleFavorite);
contentRouter.post('/:id/view', engagementLimit, recordEngagement('views'));
contentRouter.post('/:id/complete', engagementLimit, recordEngagement('completions'));
contentRouter.post('/:id/click', engagementLimit, recordEngagement('clicks'));

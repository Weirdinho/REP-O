import { Router } from 'express';
import { createCardio, deleteCardio, getCardioAnalytics, getCardioGoals, getCardioSummary, listCardio, saveCardioGoals } from '../controllers/cardioController.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';

export const cardioRouter = Router();
cardioRouter.use(requireUser);
cardioRouter.post('/', createCardio);
cardioRouter.get('/', listCardio);
cardioRouter.get('/summary', getCardioSummary);
cardioRouter.get('/goals', getCardioGoals);
cardioRouter.put('/goals', saveCardioGoals);
cardioRouter.get('/analytics', requirePro('Advanced cardio analytics'), getCardioAnalytics);
cardioRouter.delete('/:id', deleteCardio);

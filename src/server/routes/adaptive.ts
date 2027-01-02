import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AuthedRequest } from '../auth.ts';
import {
  getReadiness,
  getRecoveryOverview,
  getTrainingInsights,
  getWeeklyReview,
  getRecommendationHistory,
  getRecommendations,
  getRecoveryHistory,
  respondToRecommendation,
  saveCheckIn,
} from '../controllers/adaptiveController.ts';
import { getToday, updateLayout } from '../controllers/todayController.ts';
import { createProgramme, endProgramme, getProgramme } from '../controllers/programmeController.ts';
import { isGeminiConfigured } from '../gemini.ts';
import { requirePro, requireUser } from '../middleware/auth.ts';
import { aiCeiling, aiLimit, aiNetworkLimit } from './ai.ts';

export const adaptiveRouter = Router();

/** The AI explanation costs money, so it shares the hourly AI limits (only when it can actually run: Pro, Gemini configured). */
const explainLimit = (req: Request, res: Response, next: NextFunction): void => {
  const wants = req.query.explain === 'true' || req.query.explain === '1';
  if (!wants || (req as AuthedRequest).authUser?.planTier !== 'pro' || !isGeminiConfigured()) return next();
  aiNetworkLimit(req, res, (err?: unknown) => (err ? next(err) : aiLimit(req, res, (e?: unknown) => (e ? next(e) : aiCeiling(req, res, next)))));
};

adaptiveRouter.get('/training/recommendations', requireUser, explainLimit, getRecommendations);
adaptiveRouter.get('/training/recommendations/history', requireUser, getRecommendationHistory);
adaptiveRouter.post('/training/recommendations/:id/respond', requireUser, respondToRecommendation);

adaptiveRouter.get('/training/insights', requireUser, getTrainingInsights);
adaptiveRouter.get('/training/weekly-review', requireUser, explainLimit, getWeeklyReview);

adaptiveRouter.get('/training/programme', requireUser, getProgramme);
adaptiveRouter.post('/training/programme', requireUser, requirePro('programmes'), createProgramme);
adaptiveRouter.delete('/training/programme', requireUser, endProgramme);

adaptiveRouter.post('/recovery/checkin', requireUser, saveCheckIn);
adaptiveRouter.get('/today', requireUser, getToday);
adaptiveRouter.put('/today/layout', requireUser, updateLayout);
adaptiveRouter.get('/recovery/readiness', requireUser, getReadiness);
adaptiveRouter.get('/recovery/overview', requireUser, getRecoveryOverview);
adaptiveRouter.get('/recovery/history', requireUser, requirePro('recovery_history'), getRecoveryHistory);

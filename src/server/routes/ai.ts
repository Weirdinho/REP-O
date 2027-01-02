import { Router } from 'express';
import {
  askCoach,
  streamCoach,
  deleteConversation,
  generateWorkoutPlan,
  getConversations,
  getSuggestions,
} from '../controllers/aiController.ts';
import { requireUser } from '../middleware/auth.ts';
import { network, rateLimit } from '../middleware/rateLimit.ts';
import { planLimits } from '../services/entitlements.ts';
import { withinAiCeiling } from '../services/aiCeiling.ts';
import { route } from '../utils/http.ts';

export const aiRouter = Router();

// Each call costs money, so usage is capped per signed-in athlete.
export const aiLimit = rateLimit(planLimits.aiRequestsPerHour, 60 * 60_000, undefined, (minutes) => ({
  error: `You have used your ${planLimits.aiRequestsPerHour} AI requests for this hour. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}. The limit is the same on Free and Pro.`,
  code: 'AI_LIMIT',
}));

// A second cap per network, so creating many accounts does not lift it. Wide enough for a gym or a mobile network whose customers share one address.
export const aiNetworkLimit = rateLimit(150, 60 * 60_000, network);

/** The daily total of everybody, see services/aiCeiling.ts. */
export const aiCeiling = route(async (req, _res, next) => { await withinAiCeiling(req); next(); });

aiRouter.post('/workout-plan', requireUser, aiNetworkLimit, aiLimit, aiCeiling, generateWorkoutPlan);
aiRouter.get('/conversations', requireUser, getConversations);
aiRouter.get('/suggestions', requireUser, getSuggestions);
aiRouter.post('/coach', requireUser, aiNetworkLimit, aiLimit, aiCeiling, askCoach);
aiRouter.post('/coach/stream', requireUser, aiNetworkLimit, aiLimit, aiCeiling, streamCoach);
aiRouter.delete('/conversations/:id', requireUser, deleteConversation);

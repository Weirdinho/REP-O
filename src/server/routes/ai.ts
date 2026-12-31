import { Router } from 'express';
import type { AuthedRequest } from '../auth.ts';
import {
  askCoach,
  streamCoach,
  deleteConversation,
  generateWorkoutPlan,
  getConversations,
  getSuggestions,
} from '../controllers/aiController.ts';
import { requireUser } from '../middleware/auth.ts';
import { rateLimit } from '../middleware/rateLimit.ts';
import { planLimits } from '../services/entitlements.ts';

export const aiRouter = Router();

// Each call costs money, so usage is capped per signed-in athlete.
export const aiLimit = rateLimit(planLimits.aiRequestsPerHour, 60 * 60_000, (req) => (req as AuthedRequest).authUser?.id ?? '', (minutes) => ({
  error: `You have used your ${planLimits.aiRequestsPerHour} AI requests for this hour. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}. The limit is the same on Free and Pro.`,
  code: 'AI_LIMIT',
}));

// A second cap per network, so creating many accounts or sample profiles does not lift it.
export const aiNetworkLimit = rateLimit(90, 60 * 60_000);

aiRouter.post('/workout-plan', requireUser, aiNetworkLimit, aiLimit, generateWorkoutPlan);
aiRouter.get('/conversations', requireUser, getConversations);
aiRouter.get('/suggestions', requireUser, getSuggestions);
aiRouter.post('/coach', requireUser, aiNetworkLimit, aiLimit, askCoach);
aiRouter.post('/coach/stream', requireUser, aiNetworkLimit, aiLimit, streamCoach);
aiRouter.delete('/conversations/:id', requireUser, deleteConversation);

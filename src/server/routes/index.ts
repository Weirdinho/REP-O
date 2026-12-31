/** Every API router and where it is mounted, in matching order. server.ts mounts this list and the access test walks it. */
import type { Router } from 'express';
import { adminRouter, studioRouter } from './admin.ts';
import { adaptiveRouter } from './adaptive.ts';
import { aiRouter } from './ai.ts';
import { accountRouter } from './account.ts';
import { authRouter } from './auth.ts';
import { billingRouter } from './billing.ts';
import { contentRouter } from './content.ts';
import { cardioRouter } from './cardio.ts';
import { badgesRouter, challengesRouter, duelsRouter, gamificationRouter, leaderboardRouter, mobilityRouter, notificationsRouter } from './engagement.ts';
import { foodRouter } from './food.ts';
import { mealsRouter } from './meals.ts';
import { nutritionRouter } from './nutrition.ts';
import { trainingRouter } from './training.ts';
import { muscleMapRouter } from './muscleMap.ts';

export const API_ROUTES: ReadonlyArray<readonly [path: string, router: Router]> = [
  ['/api/auth', authRouter],
  ['/api/account', accountRouter],
  ['/api/content', contentRouter],
  ['/api/admin', adminRouter],
  ['/api/ai/studio', studioRouter],
  ['/api/ai', aiRouter],
  ['/api/nutrition', nutritionRouter],
  ['/api/food', foodRouter],
  ['/api/meals', mealsRouter],
  ['/api/cardio', cardioRouter],
  ['/api/notifications', notificationsRouter],
  ['/api/challenges', challengesRouter],
  ['/api/badges', badgesRouter],
  ['/api/gamification', gamificationRouter],
  ['/api/duels', duelsRouter],
  ['/api/mobility', mobilityRouter],
  ['/api/leaderboard', leaderboardRouter],
  ['/api', billingRouter],
  ['/api', adaptiveRouter],
  ['/api/progress/muscle-map', muscleMapRouter],
  ['/api', trainingRouter],
];

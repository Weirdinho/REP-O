/** Route guards for athletes and administrators. */

import type { NextFunction, Response } from 'express';
import type { PlanFeatureId } from '../../data/planFeatures.ts';
import { proRequired } from '../services/entitlements.ts';
import {
  USER_COOKIE_NAME,
  extractToken,
  loadSessionUser,
  verifyMutationOrigin,
} from '../auth.ts';
import type { AuthedRequest } from '../auth.ts';
import { HttpError, route } from '../utils/http.ts';
import { answeredBefore } from './idempotency.ts';
import { withinBudget } from './rateLimit.ts';

/** Guards for the admin area. Who passes is decided in one place, services/adminAccess.ts. */
export { requireAdmin, requireFullAdmin } from '../services/adminAccess.ts';

export const requireUser = route(async (req: AuthedRequest, _res, next) => {
  if (!verifyMutationOrigin(req)) throw new HttpError(403, 'Cross-origin request blocked.');
  if (!extractToken(req, USER_COOKIE_NAME)) throw new HttpError(401, 'Authentication required.');
  const user = await loadSessionUser(req);
  if (!user) throw new HttpError(401, 'Session expired or invalid.');
  req.authUser = user;
  await withinBudget(req, _res);
  // Sent before and already answered (the answer got lost on the way): the same answer again, and no second effect.
  if (await answeredBefore(req, _res)) return;
  next();
});

export const optionalUser = route(async (req: AuthedRequest, _res, next) => {
  req.authUser = (await loadSessionUser(req)) ?? undefined;
  next();
});

/**
 * Gate for REPWISE Pro features. Runs after requireUser. Pro status comes from the account
 * record on the server (loadSessionUser downgrades expired subscriptions), never from the client.
 */
export function requirePro(gate: PlanFeatureId) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    next(req.authUser?.planTier === 'pro' ? undefined : proRequired(gate));
  };
}

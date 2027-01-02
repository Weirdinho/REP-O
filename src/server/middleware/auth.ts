/** Route guards for athletes and administrators. */

import type { NextFunction, Response } from 'express';
import type { PlanFeatureId } from '../../data/planFeatures.ts';
import { proRequired } from '../services/entitlements.ts';
import {
  USER_COOKIE_NAME,
  extractToken,
  loadSessionUser,
  readAdminSession,
  verifyMutationOrigin,
} from '../auth.ts';
import type { AuthedRequest } from '../auth.ts';
import { HttpError, route } from '../utils/http.ts';
import { answeredBefore } from './idempotency.ts';

export const requireUser = route(async (req: AuthedRequest, _res, next) => {
  if (!verifyMutationOrigin(req)) throw new HttpError(403, 'Cross-origin request blocked.');
  if (!extractToken(req, USER_COOKIE_NAME)) throw new HttpError(401, 'Authentication required.');
  const user = await loadSessionUser(req);
  if (!user) throw new HttpError(401, 'Session expired or invalid.');
  req.authUser = user;
  // Sent before and already answered (the answer got lost on the way): the same answer again, and no second effect.
  if (await answeredBefore(req, _res)) return;
  next();
});

export const optionalUser = route(async (req: AuthedRequest, _res, next) => {
  req.authUser = (await loadSessionUser(req)) ?? undefined;
  next();
});

export function requireAdmin(req: AuthedRequest, _res: Response, next: NextFunction): void {
  if (!verifyMutationOrigin(req)) return next(new HttpError(403, 'Cross-origin request blocked.'));
  const role = readAdminSession(req);
  if (!role) return next(new HttpError(401, 'Admin authentication required.'));
  req.adminRole = role;
  next();
}

export function requireFullAdmin(req: AuthedRequest, _res: Response, next: NextFunction): void {
  if (req.adminRole !== 'admin') {
    return next(new HttpError(403, 'Only full administrators can perform this action.'));
  }
  next();
}

/**
 * Gate for REPWISE Pro features. Runs after requireUser. Pro status comes from the account
 * record on the server (loadSessionUser downgrades expired subscriptions), never from the client.
 */
export function requirePro(gate: PlanFeatureId) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    next(req.authUser?.planTier === 'pro' ? undefined : proRequired(gate));
  };
}

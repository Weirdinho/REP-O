/** Reading what people send: how much, when, and what shape. Meaning is checked where it is used. */
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../utils/http.ts';

type Raw = Request & { rawBody?: Buffer };
/** Large bodies are read only after the person is known and the limits were asked, by the routes themselves (`largeJson`). */
const LATER = /^\/api\/(food\/recognize|ai\/studio\/.+|admin\/(?!(login|claim|second-step|logout)\/?$).+)/;
const WEBHOOK = /^\/api\/webhooks\//;

const small = express.json({ limit: '256kb' });
// Payment webhooks prove themselves with a signature over the exact bytes received.
const webhook = express.json({ limit: '1mb', verify: (req, _res, buf) => void ((req as Raw).rawBody = buf) });

export const jsonBody = (req: Request, res: Response, next: NextFunction): void =>
  WEBHOOK.test(req.path) ? webhook(req, res, next) : LATER.test(req.path) ? next() : small(req, res, next);

/** For a route that has already checked who is asking. */
export const largeJson = (limit: '1mb' | '2mb') => {
  const read = express.json({ limit });
  return (req: Request, res: Response, next: NextFunction): void => read(req, res, (err?: unknown) => (err ? next(err) : plainInput(req, res, next)));
};

const MAX_DEPTH = 12;
/** Query operators and prototype names have no business in a request. Controllers convert every value they use; this is the second lock. */
function suspicious(v: unknown, depth = 0): boolean {
  if (v === null || typeof v !== 'object') return false;
  if (depth > MAX_DEPTH) return true;
  if (Array.isArray(v)) return v.some((x) => suspicious(x, depth + 1));
  return Object.keys(v).some((k) => k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype' || suspicious((v as Record<string, unknown>)[k], depth + 1));
}
export function plainInput(req: Request, _res: Response, next: NextFunction): void {
  // Providers sign their own format (RevenueCat uses names that start with "$").
  if (!WEBHOOK.test(req.originalUrl.split('?')[0]) && (suspicious(req.body) || suspicious(req.query))) return next(new HttpError(400, 'The request contains something that is not allowed.'));
  next();
}

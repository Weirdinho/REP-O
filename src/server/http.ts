/**
 * Request validation, error handling and rate limiting.
 */
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';

export class HttpError extends Error {
  status: number;
  extra: Record<string, unknown>;
  constructor(status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

type Handler = (req: any, res: Response, next: NextFunction) => unknown;

/** Express 4 does not catch rejected promises, so async handlers are wrapped. */
export const route =
  (handler: Handler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...err.extra });
  } else if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    res.status(400).json({ error: `Invalid value for ${first?.path ?? 'a field'}.` });
  } else if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({ error: `Invalid value for ${err.path}.` });
  } else if (err?.code === 11000) {
    res.status(409).json({ error: 'A record with these details already exists.' });
  } else if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    res.status(err.status).json({ error: 'The request body could not be read.' });
  } else {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  }
}

export const isEmail = (value: string) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const text = (value: unknown, max = 500): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

export function numberInRange(value: unknown, min: number, max: number, label: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new HttpError(400, `${label} must be between ${min} and ${max}.`);
  }
  return n;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (!allowed.includes(value as T)) throw new HttpError(400, `Unsupported ${label}.`);
  return value as T;
}

/**
 * Fixed-window, per-process limiter. Good enough for a single instance; put a shared
 * limiter at the proxy if the app is scaled horizontally.
 */
export function rateLimit(max: number, windowMs: number, keyOf: (req: Request) => string = () => '') {
  const hits = new Map<string, { count: number; resetAt: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, value] of hits) if (value.resetAt < now) hits.delete(key);
  }, windowMs).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip}|${keyOf(req)}`;
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt < now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
      return;
    }
    next();
  };
}

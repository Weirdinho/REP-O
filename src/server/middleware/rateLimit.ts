import type { NextFunction, Request, Response } from 'express';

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

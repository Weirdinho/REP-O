import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';

/**
 * Fixed-window limiter shared across server instances.
 *
 * Counters live in the `ratelimits` collection (one atomic upsert per request, expired by a TTL index), so limits
 * survive restarts and add up across instances. If the database is unreachable the limiter falls back to
 * per-process memory instead of rejecting everyone, because a limiter outage must not become a sign-in outage.
 * Each limiter gets a stable id from the order it is created in, which is identical on every instance of the same code.
 */
let limiterSeq = 0;
let indexReady: Promise<unknown> | null = null;
const COLLECTION = 'ratelimits';

type Hit = { count: number; resetAt: number };

function memoryHit(store: Map<string, Hit>, key: string, windowMs: number): Hit {
  const now = Date.now();
  let entry = store.get(key);
  if (!entry || entry.resetAt < now) {
    entry = { count: 0, resetAt: now + windowMs };
    store.set(key, entry);
  }
  entry.count += 1;
  return entry;
}

async function sharedHit(key: string, windowMs: number): Promise<Hit> {
  const col = mongoose.connection.collection(COLLECTION);
  indexReady ??= col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => undefined);
  await indexReady;
  const now = new Date();
  const fresh = new Date(now.getTime() + windowMs);
  const doc: any = await col.findOneAndUpdate(
    { _id: key as any },
    [
      {
        $set: {
          count: { $cond: [{ $lt: [{ $ifNull: ['$expiresAt', new Date(0)] }, now] }, 1, { $add: [{ $ifNull: ['$count', 0] }, 1] }] },
          expiresAt: { $cond: [{ $lt: [{ $ifNull: ['$expiresAt', new Date(0)] }, now] }, fresh, '$expiresAt'] },
        },
      },
    ],
    { upsert: true, returnDocument: 'after' },
  );
  const row = doc?.value ?? doc;
  return { count: Number(row?.count) || 1, resetAt: new Date(row?.expiresAt ?? fresh).getTime() };
}

export function rateLimit(max: number, windowMs: number, keyOf: (req: Request) => string = () => '', answer?: (minutes: number) => { error: string; code?: string }) {
  const id = ++limiterSeq;
  const local = new Map<string, Hit>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, value] of local) if (value.resetAt < now) local.delete(key);
  }, windowMs).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${id}|${req.ip}|${keyOf(req)}`;
    const decide = (entry: Hit) => {
      if (entry.count > max) {
        const seconds = Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000));
        res.setHeader('Retry-After', seconds);
        res.status(429).json(answer?.(Math.ceil(seconds / 60)) ?? { error: 'Too many attempts. Please wait a few minutes and try again.' });
        return;
      }
      next();
    };
    if (mongoose.connection.readyState !== 1) return decide(memoryHit(local, key, windowMs));
    sharedHit(key, windowMs).then(decide, () => decide(memoryHit(local, key, windowMs)));
  };
}

/** Test helper: how many limiters exist. */
export const limiterCount = () => limiterSeq;

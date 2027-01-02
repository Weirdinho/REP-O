import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { HttpError } from '../utils/http.ts';
import { networkOfRequest } from '../utils/network.ts';

/**
 * Fixed-window limits shared across server instances.
 *
 * Counters live in the `ratelimits` collection (one atomic upsert per request, expired by a TTL index), so limits
 * survive restarts and add up across instances. If the database is unreachable the limiter falls back to
 * per-process memory instead of rejecting everyone, because a limiter outage must not become a sign-in outage.
 * Each limiter gets a stable id from the order it is created in, which is identical on every instance of the same code.
 * What is counted (an address, an account, an email) is stored only as a hash.
 */
let limiterSeq = 0;
let indexReady: Promise<unknown> | null = null;
const COLLECTION = 'ratelimits';

type Hit = { count: number; resetAt: number };
const local = new Map<string, Hit>();
/** The store must not grow without end either: somebody can arrive from any number of addresses. */
const MOST_KEYS = 200_000;
setInterval(() => { const now = Date.now(); for (const [k, v] of local) if (v.resetAt < now) local.delete(k); }, 60_000).unref();

function memoryHit(key: string, windowMs: number, by = 1): Hit {
  const now = Date.now();
  let entry = local.get(key);
  if (!entry || entry.resetAt < now) {
    entry = { count: 0, resetAt: now + windowMs };
    if (local.size >= MOST_KEYS) local.delete(local.keys().next().value!);
    local.set(key, entry);
  }
  entry.count += by;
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

const hashed = (id: string, what: string) => `${id}|${crypto.createHash('sha256').update(what).digest('base64url').slice(0, 27)}`;
const connected = () => mongoose.connection.readyState === 1;

/** A counter that code can ask directly, for limits that depend on the outcome (only failed sign-ins, say). */
export function counter(name: string, max: number, windowMs: number) {
  const keyOf = (what: string) => hashed(name, what);
  return {
    /** Counts one more. `over`: this one was already too many. */
    async hit(what: string): Promise<{ over: boolean; seconds: number }> {
      const key = keyOf(what), h = connected() ? await sharedHit(key, windowMs).catch(() => memoryHit(key, windowMs)) : memoryHit(key, windowMs);
      return { over: h.count > max, seconds: Math.max(1, Math.ceil((h.resetAt - Date.now()) / 1000)) };
    },
    /** Takes one back: it turned out to be fine. */
    async undo(what: string): Promise<void> {
      const key = keyOf(what);
      if (local.has(key)) memoryHit(key, windowMs, -1);
      if (connected()) await mongoose.connection.collection(COLLECTION).updateOne({ _id: key as any, count: { $gt: 0 } }, { $inc: { count: -1 } }).catch(() => undefined);
    },
    async clear(what: string): Promise<void> {
      const key = keyOf(what);
      local.delete(key);
      if (connected()) await mongoose.connection.collection(COLLECTION).deleteOne({ _id: key as any }).catch(() => undefined);
    },
  };
}

// ---------- what a limit counts ----------
/** Everybody behind one address. */
export const network = (req: Request): string => `n:${networkOfRequest(req)}`;
/** The signed-in person, wherever they are; visitors by address. People who share an address (a mobile network, a gym) do not share this limit. */
export const person = (req: Request): string => { const r = req as Request & { authUser?: { id: string }; admin?: { id: string } }, id = r.authUser?.id ?? r.admin?.id; return id ? `u:${id}` : network(req); };

/** `keyOf` says who shares one allowance; the signed-in person unless told otherwise. */
export function rateLimit(max: number, windowMs: number, keyOf: (req: Request) => string = person, answer?: (minutes: number) => { error: string } & Record<string, unknown>) {
  const id = `${(limiterSeq += 1)}`;
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = hashed(id, keyOf(req));
    const decide = (entry: Hit) => {
      if (entry.count > max) {
        const seconds = Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000));
        res.setHeader('Retry-After', seconds);
        res.status(429).json(answer?.(Math.ceil(seconds / 60)) ?? { error: 'Too many attempts. Please wait a few minutes and try again.' });
        return;
      }
      next();
    };
    if (!connected()) return decide(memoryHit(key, windowMs));
    sharedHit(key, windowMs).then(decide, () => decide(memoryHit(key, windowMs)));
  };
}

const perMinute = () => Math.max(60, Number(process.env.REQUESTS_PER_MINUTE) || 600);
const over = (h: Hit) => new HttpError(429, 'That was a lot at once. Please wait a moment and try again.', { retryAfter: Math.max(1, Math.ceil((h.resetAt - Date.now()) / 1000)) });
/**
 * A wide limit for everything one person sends, counted in memory so it costs nothing. Ordinary use stays far below it; it stops a script from
 * filling the database or keeping the server busy. Each copy of the server counts for itself, so it is a brake and not an exact number.
 */
export async function withinBudget(req: Request, _res?: Response): Promise<void> {
  const who = person(req), most = perMinute(), all = memoryHit(hashed('all', who), 60_000);
  if (all.count > most) throw over(all);
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const changes = memoryHit(hashed('changes', who), 60_000), day = memoryHit(hashed('changes-day', who), 86_400_000);
  if (changes.count > most / 3) throw over(changes);
  if (day.count > most * 7) throw over(day);
}
/** The same for everybody behind one address, before anything else is done. Much wider: a mobile network can put thousands of people behind one. */
export function networkBudget(req: Request, _res: Response, next: NextFunction): void {
  const h = memoryHit(hashed('network', network(req)), 60_000);
  next(h.count > perMinute() * 6 ? over(h) : undefined);
}

/** Test helper: how many limiters exist. */
export const limiterCount = () => limiterSeq;

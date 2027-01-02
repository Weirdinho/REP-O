/**
 * Which requests may be sent again, and when. Shared by the website, the phone app and the server.
 *
 * A request that changes something carries an `Idempotency-Key`. If its answer got lost on the way, the client sends the same request with the
 * same key, and the server gives back the first answer instead of doing the work twice (server/middleware/idempotency.ts).
 */
import { newClientId } from './syncQueue.ts';

export const KEY_HEADER = 'Idempotency-Key';
export const KEY_SHAPE = /^[A-Za-z0-9_-]{8,64}$/;
export const newRequestKey = (): string => newClientId();

/**
 * Not repeatable: signing in and account security (their answers hold credentials, which must never be stored; a share link is one as well), administration, and AI answers,
 * which are large or streamed and have their own daily allowance.
 */
const ONE_TIME = /^\/api\/(auth|account|admin|ai|webhooks|csp-report|food\/recognize|workouts\/[^/]+\/share)(\/|$|\?)/;
export const changesSomething = (method: string): boolean => method !== 'GET' && method !== 'HEAD';
export const isRepeatable = (method: string, path: string): boolean => path.startsWith('/api/') && !ONE_TIME.test(path);

/** Creating something: the same request while the first is still running is a double tap, not a second wish. */
const CREATES = /^\/api\/(plans(\/batch)?|cardio|challenges|duels|subscriptions\/checkout|nutrition\/(meals|foods|log\/(batch|copy))|mobility\/(start|manual)|progress\/measurement)$/;
export const isCreate = (method: string, path: string): boolean => method === 'POST' && CREATES.test(path);

/** Waiting times before the second and third attempt. */
export const RETRY_AFTER_MS = [500, 1600] as const;
/** No answer at all, or one from a server that is restarting. Anything else is a real answer. `status` 0 means no answer. */
export const worthRetrying = (status: number): boolean => status === 0 || status === 502 || status === 503 || status === 504;

/** Runs `send` once more after each waiting time as long as that makes sense. `send` must throw errors with a numeric `status` (0 or none: no answer). */
export async function withRetries<T>(send: (attempt: number) => Promise<T>, o: { allowed: boolean; online?: () => boolean; sleep?: (ms: number) => Promise<void>; stopped?: () => boolean }): Promise<T> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 0; ; attempt++) {
    try {
      return await send(attempt);
    } catch (err) {
      const status = Number((err as { status?: unknown } | null)?.status ?? 0);
      if (!o.allowed || attempt >= RETRY_AFTER_MS.length || !worthRetrying(status) || /^(Abort|Slow)Error$/.test((err as Error)?.name ?? '') || o.stopped?.() || o.online?.() === false) throw err;
      await sleep(RETRY_AFTER_MS[attempt]);
    }
  }
}

/** One running request per key: a second call gets the first one's answer. */
export function sharedWhileRunning<T>(running: Map<string, Promise<unknown>>, key: string | null, start: () => Promise<T>): Promise<T> {
  if (!key) return start();
  const now = running.get(key) as Promise<T> | undefined;
  if (now) return now;
  const p = start().finally(() => { if (running.get(key) === p) running.delete(key); });
  running.set(key, p);
  return p;
}

/**
 * The same request twice has the effect of one. Runs inside requireUser, after the account is known, for requests with an `Idempotency-Key`.
 *
 * First time: the key is claimed, the work is done, and a successful answer is kept for a day. Again: that answer, without doing the work.
 * While the first is still running the second waits for it. A failed request frees its key, so trying again really tries again. If the
 * store itself is unavailable the request goes ahead: losing this protection must not stop people from saving.
 */
import crypto from 'node:crypto';
import type { Response } from 'express';
import type { AuthedRequest } from '../auth.ts';
import { IdempotencyKeyModel } from '../models/IdempotencyKey.ts';
import { HttpError } from '../utils/http.ts';
import { KEY_HEADER, KEY_SHAPE, changesSomething, isRepeatable } from '../../utils/requestSafety.ts';

const KEEP_MS = 24 * 60 * 60_000;
/** A request that has been running this long died with its server; the next one takes over. */
const ABANDONED_MS = 60_000;
const MAX_BODY = 200_000;
/** Repeats of a lost answer come within a minute or two. Long answers are not kept for a day, or one busy person could fill the database with them. */
const LONG_BODY = 10_000, KEEP_LONG_MS = 10 * 60_000;
export const waiting = { stepMs: 250, totalMs: 15_000 };
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** True when the answer has been sent from the store and nothing else should happen. */
export async function answeredBefore(req: AuthedRequest, res: Response): Promise<boolean> {
  const key = req.get?.(KEY_HEADER), path = req.originalUrl ?? '', userId = req.authUser?.id;
  if (!key || !userId || !changesSomething(req.method) || !isRepeatable(req.method, path) || (req as { keyed?: boolean }).keyed) return false;
  if (!KEY_SHAPE.test(key)) throw new HttpError(400, 'The request key is not valid.');
  (req as { keyed?: boolean }).keyed = true;

  const _id = sha(`${userId}\n${key}`), print = sha(`${req.method}\n${path}\n${JSON.stringify(req.body ?? null)}`);
  const claim = () => ({ state: 'running' as const, startedAt: new Date(), expiresAt: new Date(Date.now() + KEEP_MS) });
  try {
    await IdempotencyKeyModel.create({ _id, userId, print, ...claim() });
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) { console.error('idempotency store unavailable:', String((err as Error)?.message ?? err)); return false; }
    const until = Date.now() + waiting.totalMs;
    for (;;) {
      const seen = await IdempotencyKeyModel.findById(_id).lean();
      if (seen && seen.print !== print) throw new HttpError(422, 'This request key was already used for something else.');
      if (seen?.state === 'done') {
        res.setHeader('Idempotent-Replay', 'true');
        res.status(seen.status ?? 200);
        if (seen.body) res.type('application/json').send(seen.body); else res.end();
        return true;
      }
      // Free again (the first attempt failed) or abandoned: this request does the work.
      if (!seen) { const mine = await IdempotencyKeyModel.create({ _id, userId, print, ...claim() }).then(() => true, () => false); if (mine) break; }
      else if (Date.now() - seen.startedAt.getTime() > ABANDONED_MS) { const mine = await IdempotencyKeyModel.updateOne({ _id, state: 'running', startedAt: seen.startedAt }, { $set: claim() }); if (mine.modifiedCount) break; }
      if (Date.now() > until) throw new HttpError(409, 'This is still being saved. Please wait a moment.', { code: 'IN_PROGRESS' });
      await new Promise((r) => setTimeout(r, waiting.stepMs));
    }
  }

  let kept = false;
  const keep = (body: string | undefined) => {
    if (kept) return;
    kept = true;
    const ok = res.statusCode >= 200 && res.statusCode < 300 && (body?.length ?? 0) <= MAX_BODY;
    (ok ? IdempotencyKeyModel.updateOne({ _id }, { $set: { state: 'done', status: res.statusCode, ...(body ? { body } : {}), ...((body?.length ?? 0) > LONG_BODY ? { expiresAt: new Date(Date.now() + KEEP_LONG_MS) } : {}) } }) : IdempotencyKeyModel.deleteOne({ _id })).exec().catch(() => undefined);
  };
  // Taken where the answer is made, not when it has left: the point is the connection that broke in between.
  const json = res.json.bind(res);
  res.json = (body?: unknown) => { keep(JSON.stringify(body)); return json(body); };
  res.on('finish', () => keep(undefined));
  return false;
}

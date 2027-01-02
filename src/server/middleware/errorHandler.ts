/** Turns thrown errors into safe JSON responses. What happened goes to the log; the person gets a short message and, for our own failures, the id of the log line. */

import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { HttpError } from '../utils/http.ts';
import { logError } from '../utils/log.ts';
import { reportError } from '../monitoring.ts';

const WORDS: Record<number, string> = { 400: 'The request could not be read.', 413: 'That is too large to send.', 415: 'This kind of content is not accepted.' };

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction): void {
  // The answer had already begun (a stream, say): all that is left is to end it.
  if (res.headersSent) { logError(err, req); return next(err); }
  const ours = (status: number, error: string, extra: Record<string, unknown> = {}) => {
    logError(err, req);
    reportError(err, { route: req.route?.path ?? req.path, method: req.method, userId: (req as any).authUser?.id });
    const id = (req as Request & { requestId?: string }).requestId;
    res.status(status).json({ error, ...extra, ...(id ? { requestId: id } : {}) });
  };
  if (err instanceof HttpError) {
    if (typeof err.extra.retryAfter === 'number') res.setHeader('Retry-After', err.extra.retryAfter);
    // 503 is an answer we chose (something is not set up, or busy), not a failure.
    if (err.status >= 500 && err.status !== 503) return ours(err.status, err.message, err.extra);
    res.status(err.status).json({ error: err.message, ...err.extra });
  } else if (err instanceof mongoose.Error.ValidationError) {
    const first = Object.values(err.errors)[0];
    res.status(400).json({ error: `Invalid value for ${first?.path ?? 'a field'}.` });
  } else if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({ error: `Invalid value for ${err.path}.` });
  } else if (err?.code === 11000) {
    res.status(409).json({ error: 'A record with these details already exists.' });
  } else if (Number.isInteger(err?.status) && err.status >= 400 && err.status < 500) {
    // From Express and its parsers: broken JSON, too large, a broken address. Their messages can repeat what was sent.
    res.status(err.status).json({ error: WORDS[err.status] ?? 'The request could not be handled.' });
  } else {
    ours(500, 'Something went wrong on our side. Please try again.');
  }
}

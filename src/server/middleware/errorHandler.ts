/** Turns thrown errors into safe JSON responses. */

import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { HttpError } from '../utils/http.ts';
import { reportError } from '../monitoring.ts';

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    if (err.status >= 500) reportError(err, { route: req.route?.path ?? req.path, method: req.method, userId: (req as any).authUser?.id });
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
    reportError(err, { route: req.route?.path ?? req.path, method: req.method, userId: (req as any).authUser?.id });
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  }
}

/** Turns thrown errors into safe JSON responses. */

import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { reportServerError } from '../monitoring.ts';
import { HttpError } from '../utils/http.ts';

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
    reportServerError(err, _req as any);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  }
}

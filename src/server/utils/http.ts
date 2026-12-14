/** Errors, async wrapper and input validation shared by controllers. */

import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.ts';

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

/** Public address of the app, used for links sent to people and to payment providers. */
export const originOf = (req: Request) => config.appUrl || `${req.protocol}://${req.get('host')}`;

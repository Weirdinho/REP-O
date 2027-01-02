/**
 * What the server writes to its own log. Errors keep their details here and only here: the person gets a short message and the request id, which leads
 * to the line. Secrets and addresses that can appear inside driver messages are masked first.
 */
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { maskText } from '../../utils/sentryScrub.ts';
import { networkOfRequest } from './network.ts';

type Known = Request & { requestId?: string; authUser?: { id: string }; admin?: { id: string } };
const clean = (v: string) => maskText(v.replace(/\/\/[^@/\s]+@/g, '//***@')).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ');
/** One line, whatever somebody put into it: a line break could otherwise be used to write a false entry. */
export const oneLine = (v: unknown, max = 200): string => clean(String(v ?? '')).replace(/\s+/g, ' ').slice(0, max);

/** Gives every request an id. It is in the `X-Request-Id` header of the answer and in every line about it. */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const id = crypto.randomBytes(8).toString('hex');
  (req as Known).requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}

export function logError(err: unknown, req?: Request): void {
  const r = req as Known | undefined, e = err as Error | undefined;
  const where = r ? `${r.requestId ?? '-'} ${r.method} ${oneLine((r.originalUrl ?? '').split('?')[0], 160)}${r.authUser ? ` user=${r.authUser.id}` : ''}` : '-';
  console.error(`[error] ${where} ${clean(String(e?.stack ?? err)).slice(0, 4000)}`);
}

export type SecurityEvent =
  | 'sign-in-failed' | 'sign-in-blocked' | 'reset-requested' | 'reset-failed' | 'reset-blocked' | 'password-changed' | 'sessions-ended'
  | 'admin-refused' | 'admin-passcode-wrong' | 'admin-code-wrong' | 'admin-signed-in' | 'admin-action' | 'webhook-refused' | 'payment-reversed' | 'ai-ceiling';
/** One line of JSON per event, easy to search for and to alert on. An email is never written, only the account id when there is one. */
export function logSecurity(event: SecurityEvent, req: Request | null, detail: Record<string, string | number | boolean | undefined> = {}): void {
  const r = req as Known | null;
  const extra = Object.fromEntries(Object.entries(detail).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === 'string' ? oneLine(v, 120) : v]));
  console.warn(`[security] ${JSON.stringify({ event, ...(r ? { request: r.requestId, from: networkOfRequest(r), ...(r.admin ? { admin: r.admin.id } : r.authUser ? { user: r.authUser.id } : {}) } : {}), ...extra })}`);
}

/**
 * Error monitoring (Sentry). Off unless SENTRY_DSN is set, so local development and tests send nothing.
 * Only unexpected failures are reported; 4xx responses are normal behaviour. Every event is scrubbed first
 * (see utils/sentryScrub.ts): no cookies, tokens, request bodies, emails or typed text.
 */
import * as Sentry from '@sentry/node';
import { isExpectedClientError, scrubEvent } from '../utils/sentryScrub.ts';

let enabled = false;

export const release = (): string => process.env.SENTRY_RELEASE?.trim() || process.env.RENDER_GIT_COMMIT?.trim() || process.env.npm_package_version || 'unknown';

export function initMonitoring(): boolean {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn || enabled) return enabled;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV || 'development',
    release: release(),
    // Light sampling; the server boots with plain `node server.ts`, so automatic request tracing is not available.
    tracesSampleRate: Math.min(1, Math.max(0, Number(process.env.SENTRY_TRACES_SAMPLE_RATE) || 0)),
    beforeSend: (event) => scrubEvent(event as any) as any,
    beforeBreadcrumb: (b) => (b.category === 'console' ? null : b),
    ignoreErrors: [/ECONNRESET/, /aborted/i],
  });
  enabled = true;
  return true;
}

export const monitoringEnabled = () => enabled;

/** Reports an unexpected error with the route and (opaque) user id only. */
export function reportError(err: unknown, ctx: { route?: string; userId?: string; method?: string } = {}): void {
  if (!enabled || isExpectedClientError(err)) return;
  Sentry.withScope((scope) => {
    if (ctx.route) scope.setTag('route', ctx.route);
    if (ctx.method) scope.setTag('method', ctx.method);
    if (ctx.userId) scope.setUser({ id: ctx.userId });
    Sentry.captureException(err);
  });
}

export async function flushMonitoring(timeoutMs = 2000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs).catch(() => false);
}

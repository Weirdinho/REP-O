/**
 * Backend error monitoring (Sentry). Does nothing unless SENTRY_DSN is set.
 * Everything is scrubbed by scrubSentryEvent before it leaves the server.
 */
import * as Sentry from '@sentry/node';
import { telemetryConfig } from './config.ts';
import { scrubSentryEvent, scrubString } from '../utils/telemetry/scrub.ts';

let active = false;

export function initMonitoring(): boolean {
  const dsn = telemetryConfig.sentryDsn;
  if (!dsn || active) return active;
  Sentry.init({
    dsn,
    environment: telemetryConfig.environment,
    release: telemetryConfig.release || undefined,
    // PII is off by default in the SDK; events are additionally scrubbed below.
    tracesSampleRate: 0, // errors only; no performance data
    beforeSend: (event) => scrubSentryEvent(event as any) as typeof event,
    beforeBreadcrumb: (b) => (b.category === 'console' ? null : b),
  });
  active = true;
  return true;
}

export const isMonitoringActive = () => active;

export type IssueArea = 'auth' | 'payment' | 'workout_sync' | 'notification' | 'email' | 'ai' | 'server';

/** Recently reported fingerprints, so one failing dependency does not send the same event thousands of times. */
const recent = new Map<string, number>();
const DEDUPE_MS = 60_000;

/**
 * Reports a failure we handled ourselves (a provider error, an email that did not send...).
 * Expected user errors (wrong password, validation) are never reported; this is for faults.
 */
export function reportIssue(area: IssueArea, err: unknown, context: { userId?: string; [k: string]: unknown } = {}): void {
  const message = String((err as Error)?.message ?? err).slice(0, 200);
  console.error(`[${area}]`, scrubString(message));
  if (!active) return;
  const key = `${area}:${message.replace(/\d+/g, '#')}`;
  const last = recent.get(key) ?? 0;
  if (Date.now() - last < DEDUPE_MS) return;
  recent.set(key, Date.now());
  if (recent.size > 200) recent.clear();
  const { userId, ...extra } = context;
  Sentry.withScope((scope) => {
    scope.setTag('area', area);
    if (userId) scope.setUser({ id: userId });
    scope.setExtras(extra);
    Sentry.captureException(err instanceof Error ? err : new Error(message));
  });
}

/** Called by the Express error handler for unexpected (5xx) failures. */
export function reportServerError(err: unknown, req?: { method?: string; path?: string; authUser?: { id?: string } }): void {
  reportIssue('server', err, { route: `${req?.method ?? ''} ${(req?.path ?? '').replace(/[0-9a-f]{8,}/gi, ':id')}`.trim(), userId: req?.authUser?.id });
}

export async function flushMonitoring(timeoutMs = 2000): Promise<void> {
  if (active) await Sentry.flush(timeoutMs).catch(() => false);
}

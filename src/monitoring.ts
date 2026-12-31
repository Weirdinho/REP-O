/**
 * Browser error reporting. Loaded only when VITE_SENTRY_DSN was set at build time, as a separate chunk, so
 * visitors on a build without monitoring download nothing extra. Events are scrubbed by the shared rules.
 */
import { isExpectedClientError, scrubEvent } from './utils/sentryScrub.ts';

declare const __APP_RELEASE__: string;

type SentryModule = typeof import('@sentry/react');
let sentry: SentryModule | null = null;

export function initWebMonitoring(): void {
  const dsn = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim();
  if (!dsn) return;
  import('@sentry/react')
    .then((S) => {
      S.init({
        dsn,
        environment: (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) || import.meta.env.MODE,
        release: typeof __APP_RELEASE__ === 'string' ? __APP_RELEASE__ : undefined,
        tracesSampleRate: Math.min(1, Math.max(0, Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE) || 0)),
        beforeSend: (event) => scrubEvent(event as any) as any,
        beforeBreadcrumb: (b) => (b.category === 'console' || b.category === 'ui.input' ? null : b),
        ignoreErrors: ['ResizeObserver loop', /Failed to fetch/i, /Could not reach REPWISE/, /NetworkError/i, /Load failed/i],
      });
      sentry = S;
    })
    .catch(() => undefined);
}

export function reportWebError(err: unknown, componentStack?: string): void {
  if (!sentry || isExpectedClientError(err)) return;
  sentry.withScope((scope) => {
    if (componentStack) scope.setExtra('componentStack', componentStack.split('\n').slice(0, 8).join('\n'));
    sentry!.captureException(err);
  });
}

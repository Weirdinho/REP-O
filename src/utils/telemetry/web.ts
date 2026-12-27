/**
 * Website telemetry: one place that owns analytics consent, PostHog events and browser error reports.
 * Components call `track(...)`; nothing else in the web app talks to a vendor.
 * Everything is inert until the server's public config supplies keys AND the person has agreed.
 */
import { createAnalytics } from './analytics.ts';
import type { Analytics } from './analytics.ts';
import { CONSENT_KEY, newAnonymousId, parseConsent } from './consent.ts';
import type { ConsentChoice } from './consent.ts';
import type { EventName } from './events.ts';
import { scrubSentryEvent } from './scrub.ts';

export interface TelemetryConfig {
  posthogKey?: string;
  posthogHost?: string;
  sentryDsn?: string;
  environment?: string;
  release?: string;
}

const ANON_KEY = 'repwise_anon_id';
const listeners = new Set<() => void>();
let cfg: TelemetryConfig = {};
let analytics: Analytics | null = null;
let sentryStarted = false;
let currentUserId: string | null = null;
let syncToServer: ((granted: boolean) => void) | null = null;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: consent simply is not remembered */
  }
}

export const getConsent = (): ConsentChoice => parseConsent(read(CONSENT_KEY));
export const isTelemetryConfigured = () => Boolean(cfg.posthogKey || cfg.sentryDsn);
export const subscribeTelemetry = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const emit = () => listeners.forEach((fn) => fn());

function anonymousId(): string {
  let id = read(ANON_KEY);
  if (!id) {
    id = newAnonymousId();
    write(ANON_KEY, id);
  }
  return id;
}

async function startSentry() {
  if (sentryStarted || !cfg.sentryDsn || getConsent() !== 'granted') return;
  sentryStarted = true;
  try {
    const Sentry = await import('@sentry/browser');
    Sentry.init({
      dsn: cfg.sentryDsn,
      environment: cfg.environment,
      release: cfg.release || undefined,
      tracesSampleRate: 0,
      maxBreadcrumbs: 20,
      integrations: (defaults) => defaults.filter((i) => i.name !== 'Breadcrumbs'),
      // Failed fetches and aborted requests are expected on flaky networks; do not page anyone for them.
      ignoreErrors: ['AbortError', 'NetworkError', 'Failed to fetch', 'Load failed', 'ResizeObserver loop'],
      beforeSend: (event) => (getConsent() === 'granted' ? (scrubSentryEvent(event as any) as typeof event) : null),
    });
    if (currentUserId) Sentry.setUser({ id: currentUserId });
  } catch {
    sentryStarted = false;
  }
}

/** Applies the server-provided keys. Safe to call more than once. */
export function configureTelemetry(next: TelemetryConfig | undefined, appVersion?: string) {
  cfg = next ?? {};
  analytics = null;
  if (cfg.posthogKey) {
    analytics = createAnalytics({
      apiKey: cfg.posthogKey,
      host: cfg.posthogHost || 'https://us.i.posthog.com',
      environment: cfg.environment || 'production',
      platform: 'web',
      appVersion,
      release: cfg.release || undefined,
      hasConsent: () => getConsent() === 'granted',
      anonymousId,
    });
    if (currentUserId) analytics.identify(currentUserId);
  }
  void startSentry();
  emit();
}

export function setConsent(granted: boolean) {
  write(CONSENT_KEY, granted ? 'granted' : 'denied');
  if (granted) void startSentry();
  else {
    analytics?.reset();
    void import('@sentry/browser').then((S) => S.close()).catch(() => undefined);
    sentryStarted = false;
  }
  if (currentUserId) syncToServer?.(granted);
  emit();
}

/** Lets AppContext tell the server about the choice (needed for server-side payment events). */
export function onConsentChanged(fn: (granted: boolean) => void) {
  syncToServer = fn;
}

export function identifyUser(id: string | null, serverConsent?: boolean) {
  currentUserId = id;
  analytics?.identify(id);
  if (id && getConsent() === 'granted') void import('@sentry/browser').then((S) => sentryStarted && S.setUser({ id })).catch(() => undefined);
  // Adopt a choice made on another device, and make the server agree with this one.
  if (id) {
    const local = getConsent();
    if (local === null && typeof serverConsent === 'boolean') write(CONSENT_KEY, serverConsent ? 'granted' : 'denied');
    else if (local !== null && serverConsent !== (local === 'granted')) syncToServer?.(local === 'granted');
    emit();
  }
}

export function track(event: EventName, props?: Record<string, unknown>) {
  analytics?.track(event, props);
}

/** Reports a handled failure (for example a failed workout save). */
export function captureWebError(err: unknown, area: string) {
  if (!sentryStarted || getConsent() !== 'granted') return;
  void import('@sentry/browser').then((S) => S.withScope((scope) => {
    scope.setTag('area', area);
    S.captureException(err instanceof Error ? err : new Error(String(err)));
  })).catch(() => undefined);
}

/** session_started at most once per 12 hours per device. */
export function trackSessionStart(planTier: string) {
  const last = Number(read('repwise_last_session_evt') ?? 0);
  if (Date.now() - last < 12 * 3600_000) return;
  write('repwise_last_session_evt', String(Date.now()));
  track('session_started', { plan_tier: planTier });
}

/**
 * The one global handler for errors nothing else caught: window errors and unhandled promise rejections go to
 * PostHog Error tracking (consent-gated, class name only; see analytics.trackException). Capped per page load so
 * a render loop cannot flood the queue.
 */
let exceptionsSent = 0;
const MAX_EXCEPTIONS_PER_PAGE = 10;
function reportUncaught(reason: unknown, source: 'window_error' | 'unhandled_rejection') {
  if (exceptionsSent >= MAX_EXCEPTIONS_PER_PAGE) return;
  exceptionsSent += 1;
  const type = reason instanceof Error ? reason.name : 'Error';
  analytics?.trackException(type, source);
}
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => reportUncaught(e.error, 'window_error'));
  window.addEventListener('unhandledrejection', (e) => reportUncaught(e.reason, 'unhandled_rejection'));
}

/** Flush on page hide so the last events are not lost. */
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void analytics?.flush();
  });
}

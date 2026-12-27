/**
 * Native telemetry: analytics consent, PostHog events and Sentry crash reports.
 * Mirrors the website (src/utils/telemetry/web.ts) and shares its catalogue, sanitiser and scrubber.
 * Inert until the server's public config supplies keys AND the person has agreed.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { createAnalytics } from '@shared/utils/telemetry/analytics';
import type { Analytics } from '@shared/utils/telemetry/analytics';
import { newAnonymousId, parseConsent } from '@shared/utils/telemetry/consent';
import type { ConsentChoice } from '@shared/utils/telemetry/consent';
import type { EventName } from '@shared/utils/telemetry/events';
import { scrubSentryEvent } from '@shared/utils/telemetry/scrub';
import { loadPref, savePref } from './storage';

export interface TelemetryConfig {
  posthogKey?: string;
  posthogHost?: string;
  sentryMobileDsn?: string;
  environment?: string;
  release?: string;
}

const listeners = new Set<() => void>();
let cfg: TelemetryConfig = {};
let choice: ConsentChoice = null;
let loaded = false;
let anon = '';
let analytics: Analytics | null = null;
let userId: string | null = null;
let sentry: typeof import('@sentry/react-native') | null = null;
let syncToServer: ((granted: boolean) => void) | null = null;

const emit = () => listeners.forEach((fn) => fn());

export const subscribeTelemetry = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const getConsent = (): ConsentChoice => choice;
export const isTelemetryConfigured = () => Boolean(cfg.posthogKey || cfg.sentryMobileDsn);
export const consentLoaded = () => loaded;

/** Reads the saved choice and anonymous id. Call once at startup. */
export async function loadTelemetryState() {
  choice = parseConsent(await loadPref('consent_v1'));
  anon = (await loadPref('anon_id')) ?? '';
  if (!anon) {
    anon = newAnonymousId();
    await savePref('anon_id', anon);
  }
  loaded = true;
  void startSentry();
  emit();
}

function startSentry() {
  if (sentry || !cfg.sentryMobileDsn || choice !== 'granted') return;
  try {
    // Loaded lazily so a missing native module can never stop the app from starting.
    const S = require('@sentry/react-native') as typeof import('@sentry/react-native');
    S.init({
      dsn: cfg.sentryMobileDsn,
      environment: cfg.environment,
      release: cfg.release || undefined,
      tracesSampleRate: 0,
      enableNativeCrashHandling: true,
      maxBreadcrumbs: 20,
      beforeSend: (event) => (choice === 'granted' ? (scrubSentryEvent(event as any) as typeof event) : null),
    });
    sentry = S;
    if (userId) S.setUser({ id: userId });
  } catch {
    sentry = null;
  }
}

export function configureTelemetry(next: TelemetryConfig | undefined) {
  cfg = next ?? {};
  analytics = null;
  if (cfg.posthogKey) {
    analytics = createAnalytics({
      apiKey: cfg.posthogKey,
      host: cfg.posthogHost || 'https://us.i.posthog.com',
      environment: cfg.environment || 'production',
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      appVersion: Constants.expoConfig?.version,
      release: cfg.release || undefined,
      hasConsent: () => choice === 'granted',
      anonymousId: () => anon || 'anon-unknown',
    });
    if (userId) analytics.identify(userId);
  }
  if (loaded) void startSentry();
  emit();
}

export function setConsent(granted: boolean) {
  choice = granted ? 'granted' : 'denied';
  void savePref('consent_v1', choice);
  if (granted) void startSentry();
  else {
    analytics?.reset();
    void Promise.resolve(sentry?.close()).catch(() => undefined);
    sentry = null;
  }
  if (userId) syncToServer?.(granted);
  emit();
}

export function onConsentChanged(fn: (granted: boolean) => void) {
  syncToServer = fn;
}

export function identifyUser(id: string | null, serverConsent?: boolean) {
  userId = id;
  analytics?.identify(id);
  sentry?.setUser(id ? { id } : null);
  if (!id) return;
  if (choice === null && typeof serverConsent === 'boolean') {
    choice = serverConsent ? 'granted' : 'denied';
    void savePref('consent_v1', choice);
    if (serverConsent) void startSentry();
  } else if (choice !== null && serverConsent !== (choice === 'granted')) syncToServer?.(choice === 'granted');
  emit();
}

export function track(event: EventName, props?: Record<string, unknown>) {
  analytics?.track(event, props);
}

export function captureNativeError(err: unknown, area: string) {
  if (!sentry || choice !== 'granted') return;
  sentry.withScope((scope) => {
    scope.setTag('area', area);
    sentry!.captureException(err instanceof Error ? err : new Error(String(err)));
  });
}

/** session_started at most once per 12 hours. */
export async function trackSessionStart(planTier: string) {
  const last = Number((await loadPref('last_session_evt')) ?? 0);
  if (Date.now() - last < 12 * 3600_000) return;
  await savePref('last_session_evt', String(Date.now()));
  track('session_started', { plan_tier: planTier });
}

export const flushTelemetry = () => analytics?.flush();

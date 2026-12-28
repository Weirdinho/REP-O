/**
 * Crash and error reporting for the native app. Off unless EXPO_PUBLIC_SENTRY_DSN is set at build time.
 * Events are scrubbed by the shared rules (no tokens, emails, typed text or request bodies).
 * Native crash capture needs a development or production build; in Expo Go only JavaScript errors are reported.
 */
import Constants from 'expo-constants';
import * as Sentry from '@sentry/react-native';
import { scrubEvent } from '@shared/utils/sentryScrub';

let enabled = false;

export function initMonitoring(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
  if (!dsn || enabled) return;
  try {
    const version = Constants.expoConfig?.version ?? '0';
    Sentry.init({
      dsn,
      environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT?.trim() || (__DEV__ ? 'development' : 'production'),
      release: `repwise-mobile@${version}`,
      sendDefaultPii: false,
      tracesSampleRate: Math.min(1, Math.max(0, Number(process.env.EXPO_PUBLIC_SENTRY_TRACES_SAMPLE_RATE) || 0)),
      attachScreenshot: false,
      attachViewHierarchy: false,
      enableUserInteractionTracing: false,
      beforeSend: (event) => scrubEvent(event as any) as any,
      beforeBreadcrumb: (b) => (b.category === 'console' || b.category === 'ui.input' ? null : b),
    });
    enabled = true;
  } catch {
    // Monitoring must never stop the app from starting.
  }
}

/** Wraps the root component so render errors are captured; returns it unchanged when monitoring is off. */
export function withMonitoring<T extends React.ComponentType<any>>(component: T): T {
  return enabled ? (Sentry.wrap(component) as unknown as T) : component;
}

export function reportNativeError(err: unknown): void {
  if (!enabled) return;
  const status = (err as { status?: number } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) return;
  Sentry.captureException(err);
}

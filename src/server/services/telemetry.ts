/**
 * Server-side product analytics for events only the server can know for certain (payments, cancellations,
 * expiry). An event is sent only for people whose account has analyticsConsent === true.
 */
import { telemetryConfig } from '../config.ts';
import { UserModel } from '../models/index.ts';
import { createAnalytics } from '../../utils/telemetry/analytics.ts';
import { EVENTS, isEventName, sanitizeProps } from '../../utils/telemetry/events.ts';
import type { EventName } from '../../utils/telemetry/events.ts';

let client: ReturnType<typeof createAnalytics> | null = null;
const analytics = () =>
  (client ??= createAnalytics({
    apiKey: telemetryConfig.posthogKey,
    host: telemetryConfig.posthogHost,
    environment: telemetryConfig.environment,
    platform: 'server',
    release: telemetryConfig.release || undefined,
    hasConsent: () => true, // consent is checked per person below, not globally
    anonymousId: () => 'server',
  }));

/** Sends a server-sourced event for one person if (and only if) they agreed to analytics. Never throws. */
export async function trackForUser(userId: string, event: EventName, props: Record<string, unknown> = {}, consent?: boolean): Promise<boolean> {
  try {
    if (!telemetryConfig.posthogKey || !isEventName(event) || EVENTS[event].source !== 'server') return false;
    const allowed = consent ?? (await UserModel.findById(userId).select('analyticsConsent').lean() as any)?.analyticsConsent === true;
    if (!allowed) return false;
    return await analytics().captureFor(userId, event, sanitizeProps(event, props));
  } catch {
    return false;
  }
}

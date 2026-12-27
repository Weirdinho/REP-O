/**
 * Analytics client shared by the website, the native app and the server.
 * It never talks to a vendor SDK: events are sent to PostHog's capture API with fetch, so there is one
 * implementation of consent, sanitising and batching on every platform (and no autocapture, no session
 * replay, no cookies).
 */
import { EVENTS, isEventName, sanitizeProps } from './events.ts';
import type { EventName } from './events.ts';

export interface AnalyticsDeps {
  /** PostHog project API key (public by design) and ingestion host. Empty = analytics is off. */
  apiKey: string;
  host: string;
  environment: string;
  platform: 'web' | 'ios' | 'android' | 'server';
  appVersion?: string;
  release?: string;
  /** Called to read the person's current choice every time, so withdrawing consent takes effect immediately. */
  hasConsent: () => boolean;
  /** Persistent random id for this device before sign-in. */
  anonymousId: () => string;
  fetch?: typeof fetch;
  now?: () => number;
}

interface Queued {
  event: EventName | '$exception';
  distinct_id: string;
  properties: Record<string, unknown>;
  timestamp: string;
}

const FLUSH_AT = 10;
const MAX_QUEUE = 50;

export function createAnalytics(deps: AnalyticsDeps) {
  const doFetch = deps.fetch ?? (typeof fetch === 'function' ? fetch : undefined);
  const now = deps.now ?? Date.now;
  let userId: string | null = null;
  let queue: Queued[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let identifiedAnonymous = false;

  const enabled = () => Boolean(deps.apiKey && deps.host && doFetch && deps.hasConsent());

  const base = () => ({
    $lib: 'repwise',
    $process_person_profile: false, // events only: no person profiles, no IP-derived properties
    $geoip_disable: true,
    platform: deps.platform,
    environment: deps.environment,
    ...(deps.appVersion ? { app_version: deps.appVersion } : {}),
    ...(deps.release ? { release: deps.release } : {}),
  });

  async function send(batch: Array<Record<string, unknown>>): Promise<boolean> {
    if (!doFetch || batch.length === 0) return true;
    try {
      const res = await doFetch(`${deps.host.replace(/\/+$/, '')}/batch/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: deps.apiKey, batch }),
        keepalive: true,
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!enabled() || queue.length === 0) {
      if (!deps.hasConsent()) queue = [];
      return;
    }
    const batch = queue;
    queue = [];
    const ok = await send(batch.map((q) => ({ event: q.event, distinct_id: q.distinct_id, properties: q.properties, timestamp: q.timestamp })));
    // One retry later on failure; bounded so a long outage cannot grow memory.
    if (!ok) queue = [...batch, ...queue].slice(-MAX_QUEUE);
  }

  return {
    /** Signed-in person: events switch to their opaque account id (never email or name). */
    identify(id: string | null) {
      const was = userId;
      userId = id;
      if (id && id !== was && enabled() && !identifiedAnonymous) {
        identifiedAnonymous = true;
        // Link what this device did before sign-in (landing page, sign-up) to the account.
        void send([{ event: '$identify', distinct_id: id, properties: { $anon_distinct_id: deps.anonymousId(), ...base() }, timestamp: new Date(now()).toISOString() }]);
      }
      if (!id) identifiedAnonymous = false;
    },
    /** Records one event. Returns whether it was accepted (consent given, known event, analytics configured). */
    track(event: EventName, props?: Record<string, unknown>): boolean {
      if (!isEventName(event) || EVENTS[event].source !== 'client') return false;
      if (!enabled()) return false;
      queue.push({
        event,
        distinct_id: userId ?? deps.anonymousId(),
        properties: { ...base(), ...sanitizeProps(event, props) },
        timestamp: new Date(now()).toISOString(),
      });
      if (queue.length >= FLUSH_AT) void flush();
      else if (!timer) timer = setTimeout(() => void flush(), 5000);
      return true;
    },
    /**
     * Uncaught browser error, sent as PostHog's `$exception` so it lands in Error tracking. Same consent gate
     * and queue as `track`. Only the error class and where it surfaced are sent: no message, stack or URL, which
     * can hold personal or health data (the full report goes to Sentry, which has its own scrubbing).
     */
    trackException(errorType: string, source: 'window_error' | 'unhandled_rejection'): boolean {
      if (deps.platform !== 'web' || !enabled()) return false;
      const type = /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(errorType) ? errorType : 'Error';
      queue.push({
        event: '$exception',
        distinct_id: userId ?? deps.anonymousId(),
        properties: {
          ...base(),
          $exception_type: type,
          $exception_message: `Uncaught ${source === 'window_error' ? 'error' : 'promise rejection'} (details withheld)`,
          $exception_handled: false,
          exception_source: source,
        },
        timestamp: new Date(now()).toISOString(),
      });
      if (queue.length >= FLUSH_AT) void flush();
      else if (!timer) timer = setTimeout(() => void flush(), 5000);
      return true;
    },
    /**
     * Server only: sends a server-sourced event for one person right away. The caller is responsible for
     * having checked that person's consent.
     */
    async captureFor(distinctId: string, event: EventName, props: Record<string, string | number | boolean>): Promise<boolean> {
      if (deps.platform !== 'server' || !isEventName(event) || EVENTS[event].source !== 'server') return false;
      if (!deps.apiKey || !deps.host || !doFetch) return false;
      return send([{ event, distinct_id: distinctId, properties: { ...base(), ...props }, timestamp: new Date(now()).toISOString() }]);
    },
    flush,
    /** Drops anything waiting (used when consent is withdrawn). */
    reset() {
      queue = [];
      if (timer) clearTimeout(timer);
      timer = null;
    },
    get pending() {
      return queue.length;
    },
  };
}

export type Analytics = ReturnType<typeof createAnalytics>;

/**
 * Removes sensitive data from error reports before they leave the device or server.
 * Used as Sentry's beforeSend on web, native and server.
 */

const SENSITIVE_KEY = /pass(word|wd)?|secret|token|authorization|cookie|api[-_]?key|card|cvv|cvc|iban|stripe|paystack|otp|code|session|jwt|csrf|email|phone|weight|height|bodyfat|body_fat|kcal|calorie|limitation|notes?|message|content|measurement/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const LONG_DIGITS = /\b\d{13,19}\b/g; // card-number-shaped

export const REDACTED = '[redacted]';

export function scrubString(s: string): string {
  return s.replace(BEARER, '$1 [redacted]').replace(JWT, REDACTED).replace(EMAIL, REDACTED).replace(LONG_DIGITS, REDACTED);
}

export function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return REDACTED;
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => scrubValue(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY.test(k) ? REDACTED : scrubValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

function scrubUrl(url: string): string {
  try {
    const u = new URL(url, 'http://placeholder.invalid');
    const keep = u.origin === 'http://placeholder.invalid' ? '' : u.origin;
    return `${keep}${u.pathname}`; // path only: query strings can carry tokens and codes
  } catch {
    return scrubString(url.split('?')[0]);
  }
}

/** Shape of the parts of a Sentry event this touches (kept structural so no SDK import is needed). */
export interface ScrubbableEvent {
  user?: { id?: string | number; [k: string]: unknown };
  request?: { url?: string; headers?: unknown; cookies?: unknown; data?: unknown; query_string?: unknown; [k: string]: unknown };
  message?: string;
  exception?: { values?: Array<{ value?: string; [k: string]: unknown }> };
  breadcrumbs?: Array<{ message?: string; data?: unknown; [k: string]: unknown }> | { values?: Array<{ message?: string; data?: unknown; [k: string]: unknown }> };
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  [k: string]: unknown;
}

export function scrubSentryEvent<T extends ScrubbableEvent>(event: T): T {
  const e = event as ScrubbableEvent;
  // Only an opaque account id may identify a person.
  if (e.user) e.user = e.user.id !== undefined ? { id: String(e.user.id) } : undefined;
  if (e.request) {
    const url = e.request.url ? scrubUrl(String(e.request.url)) : undefined;
    e.request = { ...(url ? { url } : {}), ...(e.request.method ? { method: e.request.method } : {}) };
  }
  if (typeof e.message === 'string') e.message = scrubString(e.message);
  for (const v of e.exception?.values ?? []) if (typeof v.value === 'string') v.value = scrubString(v.value);
  const crumbs = Array.isArray(e.breadcrumbs) ? e.breadcrumbs : e.breadcrumbs?.values;
  for (const c of crumbs ?? []) {
    if (typeof c.message === 'string') c.message = scrubString(c.message);
    if (c.data && typeof c.data === 'object') {
      const d = c.data as Record<string, unknown>;
      if (typeof d.url === 'string') d.url = scrubUrl(d.url);
      c.data = scrubValue(d);
    }
  }
  if (e.extra) e.extra = scrubValue(e.extra) as Record<string, unknown>;
  if (e.contexts) e.contexts = scrubValue(e.contexts) as Record<string, unknown>;
  return event;
}

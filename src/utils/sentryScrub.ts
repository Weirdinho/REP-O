/**
 * Removes private data from error-monitoring events before they leave the device or server.
 * Shared by the server, the web app and the native app. Pure functions, no SDK imports.
 *
 * Rules: no cookies, auth headers, request bodies, query strings or free text the user typed.
 * Only the opaque user id is kept. Anything that looks like an email, JWT or bearer token is masked.
 */

const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|jwt|session|csrf|otp|email|phone|address|birth|dob|weight|height|calorie|note|message|prompt|content|body|image|photo|barcode|payload|receipt/i;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g;
const BEARER = /Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const LONG_SECRET = /\b(?:sk|pk|rk|whsec|re|AIza)[A-Za-z0-9_-]{16,}\b/g;
const MASK = '[redacted]';

export function maskText(input: string): string {
  return input.replace(JWT, MASK).replace(BEARER, `Bearer ${MASK}`).replace(LONG_SECRET, MASK).replace(EMAIL, MASK);
}

/** Deep copy with sensitive keys masked and sensitive-looking strings cleaned. Depth and size are bounded. */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (typeof value === 'string') return maskText(value).slice(0, 500);
  if (typeof value !== 'object') return value;
  if (depth > 5) return MASK;
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => scrubValue(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
    out[k] = SENSITIVE_KEY.test(k) ? MASK : scrubValue(v, depth + 1);
  }
  return out;
}

/** Strips an event in place-safe fashion and returns it. Used as `beforeSend` everywhere. */
export function scrubEvent<T extends Record<string, any>>(event: T): T {
  const e: any = { ...event };
  if (e.request) {
    const { method, url } = e.request;
    // The URL path is kept (it names the failing route); the query string and anything after it are not.
    e.request = { method, url: typeof url === 'string' ? maskText(url.split('?')[0].split('#')[0]) : undefined };
  }
  if (e.user) e.user = e.user.id ? { id: String(e.user.id) } : undefined;
  if (e.message) e.message = maskText(String(e.message));
  if (e.exception?.values) {
    e.exception = {
      ...e.exception,
      values: e.exception.values.map((v: any) => ({ ...v, value: typeof v.value === 'string' ? maskText(v.value).slice(0, 300) : v.value })),
    };
  }
  if (e.extra) e.extra = scrubValue(e.extra);
  if (e.contexts) {
    // Device and runtime contexts are useful and not personal, but app-supplied contexts could be.
    const keep: Record<string, unknown> = {};
    for (const key of ['os', 'device', 'runtime', 'app', 'browser', 'culture']) if (e.contexts[key]) keep[key] = e.contexts[key];
    e.contexts = keep;
  }
  if (e.breadcrumbs) {
    const list = Array.isArray(e.breadcrumbs) ? e.breadcrumbs : e.breadcrumbs.values;
    const cleaned = (list ?? []).slice(-30).map((b: any) => ({ category: b.category, level: b.level, type: b.type, timestamp: b.timestamp, message: typeof b.message === 'string' ? maskText(b.message).slice(0, 200) : undefined, data: b.data ? scrubValue(b.data) : undefined }));
    e.breadcrumbs = Array.isArray(e.breadcrumbs) ? cleaned : { values: cleaned };
  }
  delete e.server_name;
  return e as T;
}

/** Errors a person caused (bad input, expired sign-in) are not defects and are not reported. */
export function isExpectedClientError(err: unknown): boolean {
  const status = (err as { status?: number; statusCode?: number } | null)?.status ?? (err as { statusCode?: number } | null)?.statusCode;
  return typeof status === 'number' && status >= 400 && status < 500;
}

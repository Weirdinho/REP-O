import { localizeResponse } from './units.ts';
import { forgetAfter, remember } from './answers.ts';
import { beforeRequest } from './removals.ts';
import { KEY_HEADER, changesSomething, isCreate, isRepeatable, newRequestKey, sharedWhileRunning, withRetries } from './requestSafety.ts';
// In-memory auth tokens (never persisted to localStorage/sessionStorage per security policy;
// persistent browser reload relies on HttpOnly session cookies issued by the server).
let userBearerToken: string | null = null;
let adminBearerToken: string | null = null;

export function setMemoryUserToken(token: string | null): void {
  userBearerToken = token;
}

export function setMemoryAdminToken(token: string | null): void {
  adminBearerToken = token;
}

/** Fired after a request that can earn XP succeeds, so level cards and celebrations refresh immediately. */
export const XP_CHANGED_EVENT = 'repwise:xp-changed';
const XP_PATHS = /^\/api\/(workouts|cardio|meals|nutrition|mobility|duels|challenges)(\/|$|\?)/;

/** Fired when the server rejects a request because the feature needs REPWISE Pro. */
export const PRO_REQUIRED_EVENT = 'repwise:pro-required';

export interface ApiError extends Error {
  status?: number;
  data?: Record<string, unknown>;
}

/** Headers for requests that bypass apiRequest (the live coach stream needs the raw response body). */
export function streamHeaders(): Record<string, string> {
  const h: Record<string, string> = { 'X-Requested-With': 'REPWISE-App' };
  try {
    h['X-Timezone'] = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // optional
  }
  if (userBearerToken) h.Authorization = `Bearer ${userBearerToken}`;
  return h;
}

/**
 * The sign-out still talking to the server, if any. The screen changes immediately on sign-out, so a quick new sign-in waits
 * for it; otherwise the late reply would clear the cookie of the session that was just created.
 */
let pendingSignOut: Promise<unknown> | null = null;
export function trackSignOut(p: Promise<unknown>): void {
  pendingSignOut = p;
  void p.finally(() => {
    if (pendingSignOut === p) pendingSignOut = null;
  });
}

type Options = RequestInit & {
  adminAuth?: boolean;
  /** False for a caller that keeps and repeats its own requests, such as the queue of finished workouts. */
  retry?: boolean;
};
const running = new Map<string, Promise<unknown>>();
const online = () => navigator.onLine !== false;
/** Long enough for a server that has to wake up first. AI answers and photos have no limit. */
const PATIENCE_MS = 75_000;

/**
 * Asks the server. A request that got no answer, or met a restarting server, is sent again twice: with the same key if it changes something, so it
 * can never count double (see requestSafety). Good answers are remembered for the next visit to a screen (see answers).
 */
export function apiRequest<T>(url: string, options: Options = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase(), safe = isRepeatable(method, url), change = changesSomething(method), key = safe && change ? newRequestKey() : null;
  return sharedWhileRunning(running, isCreate(method, url) ? `${method} ${url} ${String(options.body ?? '')}` : null, async () => {
    const wait = beforeRequest(method, url);
    if (wait) await wait;
    return withRetries(() => once<T>(url, method, options, key, safe), { allowed: options.retry !== false && safe && !options.adminAuth, online, stopped: () => options.signal?.aborted === true });
  });
}

async function once<T>(url: string, method: string, options: Options, key: string | null, safe: boolean): Promise<T> {
  const { adminAuth, headers, retry: _retry, ...rest } = options;
  if (key || safe) rest.signal ??= AbortSignal.timeout?.(PATIENCE_MS);
  if (pendingSignOut && (url === '/api/auth/login' || url === '/api/auth/signup')) await pendingSignOut;
  const reqHeaders = new Headers(headers);
  reqHeaders.set('X-Requested-With', 'REPWISE-App');
  if (key) reqHeaders.set(KEY_HEADER, key);
  try {
    reqHeaders.set('X-Timezone', Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    // Timezone is optional; the server falls back to UTC.
  }
  if (rest.body && !reqHeaders.has('Content-Type')) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  const token = adminAuth ? adminBearerToken : userBearerToken;
  if (token && !reqHeaders.has('Authorization')) {
    reqHeaders.set('Authorization', `Bearer ${token}`);
  }

  let res: Response, text: string;
  try {
    res = await fetch(url, { ...rest, headers: reqHeaders, credentials: 'same-origin' });
    text = await res.text();
  } catch (err) {
    const name = (err as Error)?.name;
    if (name === 'AbortError') throw err;
    const failed = new Error(name === 'TimeoutError' ? 'The server took too long to respond. Please try again.' : 'Could not reach REPWISE. Check your connection and try again.'); // browsers say "Failed to fetch" or "Load failed"
    if (name === 'TimeoutError') failed.name = 'SlowError'; // waited long enough already
    throw failed;
  }

  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { error: text };
    }
  }

  if (!res.ok) {
    const err: ApiError = new Error(String(json.error || `Request failed (${res.status})`));
    err.status = res.status;
    err.data = json;
    if (res.status === 403 && json.code === 'PRO_REQUIRED' && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(PRO_REQUIRED_EVENT, { detail: { feature: json.feature } }));
    }
    throw err;
  }

  const answer = localizeResponse(url, json) as T;
  if (changesSomething(method)) forgetAfter(url);
  else if (!adminAuth) remember(url, answer);
  if (typeof window !== 'undefined' && changesSomething(method) && XP_PATHS.test(url)) {
    window.dispatchEvent(new CustomEvent(XP_CHANGED_EVENT));
  }
  return answer;
}

/** Downloads a file the API returns (data export). Uses the same credentials and headers as apiRequest. */
export async function downloadApiFile(url: string, fallbackName: string): Promise<void> {
  const headers: Record<string, string> = { 'X-Requested-With': 'REPWISE-App' };
  if (userBearerToken) headers.Authorization = `Bearer ${userBearerToken}`;
  const res = await fetch(url, { headers, credentials: 'same-origin' });
  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const j = (await res.json()) as { error?: string };
      if (j.error) message = j.error;
    } catch {
      // keep the generic message
    }
    throw new Error(message);
  }
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

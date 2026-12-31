import { localizeResponse } from './units.ts';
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

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { adminAuth?: boolean } = {}
): Promise<T> {
  const { adminAuth, headers, ...rest } = options;
  if (pendingSignOut && (url === '/api/auth/login' || url === '/api/auth/signup')) await pendingSignOut;
  const reqHeaders = new Headers(headers);
  reqHeaders.set('X-Requested-With', 'REPWISE-App');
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

  let res: Response;
  try {
    res = await fetch(url, { ...rest, headers: reqHeaders, credentials: 'same-origin' });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new Error('Could not reach REPWISE. Check your connection and try again.'); // browsers say "Failed to fetch" or "Load failed"
  }

  const text = await res.text();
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

  if (typeof window !== 'undefined' && rest.method && rest.method !== 'GET' && XP_PATHS.test(url)) {
    window.dispatchEvent(new CustomEvent(XP_CHANGED_EVENT));
  }
  return localizeResponse(url, json) as T;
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

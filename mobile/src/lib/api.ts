/**
 * HTTP client for the REPWISE server (the same one the website uses).
 * Sends the sign-in token as a Bearer header, which the server accepts in place of the website's cookie.
 */
import { localizeResponse } from '@shared/utils/units';
import { forgetAfter, remember } from '@shared/utils/answers';
import { beforeRequest } from '@shared/utils/removals';
import { KEY_HEADER, changesSomething, isCreate, isRepeatable, newRequestKey, sharedWhileRunning, withRetries } from '@shared/utils/requestSafety';
import { API_URL } from './config';

let userToken: string | null = null;
let adminToken: string | null = null; // admin passcode sessions are kept in memory only
let onUnauthorized: (() => void) | null = null;

export function setUserToken(token: string | null): void {
  userToken = token;
}
export function setAdminToken(token: string | null): void {
  adminToken = token;
}
export function getAdminToken(): string | null {
  return adminToken;
}
/** Called when the server says the saved sign-in is no longer valid (expired, revoked, password changed). */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  /** True when the server could not be reached at all (offline, DNS, timeout). */
  network: boolean;
  constructor(message: string, status = 0, data: Record<string, unknown> = {}, network = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.network = network;
  }
}

/** Headers for the live coach stream, which reads the raw response body instead of going through api(). */
export function streamAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'X-Requested-With': 'REPWISE-App' };
  try {
    headers['X-Timezone'] = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // Optional; the server falls back to UTC.
  }
  if (userToken) headers.Authorization = `Bearer ${userToken}`;
  return headers;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Use the admin session token instead of the user's. */
  admin?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** False for a caller that keeps and repeats its own requests, such as the queue of finished workouts. */
  retry?: boolean;
}

const xpListeners = new Set<() => void>();
/** Subscribe to "something that can earn XP just succeeded" (workout, cardio, food, mobility, duels). Returns an unsubscribe. */
export function onXpChanged(cb: () => void): () => void {
  xpListeners.add(cb);
  return () => { xpListeners.delete(cb); };
}
/** Listener errors never break a save. */
export const emitXpChanged = (): void => xpListeners.forEach((cb) => { try { cb(); } catch { /* see above */ } });
const XP_PATHS = /^\/api\/(workouts|cardio|meals|nutrition|mobility|duels|challenges)(\/|$|\?)/;

const running = new Map<string, Promise<unknown>>();
/**
 * Asks the server. A request that got no answer, or met a restarting server, is sent again twice: with the same key if it changes something, so it
 * can never count double (see requestSafety). Good answers are remembered for the next visit to a screen (see answers).
 */
export function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET'), safe = isRepeatable(method, path), key = safe && changesSomething(method) ? newRequestKey() : null;
  return sharedWhileRunning(running, isCreate(method, path) ? `${method} ${path} ${JSON.stringify(options.body ?? null)}` : null, async () => {
    const wait = beforeRequest(method, path);
    if (wait) await wait;
    return withRetries(() => once<T>(path, options, key), { allowed: options.retry !== false && safe && !options.admin, stopped: () => options.signal?.aborted === true });
  });
}

async function once<T>(path: string, options: RequestOptions, key: string | null): Promise<T> {
  const { method = options.body !== undefined ? 'POST' : 'GET', body, admin, timeoutMs = 25_000 } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'REPWISE-App',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (key) headers[KEY_HEADER] = key;
  try {
    headers['X-Timezone'] = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // Optional; the server falls back to UTC.
  }
  const token = admin ? adminToken : userToken;
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  options.signal?.addEventListener('abort', () => controller.abort());

  let res: Response, raw: string;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    raw = await res.text();
  } catch (err) {
    const timedOut = (err as Error)?.name === 'AbortError';
    throw new ApiError(
      timedOut
        ? 'The server took too long to respond. Please try again.'
        : 'Could not reach REPWISE. Check your internet connection and try again.',
      0,
      {},
      true,
    );
  } finally {
    clearTimeout(timer);
  }

  let json: Record<string, unknown> = {};
  if (raw) {
    try {
      json = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      json = { error: raw.slice(0, 200) };
    }
  }

  if (!res.ok) {
    if (res.status === 401 && !admin && userToken && !path.startsWith('/api/auth/login')) {
      onUnauthorized?.();
    }
    throw new ApiError(String(json.error || `Request failed (${res.status}).`), res.status, json);
  }
  const answer = localizeResponse(path, json) as T;
  if (changesSomething(method)) forgetAfter(path);
  else if (!admin) remember(path, answer);
  if (changesSomething(method) && XP_PATHS.test(path)) emitXpChanged();
  return answer;
}

/** Friendly text for any thrown value. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/** Authenticated GET that returns the raw response text (used for CSV and JSON data exports). */
export async function apiText(path: string, timeoutMs = 60_000): Promise<string> {
  const headers: Record<string, string> = { 'X-Requested-With': 'REPWISE-App' };
  if (userToken) headers.Authorization = `Bearer ${userToken}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_URL}${path}`, { headers, signal: controller.signal });
    const raw = await res.text();
    if (!res.ok) {
      let message = `Request failed (${res.status}).`;
      try {
        message = String((JSON.parse(raw) as { error?: string }).error || message);
      } catch {
        // keep the generic message
      }
      throw new ApiError(message, res.status);
    }
    return raw;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError('Could not reach REPWISE. Check your internet connection and try again.', 0, {}, true);
  } finally {
    clearTimeout(timer);
  }
}

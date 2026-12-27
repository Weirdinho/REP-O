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

/** Fired when the server rejects a request because the feature needs REPWISE Pro. */
export const PRO_REQUIRED_EVENT = 'repwise:pro-required';

export interface ApiError extends Error {
  status?: number;
  data?: Record<string, unknown>;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { adminAuth?: boolean } = {}
): Promise<T> {
  const { adminAuth, headers, ...rest } = options;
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

  const res = await fetch(url, {
    ...rest,
    headers: reqHeaders,
    credentials: 'same-origin',
  });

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

  return json as T;
}

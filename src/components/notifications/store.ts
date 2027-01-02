import { apiRequest } from '../../utils/api';
import type { AppNotification, NotificationList } from '../../types/engagement.ts';

/** Module-level, provider-less store shared by the bell and the notification page. */
export interface NotificationState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  items: AppNotification[];
  unreadCount: number;
  nextBefore: string | null;
  loadingMore: boolean;
}

const INITIAL: NotificationState = { status: 'idle', error: null, items: [], unreadCount: 0, nextBefore: null, loadingMore: false };
let state: NotificationState = INITIAL;
const listeners = new Set<() => void>();
const newListeners = new Set<(n: AppNotification) => void>();

function set(patch: Partial<NotificationState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const notificationStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  getState: () => state,
  /** Fires for each `notification` SSE event (used for browser notifications). */
  onNew(l: (n: AppNotification) => void) {
    newListeners.add(l);
    return () => void newListeners.delete(l);
  },
  reset() {
    state = INITIAL;
    listeners.forEach((l) => l());
  },
};

const msg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Could not load notifications.');

export async function loadNotifications(): Promise<void> {
  if (state.status === 'loading') return;
  set({ status: state.items.length ? state.status : 'loading', error: null });
  try {
    const res = await apiRequest<NotificationList>('/api/notifications?limit=20');
    set({ status: 'ready', items: res.notifications, unreadCount: res.unreadCount, nextBefore: res.nextBefore, error: null });
  } catch (e) {
    set({ status: state.items.length ? 'ready' : 'error', error: msg(e) });
  }
}

export async function loadMoreNotifications(): Promise<void> {
  if (!state.nextBefore || state.loadingMore) return;
  set({ loadingMore: true });
  try {
    const res = await apiRequest<NotificationList>(`/api/notifications?limit=20&before=${encodeURIComponent(state.nextBefore)}`);
    const seen = new Set(state.items.map((n) => n.id));
    set({
      items: [...state.items, ...res.notifications.filter((n) => !seen.has(n.id))],
      unreadCount: res.unreadCount,
      nextBefore: res.nextBefore,
      loadingMore: false,
    });
  } catch (e) {
    set({ loadingMore: false });
    throw e;
  }
}

export async function markRead(id: string): Promise<void> {
  const target = state.items.find((n) => n.id === id);
  if (!target || target.read) return;
  set({ items: state.items.map((n) => (n.id === id ? { ...n, read: true } : n)), unreadCount: Math.max(0, state.unreadCount - 1) });
  try {
    await apiRequest(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
  } catch (e) {
    void refreshCount();
    set({ items: state.items.map((n) => (n.id === id ? { ...n, read: false } : n)) });
    throw e;
  }
}

export async function markAllRead(): Promise<void> {
  const before = state;
  set({ items: state.items.map((n) => ({ ...n, read: true })), unreadCount: 0 });
  try {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
  } catch (e) {
    set({ items: before.items, unreadCount: before.unreadCount });
    throw e;
  }
}

/** Takes it off the list and returns how to put it back. The caller tells the server (removeWithUndo). */
export function hideNotification(target: AppNotification): () => void {
  const at = state.items.findIndex((n) => n.id === target.id), unread = target.read ? 0 : 1;
  if (at < 0) return () => undefined;
  set({ items: state.items.filter((n) => n.id !== target.id), unreadCount: Math.max(0, state.unreadCount - unread) });
  return () => { if (!state.items.some((n) => n.id === target.id)) set({ items: [...state.items.slice(0, at), target, ...state.items.slice(at)], unreadCount: state.unreadCount + unread }); };
}

/** Fetches only the count; when it changed and the list is loaded, refreshes the list too. */
export async function refreshCount(): Promise<void> {
  try {
    const res = await apiRequest<{ unreadCount: number }>('/api/notifications/unread-count');
    const changed = res.unreadCount !== state.unreadCount;
    set({ unreadCount: res.unreadCount });
    if (changed && state.status === 'ready') void loadNotifications();
  } catch {
    // The count is best effort; the next poll tries again.
  }
}

// ---------- live updates (SSE + polling fallback) ----------
let users = 0;
let es: EventSource | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let attempts = 0;
let streamGaveUp = false;

function closeStream() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  es?.close();
  es = null;
}

function openStream() {
  if (typeof EventSource === 'undefined' || streamGaveUp || es) return;
  try {
    const source = new EventSource('/api/notifications/stream');
    es = source;
    source.onopen = () => {
      attempts = 0;
    };
    source.addEventListener('unread', (ev) => {
      try {
        const { unreadCount } = JSON.parse((ev as MessageEvent).data) as { unreadCount: number };
        if (typeof unreadCount === 'number') set({ unreadCount });
      } catch {
        // ignore malformed event
      }
    });
    source.addEventListener('notification', (ev) => {
      try {
        const n = JSON.parse((ev as MessageEvent).data) as AppNotification;
        if (!n?.id) return;
        if (!state.items.some((x) => x.id === n.id)) {
          set({ items: [n, ...state.items], unreadCount: n.read ? state.unreadCount : state.unreadCount + 1 });
        }
        newListeners.forEach((l) => l(n));
        // `unread` event (if sent) will correct the count; also verify shortly.
        setTimeout(() => void refreshCount(), 1500);
      } catch {
        // ignore malformed event
      }
    });
    source.onerror = () => {
      // The browser retries network blips by itself; a CLOSED stream (e.g. 401 for Bearer sessions) needs a manual retry with backoff.
      if (source.readyState !== EventSource.CLOSED) return;
      source.close();
      if (es === source) es = null;
      attempts += 1;
      if (attempts > 6) {
        streamGaveUp = true; // polling continues
        return;
      }
      const delay = Math.min(60_000, 2000 * 2 ** (attempts - 1));
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (users > 0) openStream();
      }, delay);
    };
  } catch {
    es = null;
  }
}

function onVisibility() {
  if (!document.hidden) void refreshCount();
}

/** Starts live updates (ref-counted: the desktop and mobile bells both call it). Returns a stop function. */
export function startLive(): () => void {
  users += 1;
  if (users === 1) {
    streamGaveUp = false;
    attempts = 0;
    void loadNotifications();
    openStream();
    pollTimer = setInterval(() => {
      if (!document.hidden) void refreshCount();
    }, 60_000);
    document.addEventListener('visibilitychange', onVisibility);
  }
  return () => {
    users = Math.max(0, users - 1);
    if (users === 0) {
      closeStream();
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}

// ---------- browser notification opt-in (works only while the app is open) ----------
const OPT_KEY = 'repwise:browser-notifications';
export const browserNotifications = {
  supported: () => typeof window !== 'undefined' && 'Notification' in window,
  permission: (): NotificationPermission | 'unsupported' => (typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'),
  enabled(): boolean {
    try {
      return localStorage.getItem(OPT_KEY) === '1' && browserNotifications.permission() === 'granted';
    } catch {
      return false;
    }
  },
  setEnabled(on: boolean) {
    try {
      if (on) localStorage.setItem(OPT_KEY, '1');
      else localStorage.removeItem(OPT_KEY);
    } catch {
      // storage unavailable
    }
  },
  async request(): Promise<NotificationPermission | 'unsupported'> {
    if (!browserNotifications.supported()) return 'unsupported';
    const p = await Notification.requestPermission();
    browserNotifications.setEnabled(p === 'granted');
    return p;
  },
  show(n: AppNotification) {
    try {
      if (document.hidden && browserNotifications.enabled()) new Notification(n.title, { body: n.body, tag: n.id });
    } catch {
      // some browsers throw outside secure contexts
    }
  },
};
notificationStore.onNew((n) => browserNotifications.show(n));

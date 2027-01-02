/**
 * In-app notification store for the mobile app.
 *
 * There is no remote push and no locally scheduled notification (expo-notifications is not installed).
 * Notifications are created by the server and shown here; the unread count is refreshed by polling
 * GET /api/notifications/unread-count every 60 s while the app is in the foreground, immediately when the app
 * returns to the foreground, and once the app has finished booting. The poll pauses while the app is in the background.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { putBack } from '@shared/utils/removals';
import { AppState, type AppStateStatus } from 'react-native';
import { router, type Href } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import type { AppNotification, NotificationLink, NotificationList } from '@shared/types/engagement';

export interface NotificationState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  items: AppNotification[];
  unreadCount: number;
  nextBefore: string | null;
  loadingMore: boolean;
  /** True when the poll saw more unread items than the loaded list knows about. */
  stale: boolean;
}

const INITIAL: NotificationState = { status: 'idle', error: null, items: [], unreadCount: 0, nextBefore: null, loadingMore: false, stale: false };
let state: NotificationState = INITIAL;
const listeners = new Set<() => void>();
let currentUid: string | null = null;
let epoch = 0; // bumped on reset so late responses from a previous account are dropped

function set(patch: Partial<NotificationState>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export function resetNotifications(): void {
  epoch += 1;
  state = INITIAL;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useNotificationState = (): NotificationState => useSyncExternalStore(subscribe, () => state, () => state);

export async function refreshUnreadCount(): Promise<void> {
  const e = epoch;
  try {
    const res = await api<{ unreadCount: number }>('/api/notifications/unread-count');
    if (e !== epoch) return;
    const n = Number.isFinite(res.unreadCount) ? res.unreadCount : 0;
    const loadedUnread = state.items.filter((i) => !i.read).length;
    set({ unreadCount: n, stale: state.status === 'ready' && n > loadedUnread && n !== state.unreadCount ? true : state.stale });
  } catch {
    // Polling failures are silent; the next tick tries again.
  }
}

export async function loadNotifications(): Promise<void> {
  if (state.status === 'loading') return;
  const e = epoch;
  set({ status: state.items.length ? state.status : 'loading', error: null });
  try {
    const res = await api<NotificationList>('/api/notifications?limit=20');
    if (e !== epoch) return;
    set({ status: 'ready', items: res.notifications, unreadCount: res.unreadCount, nextBefore: res.nextBefore, error: null, stale: false });
  } catch (err) {
    if (e !== epoch) return;
    set({ status: state.items.length ? 'ready' : 'error', error: errorMessage(err, 'Could not load notifications.') });
  }
}

export async function loadMoreNotifications(): Promise<void> {
  if (!state.nextBefore || state.loadingMore) return;
  const e = epoch;
  set({ loadingMore: true });
  try {
    const res = await api<NotificationList>(`/api/notifications?limit=20&before=${encodeURIComponent(state.nextBefore)}`);
    if (e !== epoch) return;
    const seen = new Set(state.items.map((n) => n.id));
    set({ items: [...state.items, ...res.notifications.filter((n) => !seen.has(n.id))], nextBefore: res.nextBefore, unreadCount: res.unreadCount, loadingMore: false });
  } catch (err) {
    if (e === epoch) set({ loadingMore: false });
    throw err;
  }
}

export async function markRead(id: string): Promise<void> {
  const item = state.items.find((n) => n.id === id);
  if (item && item.read) return;
  const before = state;
  set({ items: state.items.map((n) => (n.id === id ? { ...n, read: true } : n)), unreadCount: Math.max(0, state.unreadCount - (item ? 1 : 0)) });
  try {
    const res = await api<{ unreadCount?: number }>(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
    if (typeof res.unreadCount === 'number') set({ unreadCount: res.unreadCount });
  } catch (err) {
    set({ items: before.items, unreadCount: before.unreadCount });
    throw err;
  }
}

export async function markAllRead(): Promise<void> {
  const before = state;
  set({ items: state.items.map((n) => ({ ...n, read: true })), unreadCount: 0 });
  try {
    await api('/api/notifications/read-all', { method: 'POST' });
  } catch (err) {
    set({ items: before.items, unreadCount: before.unreadCount });
    throw err;
  }
}

/** Takes it off the list and returns how to put it back. The caller tells the server (removeWithUndo). */
export function hideNotification(item: AppNotification): () => void {
  const at = state.items.findIndex((n) => n.id === item.id), unread = item.read ? 0 : 1, mine = epoch;
  if (at < 0) return () => undefined;
  set({ items: state.items.filter((n) => n.id !== item.id), unreadCount: Math.max(0, state.unreadCount - unread) });
  return () => { if (mine === epoch && !state.items.some((n) => n.id === item.id)) set({ items: putBack(state.items, item, at), unreadCount: state.unreadCount + unread }); };
}

// ---------- polling ----------
const POLL_MS = 60_000;
let pollers = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let appSub: { remove: () => void } | null = null;

function startTimer(): void {
  if (timer) return;
  timer = setInterval(() => void refreshUnreadCount(), POLL_MS);
}
function stopTimer(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
function onAppState(s: AppStateStatus): void {
  if (s === 'active') {
    void refreshUnreadCount();
    startTimer();
  } else stopTimer();
}

/**
 * Subscribes the caller to the notification store and keeps the unread count fresh. Safe to use in several
 * screens at once: one shared timer runs while at least one caller is mounted, the user is signed in and the app
 * has finished booting. Returns the live state.
 */
export function useNotifications(): NotificationState {
  const { user, boot } = useApp();
  const uid = user?.id ?? null;
  const s = useNotificationState();

  // A different account (or sign-out) must never see the previous account's notifications.
  useEffect(() => {
    if (uid !== currentUid) {
      currentUid = uid;
      resetNotifications();
    }
  }, [uid]);

  const live = !!uid && boot === 'ready';
  useEffect(() => {
    if (!live) return;
    pollers += 1;
    if (pollers === 1) {
      appSub = AppState.addEventListener('change', onAppState);
      if (AppState.currentState === 'active') startTimer();
    }
    void refreshUnreadCount();
    return () => {
      pollers -= 1;
      if (pollers <= 0) {
        pollers = 0;
        stopTimer();
        appSub?.remove();
        appSub = null;
      }
    };
  }, [live, uid]);

  return s;
}

// ---------- links ----------
/** Mobile route for a stored NotificationLink; null when it should only be marked read. */
export function notificationHref(link: NotificationLink | null | undefined): Href | null {
  if (!link || typeof link.tab !== 'string') return null;
  const section = typeof link.section === 'string' && link.section ? link.section.slice(0, 40) : undefined;
  const id = typeof link.id === 'string' && link.id ? link.id.slice(0, 80) : undefined;
  switch (link.tab) {
    case 'home': return '/';
    case 'workouts': return '/plans';
    case 'cardio': return '/cardio';
    case 'progress': return section === 'weekly-review' ? '/training/weekly-review' : section === 'strength' ? '/progress/strength' : section === 'recovery' ? '/training/recovery' : section === 'bodymap' ? '/progress/muscle-map' : '/progress';
    case 'nutrition': return '/nutrition';
    case 'profile': return '/profile';
    case 'pricing': return '/subscription';
    case 'notifications': return section === 'settings' ? '/notification-settings' : '/notifications';
    case 'community': {
      if (section === 'challenges' && id) return { pathname: '/community/challenge/[id]', params: { id } };
      if (section === 'leaderboard-settings') return '/community/leaderboard-settings';
      const s = section === 'badges' || section === 'leaderboard' || section === 'challenges' ? section : undefined;
      return s ? { pathname: '/community', params: { section: s } } : '/community';
    }
    default: return null;
  }
}

export function openNotificationLink(link: NotificationLink | null | undefined): void {
  const href = notificationHref(link);
  if (!href) return;
  if (typeof href === 'string' && ['/', '/plans', '/nutrition', '/profile'].includes(href)) router.navigate(href);
  else router.push(href);
}

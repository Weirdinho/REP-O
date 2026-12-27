import type { NotificationLink } from '../types/engagement.ts';

/** Tabs a notification may open. Mirrors the web ConsumerTab values that exist for deep links. */
export type LinkTab = NotificationLink['tab'];

export interface ResolvedLink {
  tab: LinkTab;
  intent?: { section?: string; id?: string };
}

const TABS: ReadonlySet<string> = new Set(['home', 'workouts', 'cardio', 'progress', 'nutrition', 'community', 'profile', 'pricing', 'notifications']);

/**
 * Maps a stored NotificationLink to the arguments for `openTab(tab, intent)`.
 * Unknown or missing links return null (the notification is only marked read, nothing navigates).
 */
export function resolveNotificationLink(link: NotificationLink | null | undefined): ResolvedLink | null {
  if (!link || typeof link.tab !== 'string' || !TABS.has(link.tab)) return null;
  const section = typeof link.section === 'string' && link.section ? link.section.slice(0, 40) : undefined;
  const id = typeof link.id === 'string' && link.id ? link.id.slice(0, 80) : undefined;
  return { tab: link.tab, ...(section || id ? { intent: { ...(section ? { section } : {}), ...(id ? { id } : {}) } } : {}) };
}

/** Which day bucket a timestamp falls in, relative to `now`, in the viewer's local time. */
export function dayBucket(iso: string, now: Date = new Date()): 'today' | 'yesterday' | string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'earlier';
  const key = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  if (key(d) === key(now)) return 'today';
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (key(d) === key(y)) return 'yesterday';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Compact relative time ("just now", "5 min ago", "3 h ago", "2 d ago"), falling back to a locale date. */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const sec = Math.round((now.getTime() - t) / 1000);
  if (sec < 45) return 'just now';
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min ago`;
  if (sec < 86_400) return `${Math.round(sec / 3600)} h ago`;
  if (sec < 7 * 86_400) return `${Math.round(sec / 86_400)} d ago`;
  return new Date(t).toLocaleDateString();
}

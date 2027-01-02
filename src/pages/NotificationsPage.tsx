import React, { useEffect, useMemo, useState } from 'react';
import { SkeletonRows } from '../components/Skeleton';
import { CheckCheck, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { dayBucket, resolveNotificationLink } from '../utils/notificationLinks';
import { BTN_GHOST, CARD, ErrorState, MUTED } from '../components/nutrition/ui';
import { NotificationRow } from '../components/notifications/NotificationRow';
import { NotificationPreferences } from '../components/notifications/NotificationPreferences';
import { loadMoreNotifications, loadNotifications, markAllRead, markRead, hideNotification, useNotifications } from '../components/notifications/useNotifications';
import type { AppNotification } from '../types/engagement.ts';

const SEG = (on: boolean) =>
  `min-h-[44px] sm:min-h-[36px] rounded-lg px-3.5 text-xs font-semibold transition ${on ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'}`;

function bucketTitle(b: string): string {
  if (b === 'today') return 'Today';
  if (b === 'yesterday') return 'Yesterday';
  if (b === 'earlier') return 'Earlier';
  const [y, m, d] = b.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export const NotificationsPage: React.FC = () => {
  const { openTab, notify, removeWithUndo, tabIntent, clearTabIntent } = useApp();
  const n = useNotifications();
  const [view, setView] = useState<'inbox' | 'settings'>('inbox');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (tabIntent) {
      if (tabIntent.section === 'settings') setView('settings');
      clearTabIntent();
    }
  }, [tabIntent, clearTabIntent]);

  useEffect(() => {
    void loadNotifications();
  }, []);

  const visible = useMemo(() => (filter === 'unread' ? n.items.filter((i) => !i.read) : n.items), [n.items, filter]);
  const groups = useMemo(() => {
    const out: Array<{ key: string; items: AppNotification[] }> = [];
    for (const item of visible) {
      const key = dayBucket(item.createdAt);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(item);
      else out.push({ key, items: [item] });
    }
    return out;
  }, [visible]);

  const open = (item: AppNotification) => {
    void markRead(item.id).catch(() => notify('Could not mark that notification as read.', 'error'));
    const link = resolveNotificationLink(item.link);
    if (link && !(link.tab === 'notifications' && !link.intent)) openTab(link.tab, link.intent);
    else if (link?.tab === 'notifications') setView(link.intent?.section === 'settings' ? 'settings' : 'inbox');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={`text-xs font-medium ${MUTED}`} role="status" aria-live="polite">
            {n.unreadCount > 0 ? `${n.unreadCount} unread` : 'All caught up'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Notifications</h1>
        </div>
        <div className="inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1" role="group" aria-label="Notification views">
          <button type="button" aria-pressed={view === 'inbox'} onClick={() => setView('inbox')} className={SEG(view === 'inbox')}>Inbox</button>
          <button type="button" aria-pressed={view === 'settings'} onClick={() => setView('settings')} className={SEG(view === 'settings')}>Settings</button>
        </div>
      </div>

      {view === 'settings' ? (
        <NotificationPreferences />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1" role="group" aria-label="Filter">
              <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')} className={SEG(filter === 'all')}>All</button>
              <button type="button" aria-pressed={filter === 'unread'} onClick={() => setFilter('unread')} className={SEG(filter === 'unread')}>Unread</button>
            </div>
            <button
              type="button"
              disabled={n.unreadCount === 0}
              onClick={() => void markAllRead().catch(() => notify('Could not mark all as read.', 'error'))}
              className={BTN_GHOST}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" /> Mark all as read
            </button>
          </div>

          {n.status === 'loading' || n.status === 'idle' ? (
            <SkeletonRows rows={5} label="Loading notifications" className={CARD} />
          ) : n.status === 'error' ? (
            <ErrorState message={n.error ?? 'Could not load notifications.'} onRetry={() => void loadNotifications()} />
          ) : groups.length === 0 ? (
            <div className={`${CARD} p-8 text-center space-y-2`}>
              <p className="text-sm font-semibold">{filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}</p>
              <p className={`text-xs ${MUTED}`}>
                {filter === 'unread' && n.nextBefore
                  ? 'Nothing unread in what is loaded. Older notifications may still be unread.'
                  : 'Workout summaries, badges, challenge updates and reminders will appear here.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <section key={g.key} aria-label={bucketTitle(g.key)}>
                  <h2 className={`mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wide ${MUTED}`}>{bucketTitle(g.key)}</h2>
                  <ul className={`${CARD} divide-y divide-black/8 dark:divide-white/8 overflow-hidden`}>
                    {g.items.map((item) => (
                      <NotificationRow
                        key={item.id}
                        n={item}
                        onOpen={open}
                        onDelete={(x) => removeWithUndo('Notification deleted.', { path: `/api/notifications/${encodeURIComponent(x.id)}`, affects: /^\/api\/notifications/, restore: hideNotification(x), failedText: 'Could not delete that notification.' })}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {n.status === 'ready' && n.nextBefore && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={n.loadingMore}
                onClick={() => void loadMoreNotifications().catch(() => notify('Could not load older notifications.', 'error'))}
                className={BTN_GHOST}
              >
                {n.loadingMore && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Load more
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

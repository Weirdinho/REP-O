import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { resolveNotificationLink } from '../utils/notificationLinks';
import {
  loadNotifications,
  markAllRead,
  markRead,
  notificationStore,
  startLive,
  useNotifications,
} from './notifications/useNotifications';
import { NotificationRow } from './notifications/NotificationRow';
import type { AppNotification } from '../types/engagement.ts';

let lastUserId: string | null = null;

/** Bell with unread badge. Desktop: popover with the latest 8. Mobile: opens the full notification page. */
export const NotificationBell: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { user, openTab, notify, view } = useApp();
  const n = useNotifications();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const userId = user?.id ?? null;
  const active = Boolean(userId) && view === 'consumer';

  useEffect(() => {
    if (!active) return;
    if (lastUserId !== userId) {
      notificationStore.reset();
      lastUserId = userId;
    }
    return startLive();
  }, [active, userId]);

  useEffect(() => {
    if (!userId) lastUserId = null;
  }, [userId]);

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) btnRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const width = Math.min(380, window.innerWidth - 16);
    setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>('button')?.focus();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  if (!active) return null;

  const count = n.unreadCount;
  const label = count > 0 ? `Notifications, ${count} unread` : 'Notifications, none unread';
  const badge = count > 9 ? '9+' : String(count);

  const onClick = () => {
    if (window.matchMedia('(min-width: 1024px)').matches) {
      setOpen((o) => !o);
      if (!open && n.status !== 'ready') void loadNotifications();
    } else {
      openTab('notifications');
    }
  };

  const openItem = (item: AppNotification) => {
    void markRead(item.id).catch(() => notify('Could not mark that notification as read.', 'error'));
    const link = resolveNotificationLink(item.link);
    close(false);
    if (link) openTab(link.tab, link.intent);
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`relative inline-flex h-9 w-9 min-[390px]:h-10 min-[390px]:w-10 shrink-0 items-center justify-center rounded-xl border border-black/12 dark:border-white/12 text-[#5A635C] hover:text-[#111412] dark:text-[#929B94] dark:hover:text-[#F4F6F2] transition focus-visible:outline-2 focus-visible:outline-[#B7F36B] lg:h-9 lg:w-9 lg:rounded-lg ${className}`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B7F36B] px-1 text-[10px] font-bold leading-none text-[#0B0D0C]"
          >
            {badge}
          </span>
        )}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {count > 0 ? `${count} unread notification${count === 1 ? '' : 's'}` : 'No unread notifications'}
      </span>
      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Notifications"
            style={{ top: pos.top, left: pos.left, width: Math.min(380, window.innerWidth - 16) }}
            className="fixed z-50 overflow-hidden rounded-2xl border border-black/10 bg-white text-[#111412] shadow-2xl dark:border-white/10 dark:bg-[#151917] dark:text-[#F4F6F2]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-black/8 px-4 py-2.5 dark:border-white/8">
              <h2 className="font-display text-sm font-bold">Notifications</h2>
              <button
                type="button"
                disabled={count === 0}
                onClick={() => void markAllRead().catch(() => notify('Could not mark all as read.', 'error'))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-[#111412] hover:underline disabled:opacity-40 dark:text-[#B7F36B]"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Mark all read
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              {n.status === 'loading' || n.status === 'idle' ? (
                <div role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-[#5A635C] dark:text-[#929B94]">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading…
                </div>
              ) : n.status === 'error' ? (
                <div role="alert" className="space-y-2 px-4 py-6 text-center">
                  <p className="text-sm font-semibold">{n.error ?? 'Could not load notifications.'}</p>
                  <button type="button" onClick={() => void loadNotifications()} className="min-h-[44px] rounded-xl border border-black/12 px-4 text-xs font-semibold dark:border-white/12">
                    Try again
                  </button>
                </div>
              ) : n.items.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-[#5A635C] dark:text-[#929B94]">You're all caught up. New activity will show up here.</p>
              ) : (
                <ul className="divide-y divide-black/8 dark:divide-white/8">
                  {n.items.slice(0, 8).map((item) => (
                    <NotificationRow key={item.id} n={item} onOpen={openItem} compact />
                  ))}
                </ul>
              )}
            </div>
            <div className="border-t border-black/8 p-2 dark:border-white/8">
              <button
                type="button"
                onClick={() => {
                  close(false);
                  openTab('notifications');
                }}
                className="min-h-[44px] w-full rounded-xl text-center text-xs font-semibold hover:bg-black/5 dark:text-[#B7F36B] dark:hover:bg-white/5"
              >
                See all notifications
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

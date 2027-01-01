import React from 'react';
import { Bell, ChevronRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useNotifications } from '../notifications/useNotifications';

/** Settings row for notifications. Badges and the leaderboard profile live in Community. */
export const ProfileEngagementRows: React.FC = () => {
  const { openTab } = useApp();
  const { unreadCount } = useNotifications();
  return (
    <button type="button" onClick={() => openTab('notifications', { section: 'settings' })} className="flex min-h-[44px] w-full items-center justify-between gap-3 border-b border-black/8 dark:border-white/8 pb-4 text-left focus-visible:outline-2 focus-visible:outline-[#B7F36B]">
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" /> Notifications</span>
        <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">Choose what you hear about, reminder time and timezone{unreadCount > 0 ? ` · ${unreadCount} unread` : ''}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-[#5A635C] dark:text-[#929B94]" aria-hidden="true" />
    </button>
  );
};

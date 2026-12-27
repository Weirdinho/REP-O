import React, { useEffect, useState } from 'react';
import { Award, Bell, ChevronRight, Trophy } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import type { BadgeStatus, LeaderboardProfile } from '../../types/engagement.ts';
import { useNotifications } from '../notifications/useNotifications';

const ROW = 'flex min-h-[44px] w-full items-center justify-between gap-3 border-b border-black/8 dark:border-white/8 pb-4 text-left focus-visible:outline-2 focus-visible:outline-[#B7F36B]';

/** Compact rows for the Profile > Preferences tab: badges, notification settings and leaderboard profile. */
export const ProfileEngagementRows: React.FC = () => {
  const { openTab } = useApp();
  const { unreadCount } = useNotifications();
  const [badges, setBadges] = useState<BadgeStatus[] | null>(null);
  const [lb, setLb] = useState<LeaderboardProfile | null>(null);

  useEffect(() => {
    apiRequest<{ badges: BadgeStatus[] }>('/api/badges').then((r) => setBadges(r.badges)).catch(() => setBadges(null));
    apiRequest<{ profile: LeaderboardProfile }>('/api/leaderboard/profile').then((r) => setLb(r.profile)).catch(() => setLb(null));
  }, []);

  const earned = badges?.filter((b) => b.unlocked) ?? [];
  return (
    <>
      <button type="button" onClick={() => openTab('community', { section: 'badges' })} className={ROW}>
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold"><Award className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" /> Badges</span>
          <span className="block truncate text-xs text-[#5A635C] dark:text-[#929B94]">
            {badges ? (earned.length ? `${earned.length} of ${badges.length} earned: ${earned.slice(0, 3).map((b) => b.definition.name).join(', ')}${earned.length > 3 ? '…' : ''}` : `None earned yet (${badges.length} to collect)`) : 'View your badges'}
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#5A635C] dark:text-[#929B94]" aria-hidden="true" />
      </button>
      <button type="button" onClick={() => openTab('notifications', { section: 'settings' })} className={ROW}>
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" /> Notifications</span>
          <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">Choose what you hear about, reminder time and timezone{unreadCount > 0 ? ` · ${unreadCount} unread` : ''}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#5A635C] dark:text-[#929B94]" aria-hidden="true" />
      </button>
      <button type="button" onClick={() => openTab('community', { section: 'leaderboard-settings' })} className={ROW}>
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold"><Trophy className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" /> Leaderboard profile</span>
          <span className="block text-xs text-[#5A635C] dark:text-[#929B94]">{lb ? (lb.optedIn ? `Visible as ${lb.displayName}${lb.handle ? ` (@${lb.handle})` : ''}` : 'Not on the leaderboard (private)') : 'Manage what you share'}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#5A635C] dark:text-[#929B94]" aria-hidden="true" />
      </button>
    </>
  );
};

import React from 'react';
import { Trash2 } from 'lucide-react';
import type { AppNotification } from '../../types/engagement.ts';
import { relativeTime } from '../../utils/notificationLinks';
import { CategoryIcon, categoryLabel } from './categoryMeta';

/** One notification: the main area opens its deep link, the trash button deletes it. */
export const NotificationRow: React.FC<{
  n: AppNotification;
  onOpen: (n: AppNotification) => void;
  onDelete?: (n: AppNotification) => void;
  compact?: boolean;
}> = ({ n, onOpen, onDelete, compact }) => (
  <li className={`flex items-stretch gap-1 ${n.read ? '' : 'bg-[#B7F36B]/8'}`}>
    <button
      type="button"
      onClick={() => onOpen(n)}
      className="flex min-h-[44px] min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#B7F36B]"
    >
      <span
        className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
          n.read ? 'bg-black/5 text-[#5A635C] dark:bg-white/8 dark:text-[#929B94]' : 'bg-[#B7F36B] text-[#0B0D0C]'
        }`}
      >
        <CategoryIcon category={n.category} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#5A635C] dark:text-[#929B94]">{categoryLabel(n.category)}</span>
          {!n.read && (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-[#B7F36B]" aria-hidden="true" />
              <span className="sr-only">Unread</span>
            </>
          )}
        </span>
        <span className={`block text-sm ${n.read ? 'font-medium' : 'font-semibold'}`}>{n.title}</span>
        {n.body && <span className={`block text-xs text-[#5A635C] dark:text-[#929B94] ${compact ? 'line-clamp-2' : ''}`}>{n.body}</span>}
        <span className="mt-0.5 block text-[11px] text-[#5A635C] dark:text-[#929B94]">
          <time dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString()}>
            {relativeTime(n.createdAt)}
          </time>
        </span>
      </span>
    </button>
    {onDelete && (
      <button
        type="button"
        onClick={() => onDelete(n)}
        aria-label={`Delete notification: ${n.title}`}
        className="my-1 mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center self-center rounded-xl text-[#5A635C] hover:bg-black/5 hover:text-red-400 dark:text-[#929B94] dark:hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
    )}
  </li>
);

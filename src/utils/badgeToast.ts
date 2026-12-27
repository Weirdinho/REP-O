import type { BadgeUnlock } from '../types/engagement.ts';

/** Announces badges returned by a workout or cardio save (`newBadges`) through the app's toast. */
export function announceBadges(notify: (title: string, tone?: 'success' | 'info' | 'error') => void, badges?: BadgeUnlock[]): void {
  for (const b of (badges ?? []).slice(0, 3)) notify(`Badge unlocked: ${b.name}`, 'success');
}

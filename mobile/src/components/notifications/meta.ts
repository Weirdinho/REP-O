import type { NotificationCategory } from '@shared/types/engagement';
import type { IconName } from '@/components/ui';

export const CATEGORY_ICON: Record<NotificationCategory, IconName> = {
  workout_reminder: 'alarm-outline',
  scheduled_workout: 'calendar-outline',
  workout_complete: 'checkmark-circle-outline',
  personal_record: 'trending-up-outline',
  milestone: 'flag-outline',
  challenge_invite: 'mail-outline',
  challenge_update: 'timer-outline',
  challenge_complete: 'trophy-outline',
  badge: 'ribbon-outline',
  level_up: 'arrow-up-circle-outline',
  challenge_new: 'sparkles-outline',
  leaderboard: 'podium-outline',
  winback: 'leaf-outline',
  weekly_review: 'clipboard-outline',
  consistency: 'checkbox-outline',
  coach_tip: 'bulb-outline',
  schedule_update: 'calendar-number-outline',
  billing: 'card-outline',
  security: 'shield-checkmark-outline',
};
export const categoryIcon = (c: string): IconName => CATEGORY_ICON[c as NotificationCategory] ?? 'notifications-outline';

/** "Today" / "Yesterday" / a readable date for a dayBucket key. */
export function bucketTitle(b: string): string {
  if (b === 'today') return 'Today';
  if (b === 'yesterday') return 'Yesterday';
  if (b === 'earlier') return 'Earlier';
  const [y, m, d] = b.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

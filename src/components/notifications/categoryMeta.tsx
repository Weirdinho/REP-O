import React from 'react';
import { Award, ArrowUpCircle, BellRing, CalendarCheck, CalendarSync, Lightbulb, Sparkles, ClipboardList, CalendarClock, CheckCircle2, Clock, CreditCard, Crown, Flag, Shield, Target, TrendingUp, Trophy, UserPlus } from 'lucide-react';
import { NOTIFICATION_CATEGORIES, type NotificationCategory } from '../../types/engagement.ts';

const ICONS: Record<NotificationCategory, React.ComponentType<{ className?: string }>> = {
  workout_reminder: Clock,
  scheduled_workout: CalendarClock,
  workout_complete: CheckCircle2,
  personal_record: TrendingUp,
  milestone: Flag,
  challenge_invite: UserPlus,
  challenge_update: Target,
  challenge_complete: Trophy,
  badge: Award,
  level_up: ArrowUpCircle,
  challenge_new: Sparkles,
  leaderboard: Crown,
  winback: BellRing,
  weekly_review: ClipboardList,
  consistency: CalendarCheck,
  coach_tip: Lightbulb,
  schedule_update: CalendarSync,
  billing: CreditCard,
  security: Shield,
};

export const categoryLabel = (c: NotificationCategory): string => NOTIFICATION_CATEGORIES.find((x) => x.id === c)?.label ?? 'Notification';

export const CategoryIcon: React.FC<{ category: NotificationCategory; className?: string }> = ({ category, className = 'h-4 w-4' }) => {
  const Icon = ICONS[category] ?? BellRing;
  return <Icon className={className} aria-hidden="true" />;
};

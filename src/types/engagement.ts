/** Shared (server, web, mobile) types for notifications, challenges, badges and leaderboards. */

// ---------- NOTIFICATIONS ----------
export type NotificationCategory =
  | 'workout_reminder'
  | 'scheduled_workout'
  | 'workout_complete'
  | 'personal_record'
  | 'milestone'
  | 'challenge_invite'
  | 'challenge_update'
  | 'challenge_complete'
  | 'badge'
  | 'leaderboard'
  | 'winback'
  | 'weekly_review'
  | 'billing'
  | 'security';

export const NOTIFICATION_CATEGORIES: Array<{ id: NotificationCategory; label: string; description: string; /** Security and billing notices cannot be switched off. */ locked?: boolean }> = [
  { id: 'workout_reminder', label: 'Workout reminders', description: 'A nudge on a planned training day if you have not trained yet.' },
  { id: 'scheduled_workout', label: 'Scheduled workouts', description: 'Your planned session for the day.' },
  { id: 'workout_complete', label: 'Workout confirmations', description: 'A summary when you finish a workout or cardio session.' },
  { id: 'personal_record', label: 'Personal records', description: 'When you set a new personal record.' },
  { id: 'milestone', label: 'Progress milestones', description: 'Workout-count and streak milestones.' },
  { id: 'challenge_invite', label: 'Challenge invitations', description: 'When someone invites you to a challenge.' },
  { id: 'challenge_update', label: 'Challenge updates', description: 'Halfway marks and ending-soon reminders.' },
  { id: 'challenge_complete', label: 'Challenge completion', description: 'When you complete a challenge.' },
  { id: 'badge', label: 'Badge unlocks', description: 'When you earn a badge.' },
  { id: 'leaderboard', label: 'Leaderboard changes', description: 'Only big moves: entering the top 3 or top 10.' },
  { id: 'weekly_review', label: 'Weekly training review', description: 'A note at the start of the week when your review of last week is ready.' },
  { id: 'winback', label: 'Gentle check-ins', description: 'At most two low-key messages if you have been away for a while. Never guilt, never urgency.' },
  { id: 'billing', label: 'Subscription and billing', description: 'Trial ending, renewals and payment notices.', locked: true },
  { id: 'security', label: 'Account and security', description: 'Password changes and other account notices.', locked: true },
];

/** Where tapping a notification goes. `tab` matches the web ConsumerTab / mobile route; `id` is an optional entity. */
export interface NotificationLink {
  tab: 'home' | 'workouts' | 'cardio' | 'progress' | 'nutrition' | 'community' | 'profile' | 'pricing' | 'notifications';
  /** Sub-screen hint, e.g. 'challenges', 'badges', 'leaderboard', 'settings'. */
  section?: string;
  id?: string;
}

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link?: NotificationLink;
  read: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  /** Categories the person switched off (locked categories can never appear here). */
  disabled: NotificationCategory[];
  /** Master switch for push on this person's devices (in-app notifications are unaffected). */
  pushEnabled: boolean;
  /** Pushes (except billing and security) are held during these local hours. */
  quietHours: { enabled: boolean; start: string; end: string };
  /** Weekly summary email. Off until the person turns it on. */
  weeklyDigest: boolean;
  /** Local time of the "you have not trained yet" reminder, HH:MM 24h. */
  reminderTime: string;
  /** IANA timezone used for reminders, streaks and leaderboard days, e.g. Africa/Lagos. */
  timezone: string;
}

export interface NotificationList {
  notifications: AppNotification[];
  unreadCount: number;
  /** Cursor for the next page (createdAt ISO of the last item) or null. */
  nextBefore: string | null;
}

// ---------- BADGES ----------
export type BadgeRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type BadgeCategory = 'workouts' | 'consistency' | 'strength' | 'cardio' | 'challenges' | 'habits';

export interface BadgeDefinition {
  id: string;
  name: string;
  description: string;
  /** What unlocks it, in plain words. */
  requirement: string;
  /** lucide-react icon name (web) / mapped glyph (mobile). */
  icon: string;
  rarity: BadgeRarity;
  category: BadgeCategory;
  /** The numeric target and the stat that is measured, so progress can be shown. */
  stat: BadgeStat;
  target: number;
  points: number;
}

export type BadgeStat =
  | 'workouts'
  | 'streakDays'
  | 'prs'
  | 'liftedKg'
  | 'cardioKm'
  | 'cardioSessions'
  | 'challengesCompleted'
  | 'fourDayWeekStreak'
  | 'earlyWorkouts';

export interface BadgeStatus {
  definition: BadgeDefinition;
  unlocked: boolean;
  unlockedAt?: string;
  /** Current value of the measured stat, capped at target for display. */
  progress: number;
}

// ---------- CHALLENGES ----------
export type ChallengeMetric =
  | 'workouts'
  | 'active_days'
  | 'streak_days'
  | 'weeks_with_4_days'
  | 'cardio_sessions'
  | 'cardio_distance_km'
  | 'cardio_minutes'
  | 'total_reps'
  | 'muscle_sets';

export type ChallengeCategory = 'workouts' | 'consistency' | 'cardio' | 'strength' | 'muscle';

export interface Challenge {
  id: string;
  name: string;
  description: string;
  category: ChallengeCategory;
  metric: ChallengeMetric;
  /** Unit label for progress, e.g. "workouts", "km". */
  unit: string;
  target: number;
  /** Only for metric 'muscle_sets'. */
  muscleGroup?: string;
  /** YYYY-MM-DD, inclusive. */
  startDate: string;
  endDate: string;
  kind: 'official' | 'custom';
  visibility: 'public' | 'private';
  /** Present only for the creator of a private challenge. */
  inviteCode?: string;
  /** Name of the badge or reward on completion, if any. */
  rewardBadgeId?: string;
  points: number;
  participantCount: number;
  status: 'upcoming' | 'active' | 'ended';
  createdByMe: boolean;
  /** The caller's own participation, if joined. */
  me?: ChallengeParticipation;
}

export interface ChallengeParticipation {
  joinedAt: string;
  /** Verified progress in the metric's unit. */
  progress: number;
  /** 0-1. */
  fraction: number;
  completed: boolean;
  completedAt?: string;
}

export interface ChallengeParticipantRow {
  rank: number;
  /** Display name for people with a public leaderboard profile, otherwise "Member". */
  displayName: string;
  avatarUrl?: string;
  /** Gallery avatar, only present when the person chose to show their avatar. */
  avatarId?: string;
  progress: number;
  fraction: number;
  completed: boolean;
  isMe: boolean;
}

// ---------- LEADERBOARDS ----------
export type LeaderboardPeriod = 'week' | 'month';
export type LeaderboardScope = 'community' | 'friends';

export interface LeaderboardProfile {
  /** False by default: nobody appears on a board until they opt in. */
  optedIn: boolean;
  displayName: string;
  /** Unique, lowercase, 3-20 chars (a-z 0-9 _). Lets friends find you. */
  handle?: string;
  showAvatar: boolean;
}

export interface LeaderboardRow {
  rank: number;
  /** Rank change since yesterday's standing within the same period: positive = moved up. */
  movement: number;
  displayName: string;
  handle?: string;
  avatarUrl?: string;
  /** Gallery avatar, only present when the person chose to show their avatar. */
  avatarId?: string;
  points: number;
  activeDays: number;
  /** Today's progress toward the next points tier is not shown; this is activeDays / days elapsed. */
  consistency: number;
  isMe: boolean;
}

export interface LeaderboardResponse {
  period: LeaderboardPeriod;
  scope: LeaderboardScope;
  /** YYYY-MM-DD inclusive. */
  startDate: string;
  endDate: string;
  rows: LeaderboardRow[];
  /** The caller's row (also present in rows when in the top list). Null if not opted in. */
  me: LeaderboardRow | null;
  /** Total opted-in people ranked in this scope. */
  totalRanked: number;
  optedIn: boolean;
  scoring: string[];
}

export interface FriendRow {
  handle: string;
  displayName: string;
  avatarUrl?: string;
  /** Gallery avatar, only present when the person chose to show their avatar. */
  avatarId?: string;
}

export interface BadgeUnlock {
  badgeId: string;
  name: string;
}

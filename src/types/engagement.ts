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
  | 'level_up'
  | 'challenge_new'
  | 'leaderboard'
  | 'winback'
  | 'weekly_review'
  | 'consistency'
  | 'coach_tip'
  | 'schedule_update'
  | 'billing'
  | 'security';

export const NOTIFICATION_CATEGORIES: Array<{ id: NotificationCategory; label: string; description: string; /** Security and billing notices cannot be switched off. */ locked?: boolean }> = [
  { id: 'workout_reminder', label: 'Workout reminders', description: 'A nudge on a planned training day if you have not trained yet.' },
  { id: 'scheduled_workout', label: 'Scheduled workouts', description: 'Your planned session for the day.' },
  { id: 'workout_complete', label: 'Workout confirmations', description: 'A summary when you finish a workout or cardio session.' },
  { id: 'personal_record', label: 'Personal records', description: 'When you set a new personal record.' },
  { id: 'milestone', label: 'Progress milestones', description: 'Workout-count and streak milestones.' },
  { id: 'challenge_invite', label: 'Challenge invitations', description: 'When someone invites you to a challenge.' },
  { id: 'challenge_new', label: 'New challenges', description: 'At most one note a week when a new weekly or monthly challenge opens, plus limited-time events.' },
  { id: 'challenge_update', label: 'Challenge updates', description: 'Halfway marks, one-step-to-go and ending-soon reminders for challenges you joined.' },
  { id: 'challenge_complete', label: 'Challenge completion', description: 'When you complete a challenge.' },
  { id: 'badge', label: 'Badge unlocks', description: 'When you earn a badge.' },
  { id: 'level_up', label: 'Level ups', description: 'When you reach a new level.' },
  { id: 'leaderboard', label: 'Leaderboard changes', description: 'Only big moves: entering the top 3 or top 10.' },
  { id: 'weekly_review', label: 'Weekly training review', description: 'A note at the start of the week when your review of last week is ready.' },
  { id: 'consistency', label: 'Weekly goal reminders', description: 'Late in the week, only if your goal is still within reach.' },
  { id: 'coach_tip', label: 'Training suggestions', description: 'When a lift has stopped moving and your logs show a way forward. Pro.' },
  { id: 'schedule_update', label: 'Schedule suggestions', description: 'When you keep training on other days than your plan says.' },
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
/** The collections badges are shown in. */
export type BadgeCategory = 'consistency' | 'strength' | 'endurance' | 'volume' | 'muscle' | 'nutrition' | 'mobility' | 'progress' | 'community' | 'special';

/** Name of a measured value. Seasonal badges use `event:<id>`. */
export type BadgeStat = string;

export interface BadgeDefinition {
  id: string;
  name: string;
  description: string;
  /** What unlocks it, in plain words. */
  requirement: string;
  /** Glyph key used by the badge artwork (web and native share the same keys). */
  icon: string;
  rarity: BadgeRarity;
  category: BadgeCategory;
  /** The numeric target and the stat that is measured, so progress can be shown. */
  stat: BadgeStat;
  target: number;
  /** Leaderboard-style points (kept for compatibility). */
  points: number;
  /** XP granted once when the badge unlocks. */
  xp: number;
  /** Progressive ladders: badges of one family are tiers 1..n. */
  family?: string;
  familyName?: string;
  tier?: number;
  /** Limited-edition badges can only be earned inside this window (YYYY-MM-DD, inclusive). */
  limited?: { start: string; end: string; label: string };
}

export interface BadgeStatus {
  definition: BadgeDefinition;
  unlocked: boolean;
  unlockedAt?: string;
  /** Current value of the measured stat, capped at target for display. */
  progress: number;
  /** For limited badges: true once the window has closed without the badge being earned. */
  missed?: boolean;
}

export interface BadgeFamilyProgress {
  family: string;
  familyName: string;
  category: BadgeCategory;
  tiers: number;
  earnedTiers: number;
  /** The next tier to earn, or null when the ladder is complete. */
  next: { id: string; name: string; tier: number; progress: number; target: number } | null;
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
  | 'muscle_sets'
  | 'volume_kg'
  | 'pr_count'
  | 'weight_increases'
  | 'weeks_with_3_days'
  | 'nutrition_days'
  | 'mobility_sessions'
  | 'mobility_minutes'
  | 'mobility_days'
  | 'mobility_streak_days'
  | 'protein_days'
  | 'full_body_workouts'
  | 'working_sets'
  | 'distinct_exercises';

export type ChallengeCategory = 'workouts' | 'consistency' | 'cardio' | 'strength' | 'muscle' | 'nutrition' | 'volume' | 'special' | 'mobility';
export type ChallengePeriod = 'day' | 'week' | 'month' | 'event' | 'custom';
export type ChallengeDifficulty = 'beginner' | 'intermediate' | 'advanced';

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
  /** XP granted once on completion. */
  xp: number;
  period: ChallengePeriod;
  difficulty: ChallengeDifficulty;
  /** Whole days left including today (0 once ended, null before it starts). */
  daysLeft: number | null;
  /** Free-form hints: 'comeback', 'limited', 'community'. */
  tags: string[];
  /** For community-wide challenges: the sum of every participant's verified progress. */
  communityTotal?: number;
  /** Name of the limited-edition badge awarded on completion, if any. */
  rewardBadgeName?: string;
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
/** 'xp' ranks by XP earned in the period; 'consistency' keeps the original active-day points board. */
export type LeaderboardBoard = 'xp' | 'consistency';
/** 'level' groups people with the same self-declared experience level; 'all' ranks everyone together. */
export type LeaderboardCohort = 'level' | 'all';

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
  board?: LeaderboardBoard;
  cohort?: LeaderboardCohort;
  /** Label of the group being ranked, e.g. "Intermediate". */
  cohortLabel?: string;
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

// ---------- XP, LEVELS AND CELEBRATIONS ----------
export type XpSource = 'workout' | 'cardio' | 'pr' | 'consistency' | 'challenge' | 'badge' | 'nutrition' | 'mobility' | 'duel' | 'adjustment';

export interface XpEventOut {
  id: string;
  source: XpSource;
  amount: number;
  label: string;
  /** Local date the XP was earned, YYYY-MM-DD. */
  date: string;
  at: string;
}

export interface LevelInfo {
  level: number;
  /** Total XP earned. */
  xp: number;
  /** XP at which this level started and the next one starts. */
  levelStartXp: number;
  nextLevelXp: number;
  /** XP into the current level / XP needed for it. */
  xpIntoLevel: number;
  xpForLevel: number;
  /** 0-1 */
  fraction: number;
  maxed: boolean;
  title: string;
}

export interface UpcomingReward {
  kind: 'badge' | 'challenge' | 'level';
  id: string;
  name: string;
  detail: string;
  /** 0-1 progress toward it. */
  fraction: number;
  xp?: number;
  /** The same progress as numbers ("3 of 10"). */
  progress?: number;
  target?: number;
  /** 'kg' when those numbers are a weight, so the apps can show pounds. */
  unit?: string;
}

export type CelebrationType = 'badge' | 'level' | 'challenge';
export interface Celebration {
  id: string;
  type: CelebrationType;
  title: string;
  message: string;
  xp: number;
  badgeId?: string;
  rarity?: BadgeRarity;
  /** Glyph key for badge art. */
  icon?: string;
  level?: number;
  /** What to aim for next. */
  next?: string;
  at: string;
}

export interface GamificationSummary {
  level: LevelInfo;
  weekXp: number;
  todayXp: number;
  recent: XpEventOut[];
  upcoming: UpcomingReward[];
  badgesEarned: number;
  badgesTotal: number;
  celebrations: Celebration[];
}

export interface RecommendedChallenge {
  challenge: Challenge;
  reason: string;
}

/** What a finished workout or cardio session earned, returned by the save endpoints. */
export interface RewardItem { source: XpSource; label: string; amount: number }
export interface EarnedBadge extends BadgeUnlock { description: string; icon: string; rarity: BadgeRarity; xp: number }

/** What one finished session earned. Worked out by the server from the XP ledger and stored with the workout, so every reply about it says the same. */
export interface RewardSummary {
  /** 'pending': the session is saved but its rewards could not be worked out yet. They are tried again until they are. */
  status: 'done' | 'pending';
  xpGained: number;
  items: RewardItem[];
  /** Total XP right after this session. */
  xpTotal: number;
  /** Null only while pending. */
  level: LevelInfo | null;
  levelBefore: number;
  levelAfter: number;
  badges: EarnedBadge[];
  challengesCompleted: string[];
  /** The minimums this workout did not meet, one sentence each. Any entry means it earns nothing and counts for nothing but history. */
  missed?: string[];
  /** Why the session itself earned no XP, or null. */
  note: string | null;
  /** The closest badge this kind of training leads to. */
  next: UpcomingReward | null;
  /** Ids of the queued celebrations that belong to this session. */
  celebrations: string[];
}

// ---------- Friend challenges ----------
export type DuelStatus = 'pending' | 'active' | 'completed' | 'declined' | 'cancelled' | 'expired';

export interface DuelPerson {
  displayName: string;
  handle?: string;
  avatarId?: string;
  avatarUrl?: string;
}
export interface DuelScoreOut {
  score: number;
  /** Plain-words detail, e.g. "3 of 4 planned days". */
  detail: string;
  sessions: number;
}
export interface DuelOut {
  id: string;
  format: 'workouts' | 'schedule' | 'volume' | 'prs';
  days: number;
  status: DuelStatus;
  /** Whether I sent it or received it. */
  role: 'challenger' | 'opponent';
  me: DuelPerson;
  opponent: DuelPerson;
  createdAt: string;
  expiresAt: string;
  startDate?: string;
  endDate?: string;
  daysLeft?: number;
  /** Live while active: computed from saved workouts each time. */
  live?: { me: DuelScoreOut; opponent: DuelScoreOut; leader: 'me' | 'opponent' | 'tied' };
  /** Final once completed. */
  result?: { winner: 'me' | 'opponent' | null; reason: 'win' | 'draw' | 'no-activity'; me: DuelScoreOut; opponent: DuelScoreOut; xp: number };
}
export interface DuelsResponse {
  incoming: DuelOut[];
  outgoing: DuelOut[];
  active: DuelOut[];
  history: DuelOut[];
}

import mongoose from 'mongoose';
import { idField } from './shared.ts';

const CATEGORIES = ['workout_reminder', 'scheduled_workout', 'workout_complete', 'personal_record', 'milestone', 'challenge_invite', 'challenge_update', 'challenge_complete', 'badge', 'level_up', 'challenge_new', 'leaderboard', 'winback', 'weekly_review', 'billing', 'security'];

const notificationSchema = new mongoose.Schema(
  {
    _id: idField('ntf'),
    userId: { type: String, required: true },
    category: { type: String, required: true, enum: CATEGORIES },
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, default: '', maxlength: 400 },
    link: { type: mongoose.Schema.Types.Mixed },
    /** Prevents the same event from notifying twice. Unique per user. */
    dedupeKey: { type: String, maxlength: 160 },
    readAt: { type: Date },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: () => new Date(Date.now() + 180 * 86_400_000), expires: 0 },
  },
  { versionKey: false },
);
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });
notificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });
export const NotificationModel = mongoose.model('Notification', notificationSchema);

const notificationPrefSchema = new mongoose.Schema(
  {
    _id: { type: String }, // userId
    disabled: { type: [{ type: String, enum: CATEGORIES }], default: [] },
    reminderTime: { type: String, default: '17:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    timezone: { type: String, default: 'UTC', maxlength: 64 },
    pushEnabled: { type: Boolean, default: true },
    quietEnabled: { type: Boolean, default: true },
    quietStart: { type: String, default: '22:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    quietEnd: { type: String, default: '07:00', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    /** Weekly email digest: opt-in. */
    weeklyDigest: { type: Boolean, default: false },
    /** Monday (YYYY-MM-DD, local) of the last week a digest was claimed, so a week is never sent twice. */
    lastDigestWeek: { type: String },
    /** Secret in unsubscribe links. Created on first use. */
    unsubscribeToken: { type: String },
  },
  { versionKey: false },
);
export const NotificationPrefModel = mongoose.model('NotificationPref', notificationPrefSchema);

const challengeSchema = new mongoose.Schema(
  {
    _id: idField('chal'),
    /** Official challenges use a deterministic slug per period, so they are created once. */
    slug: { type: String, maxlength: 120 },
    name: { type: String, required: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 400 },
    category: { type: String, required: true, enum: ['workouts', 'consistency', 'cardio', 'strength', 'muscle', 'nutrition', 'volume', 'special'] },
    metric: { type: String, required: true, enum: ['workouts', 'active_days', 'streak_days', 'weeks_with_4_days', 'cardio_sessions', 'cardio_distance_km', 'cardio_minutes', 'total_reps', 'muscle_sets', 'volume_kg', 'pr_count', 'weight_increases', 'weeks_with_3_days', 'nutrition_days', 'protein_days', 'full_body_workouts', 'working_sets', 'distinct_exercises'] },
    unit: { type: String, required: true, maxlength: 20 },
    target: { type: Number, required: true, min: 1, max: 100_000 },
    muscleGroup: { type: String, maxlength: 30 },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    kind: { type: String, enum: ['official', 'custom'], default: 'official' },
    visibility: { type: String, enum: ['public', 'private'], default: 'public' },
    inviteCode: { type: String, maxlength: 12 },
    createdBy: { type: String },
    /** People invited by a friend can join a private challenge without the code. */
    invitedUserIds: { type: [String], default: [] },
    points: { type: Number, default: 15 },
    /** XP paid once when a participant completes it. Custom challenges pay none. */
    xp: { type: Number, default: 0, min: 0, max: 1000 },
    period: { type: String, enum: ['day', 'week', 'month', 'event', 'custom'], default: 'custom' },
    difficulty: { type: String, enum: ['beginner', 'intermediate', 'advanced'], default: 'intermediate' },
    tags: { type: [String], default: [] },
    templateKey: { type: String, maxlength: 60 },
    rewardBadgeId: { type: String, maxlength: 60 },
    participantCount: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
challengeSchema.index({ slug: 1 }, { unique: true, partialFilterExpression: { slug: { $type: 'string' } } });
challengeSchema.index({ inviteCode: 1 }, { unique: true, partialFilterExpression: { inviteCode: { $type: 'string' } } });
challengeSchema.index({ endDate: 1, visibility: 1 });
challengeSchema.index({ createdBy: 1 });
export const ChallengeModel = mongoose.model('Challenge', challengeSchema);

const participantSchema = new mongoose.Schema(
  {
    _id: idField('cp'),
    challengeId: { type: String, required: true },
    userId: { type: String, required: true },
    joinedAt: { type: Date, default: Date.now },
    /** Local date of joining; activity before it does not count. */
    joinedDate: { type: String, required: true },
    progress: { type: Number, default: 0 },
    completedAt: { type: Date },
    halfNotified: { type: Boolean, default: false },
    oneAwayNotified: { type: Boolean, default: false },
    endingNotified: { type: Boolean, default: false },
  },
  { versionKey: false },
);
participantSchema.index({ challengeId: 1, userId: 1 }, { unique: true });
participantSchema.index({ userId: 1, joinedAt: -1 });
participantSchema.index({ challengeId: 1, progress: -1 });
export const ChallengeParticipantModel = mongoose.model('ChallengeParticipant', participantSchema);

const userBadgeSchema = new mongoose.Schema(
  { _id: idField('ub'), userId: { type: String, required: true }, badgeId: { type: String, required: true }, unlockedAt: { type: Date, default: Date.now } },
  { versionKey: false },
);
userBadgeSchema.index({ userId: 1, badgeId: 1 }, { unique: true });
export const UserBadgeModel = mongoose.model('UserBadge', userBadgeSchema);

const leaderboardProfileSchema = new mongoose.Schema(
  {
    _id: { type: String }, // userId
    optedIn: { type: Boolean, default: false },
    displayName: { type: String, default: '', maxlength: 24 },
    handle: { type: String, maxlength: 20 },
    showAvatar: { type: Boolean, default: false },
    /** Best tier notified per period key, so "top 3" is announced once. */
    notified: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { versionKey: false },
);
leaderboardProfileSchema.index({ handle: 1 }, { unique: true, partialFilterExpression: { handle: { $type: 'string' } } });
leaderboardProfileSchema.index({ optedIn: 1 });
export const LeaderboardProfileModel = mongoose.model('LeaderboardProfile', leaderboardProfileSchema);

const friendSchema = new mongoose.Schema(
  { _id: idField('fr'), userId: { type: String, required: true }, friendId: { type: String, required: true }, createdAt: { type: Date, default: Date.now } },
  { versionKey: false },
);
friendSchema.index({ userId: 1, friendId: 1 }, { unique: true });
export const FriendModel = mongoose.model('Friend', friendSchema);

/** A phone that can receive push notifications for one person. The token belongs to whoever is signed in on the device. */
const pushDeviceSchema = new mongoose.Schema(
  {
    _id: idField('dev'),
    userId: { type: String, required: true },
    token: { type: String, required: true, maxlength: 200 },
    platform: { type: String, enum: ['ios', 'android'], required: true },
    createdAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },
    /** Set when the push service says the token is no longer valid; such devices are never sent to. */
    disabledAt: { type: Date },
    disabledReason: { type: String, maxlength: 60 },
  },
  { versionKey: false },
);
pushDeviceSchema.index({ token: 1 }, { unique: true });
pushDeviceSchema.index({ userId: 1, disabledAt: 1 });
export const PushDeviceModel = mongoose.model('PushDevice', pushDeviceSchema);

/** One row per push decision: what happened to a notification on the push channel. Kept 90 days. */
const pushDeliverySchema = new mongoose.Schema(
  {
    _id: idField('pdl'),
    userId: { type: String, required: true },
    notificationId: { type: String, required: true },
    category: { type: String, required: true, enum: CATEGORIES },
    title: { type: String, default: '', maxlength: 120 },
    /** deferred: waiting for quiet hours to end. sending: claimed by a worker. */
    status: { type: String, required: true, enum: ['sent', 'deferred', 'sending', 'skipped', 'failed'] },
    reason: { type: String, maxlength: 60 },
    sendAfter: { type: Date },
    /** Push-service ticket ids, used to look up delivery receipts. */
    tickets: { type: [{ deviceId: String, ticketId: String }], default: [] },
    receiptCheckedAt: { type: Date },
    createdAt: { type: Date, default: Date.now },
    sentAt: { type: Date },
    expiresAt: { type: Date, default: () => new Date(Date.now() + 90 * 86_400_000), expires: 0 },
  },
  { versionKey: false },
);
pushDeliverySchema.index({ userId: 1, createdAt: -1 });
pushDeliverySchema.index({ userId: 1, status: 1, sentAt: -1 });
pushDeliverySchema.index({ status: 1, sendAfter: 1 });
pushDeliverySchema.index({ notificationId: 1 }, { unique: true });
export const PushDeliveryModel = mongoose.model('PushDelivery', pushDeliverySchema);

/**
 * The XP ledger: one row per award. (userId, key) is unique, so the same activity can never pay twice no matter how many
 * times it is replayed, retried or re-saved. The key names the thing that earned it (workout:2026-12-28, badge:streak-7 ...).
 */
const xpEventSchema = new mongoose.Schema(
  {
    _id: idField('xp'),
    userId: { type: String, required: true },
    key: { type: String, required: true, maxlength: 120 },
    source: { type: String, required: true, enum: ['workout', 'cardio', 'pr', 'consistency', 'challenge', 'badge', 'nutrition'] },
    amount: { type: Number, required: true, min: 1, max: 2000 },
    label: { type: String, default: '', maxlength: 120 },
    /** Local date the activity happened (used for weekly boards). */
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
xpEventSchema.index({ userId: 1, key: 1 }, { unique: true });
xpEventSchema.index({ userId: 1, at: -1 });
xpEventSchema.index({ date: 1, userId: 1 });
export const XpEventModel = mongoose.model('XpEvent', xpEventSchema);

/** Per-person gamification state that is not derivable from the ledger. */
const userProgressSchema = new mongoose.Schema(
  {
    _id: { type: String }, // userId
    /** Set once the one-time XP backfill from existing history has run. */
    backfilledAt: { type: Date },
    /** Celebrations waiting to be shown (badge, level up, challenge). Cleared when the app shows them. Capped at 20. */
    unseen: { type: [mongoose.Schema.Types.Mixed], default: [] },
    /** Highest level already announced, so a level up is celebrated once. */
    announcedLevel: { type: Number, default: 1 },
    /** Local Monday of the last week a "new challenges" note was sent. */
    lastNewChallengeWeek: { type: String },
  },
  { versionKey: false },
);
export const UserProgressModel = mongoose.model('UserProgress', userProgressSchema);

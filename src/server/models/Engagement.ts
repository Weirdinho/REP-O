import mongoose from 'mongoose';
import { expiresAtField, idField } from './shared.ts';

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
    category: { type: String, required: true, enum: ['workouts', 'consistency', 'cardio', 'strength', 'muscle', 'nutrition', 'volume', 'special', 'mobility', 'steps'] },
    metric: { type: String, required: true, enum: ['workouts', 'active_days', 'streak_days', 'weeks_with_4_days', 'cardio_sessions', 'cardio_distance_km', 'cardio_minutes', 'total_reps', 'muscle_sets', 'volume_kg', 'pr_count', 'weight_increases', 'weeks_with_3_days', 'nutrition_days', 'protein_days', 'full_body_workouts', 'working_sets', 'distinct_exercises', 'mobility_sessions', 'mobility_minutes', 'mobility_days', 'mobility_streak_days', 'steps_total', 'steps_best_day', 'steps_goal_days', 'steps_goal_streak'] },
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
    source: { type: String, required: true, enum: ['workout', 'cardio', 'pr', 'consistency', 'challenge', 'badge', 'nutrition', 'mobility', 'steps', 'duel', 'adjustment'] },
    /** Awards are positive. Only support adjustments and reversals are negative, and they are always new rows. */
    amount: { type: Number, required: true, min: -2000, max: 2000, validate: { validator: (n: number) => n !== 0, message: 'amount cannot be zero' } },
    /** 'posted' for every row. A reversed row stays posted; the reversal is its own row that points back via refId. */
    status: { type: String, enum: ['posted'], default: 'posted' },
    /** For a reversal: the id of the row it cancels. */
    refId: { type: String },
    /** For an adjustment or reversal: why, and who. Admin access is passcode based, so `operator` is the name the admin typed. */
    reason: { type: String, maxlength: 300 },
    adminRole: { type: String, enum: ['admin', 'content_manager'] },
    operator: { type: String, maxlength: 60 },
    label: { type: String, default: '', maxlength: 120 },
    /** Local date the activity happened (used for weekly boards). */
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
xpEventSchema.index({ userId: 1, key: 1 }, { unique: true });
xpEventSchema.index({ refId: 1 }, { unique: true, partialFilterExpression: { refId: { $type: 'string' } } });
xpEventSchema.index({ source: 1, at: -1 });
xpEventSchema.index({ userId: 1, at: -1 });
xpEventSchema.index({ date: 1, userId: 1 });
/**
 * Ledger rows are append-only: once written they are never edited through the application. Corrections are new rows
 * (an adjustment, or a reversal that points at the original). Deleting is only done by account deletion (deleteMany).
 */
export function makeAppendOnly(schema: mongoose.Schema, name: string): void {
  const refuse = () => { throw new Error(`${name} rows are append-only and cannot be modified.`); };
  schema.pre('save', function () { if (!this.isNew) refuse(); });
  for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'findOneAndDelete', 'deleteOne', 'findOneAndRemove'] as const) {
    schema.pre(op as any, refuse);
  }
}
makeAppendOnly(xpEventSchema, 'XP ledger');
export const XpEventModel = mongoose.model('XpEvent', xpEventSchema);

/** Everything an administrator does to XP, written once and never changed. */
const adminAuditSchema = new mongoose.Schema(
  {
    _id: idField('aud'),
    action: { type: String, required: true, enum: ['xp_adjust', 'xp_reverse'] },
    userId: { type: String, required: true },
    xpEventId: { type: String },
    amount: { type: Number, required: true },
    reason: { type: String, required: true, maxlength: 300 },
    adminRole: { type: String, required: true },
    operator: { type: String, required: true, maxlength: 60 },
    totalBefore: { type: Number, required: true },
    totalAfter: { type: Number, required: true },
    ip: { type: String, maxlength: 64 },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
adminAuditSchema.index({ userId: 1, at: -1 });
adminAuditSchema.index({ at: -1 });
makeAppendOnly(adminAuditSchema, 'Admin audit');
export const AdminAuditModel = mongoose.model('AdminAudit', adminAuditSchema);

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
    /** When the person allowed REPWISE to store step counts from their phone's health platform. Absent means no permission. */
    stepsConsentAt: { type: Date },
    /** Daily step goal the person chose. Used for the ring and the goal-streak challenge, never for XP. */
    stepGoal: { type: Number, min: 1000, max: 50000 },
  },
  { versionKey: false },
);
export const UserProgressModel = mongoose.model('UserProgress', userProgressSchema);


/**
 * A friend-versus-friend challenge. Scores are never stored while it runs: they are computed from the two people's saved
 * workouts each time anyone looks, so there is nothing to tamper with. The baselines are snapshots taken at acceptance so
 * the comparison stays fair even if someone later changes their plan.
 */
const duelSchema = new mongoose.Schema(
  {
    _id: idField('duel'),
    challengerId: { type: String, required: true },
    opponentId: { type: String, required: true },
    /** Sorted pair, used to allow only one open duel between the same two people. */
    pairKey: { type: String, required: true },
    format: { type: String, required: true, enum: ['workouts', 'schedule', 'volume', 'prs'] },
    days: { type: Number, required: true, min: 3, max: 30 },
    status: { type: String, required: true, enum: ['pending', 'active', 'completed', 'declined', 'cancelled', 'expired'], default: 'pending' },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    startedAt: { type: Date },
    /** Local dates (YYYY-MM-DD). Each person is scored on their own local calendar. */
    startDate: { type: String },
    endDate: { type: String },
    baselines: { type: mongoose.Schema.Types.Mixed },
    result: { type: mongoose.Schema.Types.Mixed },
    finalizedAt: { type: Date },
    notified: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { versionKey: false },
);
duelSchema.index({ pairKey: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['pending', 'active'] } } });
duelSchema.index({ challengerId: 1, status: 1, createdAt: -1 });
duelSchema.index({ opponentId: 1, status: 1, createdAt: -1 });
duelSchema.index({ status: 1, endDate: 1 });
export const DuelModel = mongoose.model('Duel', duelSchema);


/**
 * A mobility or stretching session. `timed` ones are run through the in-app routine and the server checks that the clock
 * really ran (verified). `manual` ones are typed in afterwards: they are kept for the person's own history but never earn
 * XP or count toward challenges, because nothing proves them.
 */
const mobilitySessionSchema = new mongoose.Schema(
  {
    _id: idField('mob'),
    userId: { type: String, required: true },
    routineId: { type: String, required: true, maxlength: 40 },
    source: { type: String, required: true, enum: ['timed', 'manual'] },
    status: { type: String, enum: ['running', 'done'], default: 'done' },
    /** Local date of the session (the person's own calendar). */
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date },
    /** Seconds the routine is meant to take, from the catalogue. */
    plannedSec: { type: Number, required: true, min: 0, max: 7200 },
    /** Seconds credited. For timed sessions this is capped by the real time the server saw pass. */
    durationSec: { type: Number, default: 0, min: 0, max: 7200 },
    movesDone: { type: Number, default: 0, min: 0, max: 40 },
    verified: { type: Boolean, default: false },
    expiresAt: expiresAtField,
  },
  { versionKey: false },
);
mobilitySessionSchema.index({ userId: 1, date: -1 });
mobilitySessionSchema.index({ userId: 1, status: 1 });
export const MobilitySessionModel = mongoose.model('MobilitySession', mobilitySessionSchema);

/** One day of steps reported by the phone's health platform, stored only after the person gave permission. */
const stepDaySchema = new mongoose.Schema(
  {
    _id: idField('step'),
    userId: { type: String, required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    steps: { type: Number, required: true, min: 0, max: 100_000 },
    source: { type: String, required: true, enum: ['healthkit', 'health_connect'] },
    /** Time zone the device used to cut this day, so a later zone change is explainable. */
    tz: { type: String, maxlength: 64 },
    syncedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);
stepDaySchema.index({ userId: 1, date: 1 }, { unique: true });
export const StepDayModel = mongoose.model('StepDay', stepDaySchema);

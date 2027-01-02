/**
 * Account data ownership: export everything a person owns, and delete it.
 *
 * Every collection that stores personal data is listed once in USER_DATA. Export and deletion both
 * iterate that list, and a test fails if a new model is added without being classified, so a future
 * feature cannot silently leave personal data behind.
 */
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { toCsv } from '../../utils/csv.ts';
import { noteTrial } from './trials.ts';
import {
  AccountDeletionModel,
  ActionTokenModel,
  AdminAccessModel,
  IdempotencyKeyModel,
  BodyMeasurementModel,
  CardioGoalModel,
  CardioSessionModel,
  ChallengeModel,
  ChallengeParticipantModel,
  ConversationModel,
  CustomFoodModel,
  FavoriteModel,
  FoodEntryModel,
  FriendModel,
  LeaderboardProfileModel,
  MealFavoriteModel,
  MealPlanModel,
  MealPreferenceModel,
  ExercisePrefsModel,
  MealShownModel,
  NotificationModel,
  NotificationPrefModel,
  NutritionGoalModel,
  PushDeliveryModel,
  PushDeviceModel,
  PaymentModel,
  StoreSubscriptionModel,
  RecoveryLogModel,
  SavedMealModel,
  ScannedProductModel,
  TrainingRecommendationModel,
  UserBadgeModel,
  UserProgressModel,
  XpEventModel,
  DuelModel,
  MobilitySessionModel,
  UserModel,
  WaterLogModel,
  ProgrammeModel,
  RecognitionUsageModel,
  ShareLinkModel,
  WorkoutFeedbackModel,
  WorkoutPlanModel,
  WorkoutSessionModel,
} from '../models/index.ts';

type AnyModel = mongoose.Model<any>;

interface OwnedCollection {
  /** Key used in the export and in the deletion report. */
  key: string;
  model: AnyModel;
  /** Field that holds the owner's user id (`_id` for one-document-per-person collections). */
  ownerField: 'userId' | '_id';
  /** Included in the JSON export. Internal bookkeeping (login codes, suggestion caches) is not. */
  exported: boolean;
}

export const USER_DATA: readonly OwnedCollection[] = [
  { key: 'workoutSessions', model: WorkoutSessionModel, ownerField: 'userId', exported: true },
  { key: 'workoutFeedback', model: WorkoutFeedbackModel, ownerField: 'userId', exported: true },
  { key: 'programmes', model: ProgrammeModel, ownerField: 'userId', exported: true },
  { key: 'recognitionUsage', model: RecognitionUsageModel, ownerField: 'userId', exported: false },
  { key: 'shareLinks', model: ShareLinkModel, ownerField: 'userId', exported: false },
  { key: 'workoutPlans', model: WorkoutPlanModel, ownerField: 'userId', exported: true },
  { key: 'bodyMeasurements', model: BodyMeasurementModel, ownerField: 'userId', exported: true },
  { key: 'foodEntries', model: FoodEntryModel, ownerField: 'userId', exported: true },
  { key: 'customFoods', model: CustomFoodModel, ownerField: 'userId', exported: true },
  { key: 'savedMeals', model: SavedMealModel, ownerField: 'userId', exported: true },
  { key: 'nutritionGoal', model: NutritionGoalModel, ownerField: '_id', exported: true },
  { key: 'waterLogs', model: WaterLogModel, ownerField: 'userId', exported: true },
  { key: 'cardioSessions', model: CardioSessionModel, ownerField: 'userId', exported: true },
  { key: 'cardioGoal', model: CardioGoalModel, ownerField: '_id', exported: true },
  { key: 'mealPreferences', model: MealPreferenceModel, ownerField: '_id', exported: true },
  { key: 'exercisePrefs', model: ExercisePrefsModel, ownerField: '_id', exported: true },
  { key: 'mealFavorites', model: MealFavoriteModel, ownerField: 'userId', exported: true },
  { key: 'mealPlan', model: MealPlanModel, ownerField: 'userId', exported: true },
  { key: 'mealsShown', model: MealShownModel, ownerField: 'userId', exported: false },
  { key: 'scannedProducts', model: ScannedProductModel, ownerField: 'userId', exported: true },
  { key: 'trainingRecommendations', model: TrainingRecommendationModel, ownerField: 'userId', exported: true },
  { key: 'recoveryCheckIns', model: RecoveryLogModel, ownerField: 'userId', exported: true },
  { key: 'aiConversations', model: ConversationModel, ownerField: 'userId', exported: true },
  { key: 'favoriteVideos', model: FavoriteModel, ownerField: 'userId', exported: true },
  { key: 'notifications', model: NotificationModel, ownerField: 'userId', exported: true },
  { key: 'notificationPreferences', model: NotificationPrefModel, ownerField: '_id', exported: true },
  { key: 'pushDevices', model: PushDeviceModel, ownerField: 'userId', exported: false }, // tokens are credentials for sending to a phone
  { key: 'pushDeliveries', model: PushDeliveryModel, ownerField: 'userId', exported: true },
  { key: 'badges', model: UserBadgeModel, ownerField: 'userId', exported: true },
  { key: 'xpLedger', model: XpEventModel, ownerField: 'userId', exported: true },
  { key: 'gamificationProgress', model: UserProgressModel, ownerField: '_id', exported: false }, // pending celebrations only
  { key: 'leaderboardProfile', model: LeaderboardProfileModel, ownerField: '_id', exported: true },
  { key: 'challengeParticipation', model: ChallengeParticipantModel, ownerField: 'userId', exported: true },
  { key: 'friends', model: FriendModel, ownerField: 'userId', exported: false },
  { key: 'mobilitySessions', model: MobilitySessionModel, ownerField: 'userId', exported: true },
  { key: 'storeSubscriptions', model: StoreSubscriptionModel, ownerField: 'userId', exported: true },
  { key: 'requestKeys', model: IdempotencyKeyModel, ownerField: 'userId', exported: false }, // answers kept for a day so a repeated request is not done twice
  { key: 'administratorAccess', model: AdminAccessModel, ownerField: '_id', exported: false }, // the sealed secret of an authenticator app
  { key: 'actionTokens', model: ActionTokenModel, ownerField: 'userId', exported: false },
];

/** Models that hold no personal data, or are handled by dedicated code below. Used by the drift test. */
export const NOT_PLAIN_USER_DATA = [
  'User', // the account itself
  'BillingEvent', // processed webhook event ids only, no user reference, expires after 60 days
  'Payment', // anonymised and retained, see anonymisePayments
  'Challenge', // shared records, see detachFromChallenges
  'AccountDeletion', // this feature's own bookkeeping
  'Duel', // two-person records, removed for both when either account is deleted, see detachFromChallenges
  'AdminAudit', // immutable record of what administrators did: keeps a user id, what changed and who did it, and is deliberately retained
  'RevokedSession', // hashes of sessions that were signed out, removed when those would have ended anyway
  'TrialClaim', // a keyed hash of each mailbox that had the free trial, kept after deletion on purpose, see services/trials.ts
  'Exercise', // shared library
  'ContentVideo', // admin content
  'ContentProject', // admin content
  'Setting', // site settings
  'RecognitionCache', // extracted text of a photo keyed by an image hash: no image, no user reference, expires in a day
] as const;

const NEVER_EXPORT_FIELDS = new Set(['__v', 'expiresAt', 'passwordHash', 'tokenVersion', 'codeHash', 'knownNetworks']);

function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (NEVER_EXPORT_FIELDS.has(k)) continue;
      out[k === '_id' ? 'id' : k] = clean(v);
    }
    return out;
  }
  return value;
}

export const retentionYears = () => {
  const n = Number(process.env.PAYMENT_RETENTION_YEARS);
  return Number.isFinite(n) && n >= 1 && n <= 20 ? Math.floor(n) : 7;
};

export interface UserExport {
  exportVersion: 1;
  generatedAt: string;
  account: Record<string, unknown>;
  [section: string]: unknown;
}

/** Everything the person owns. Queries are scoped by user id only; nothing here reads another person's records. */
export async function buildUserExport(userId: string): Promise<UserExport> {
  const user = await UserModel.findById(userId).lean();
  if (!user) throw new Error('User not found');
  const { passwordHash: _p, tokenVersion: _t, appliedPaymentIds: _a, googleId, isSample: _s, expiresAt: _e, ...account } = user as Record<string, any>;

  const out: UserExport = {
    exportVersion: 1,
    generatedAt: new Date().toISOString(),
    account: { ...(clean(account) as Record<string, unknown>), signInMethods: [(user as any).passwordHash ? 'password' : null, googleId ? 'google' : null].filter(Boolean) },
  };

  for (const c of USER_DATA) {
    if (!c.exported) continue;
    const rows = await c.model.find({ [c.ownerField]: userId }).lean();
    out[c.key] = c.ownerField === '_id' ? (rows[0] ? clean(rows[0]) : null) : rows.map(clean);
  }
  out.friendsCount = await FriendModel.countDocuments({ userId });
  const payments = await PaymentModel.find({ userId }).sort({ createdAt: 1 }).lean();
  out.payments = payments.map((p: any) => clean({ id: p._id, provider: p.provider, reference: p.reference, amount: p.amount, currency: p.currency, interval: p.interval, status: p.status, planLabel: p.planLabel, createdAt: p.createdAt }));
  return out;
}

export const CSV_DATASETS = ['workouts', 'nutrition', 'measurements', 'cardio'] as const;
export type CsvDataset = (typeof CSV_DATASETS)[number];

export async function buildCsv(userId: string, dataset: CsvDataset): Promise<string> {
  if (dataset === 'workouts') {
    const cols = ['date', 'workout', 'exercise', 'muscle_group', 'set', 'type', 'reps', 'weight_kg', 'rpe', 'rir', 'completed', 'duration_sec', 'notes'] as const;
    const sessions = await WorkoutSessionModel.find({ userId }).sort({ completedAt: 1 }).lean();
    const rows: Record<string, any>[] = [];
    for (const s of sessions as any[]) {
      for (const ex of s.exercises ?? []) {
        for (const set of ex.sets ?? []) {
          rows.push({ date: s.completedAt, workout: s.title, exercise: ex.exerciseName, muscle_group: ex.muscleGroup, set: set.setNumber, type: set.type, reps: set.reps, weight_kg: set.weightKg, rpe: set.rpe, rir: set.rir, completed: set.completed, duration_sec: s.durationSec, notes: s.notes });
        }
      }
    }
    return toCsv(cols, rows);
  }
  if (dataset === 'nutrition') {
    const cols = ['date', 'meal', 'food', 'serving', 'quantity', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g'] as const;
    const entries = await FoodEntryModel.find({ userId }).sort({ date: 1, createdAt: 1 }).lean();
    return toCsv(cols, (entries as any[]).map((e) => ({ date: e.date, meal: e.meal, food: e.name, serving: e.servingLabel, quantity: e.quantity, grams: e.grams, kcal: e.kcal, protein_g: e.proteinG, carbs_g: e.carbsG, fat_g: e.fatG })));
  }
  if (dataset === 'measurements') {
    const cols = ['date', 'weight_kg', 'chest_cm', 'waist_cm', 'arm_cm', 'thigh_cm', 'body_fat_pct'] as const;
    const rows = await BodyMeasurementModel.find({ userId }).sort({ date: 1 }).lean();
    return toCsv(cols, (rows as any[]).map((m) => ({ date: m.date, weight_kg: m.weightKg, chest_cm: m.chestCm, waist_cm: m.waistCm, arm_cm: m.armCm, thigh_cm: m.thighCm, body_fat_pct: m.bodyFatPct })));
  }
  const cols = ['date', 'started_at', 'activity', 'duration_sec', 'distance_km', 'calories', 'method', 'notes'] as const;
  const rows = await CardioSessionModel.find({ userId }).sort({ startedAt: 1 }).lean();
  return toCsv(cols, (rows as any[]).map((c) => ({ date: c.date, started_at: c.startedAt, activity: c.activity, duration_sec: c.durationSec, distance_km: c.distanceKm, calories: c.calories, method: c.method, notes: c.notes })));
}

export interface DeletionReport {
  status: 'completed';
  deleted: Record<string, number>;
  retained: { payments: number; reason: string; retainUntil: string | null };
}

const subjectHash = (userId: string) => crypto.createHash('sha256').update(`repwise-deletion:${userId}`).digest('hex');

/** Removes the person from shared records (challenges, other people's friend lists) without touching anyone else's data. */
async function detachFromChallenges(userId: string, counts: Record<string, number>) {
  // Delete each participation first and only then lower the count, so a repeated run never counts twice.
  const joined = await ChallengeParticipantModel.find({ userId }).select('challengeId').lean();
  for (const j of joined as any[]) {
    const removed = await ChallengeParticipantModel.deleteOne({ _id: j._id });
    if (removed.deletedCount) await ChallengeModel.updateOne({ _id: j.challengeId, participantCount: { $gt: 0 } }, { $inc: { participantCount: -1 } });
  }
  await ChallengeModel.updateMany({ invitedUserIds: userId }, { $pull: { invitedUserIds: userId } });
  // A custom challenge nobody else joined has no reason to exist; others keep running without an owner.
  const emptied = await ChallengeModel.deleteMany({ createdBy: userId, kind: 'custom', participantCount: { $lte: 0 } });
  counts.customChallenges = (counts.customChallenges ?? 0) + emptied.deletedCount;
  await ChallengeModel.updateMany({ createdBy: userId }, { $unset: { createdBy: '' } });
  const duels = await DuelModel.deleteMany({ $or: [{ challengerId: userId }, { opponentId: userId }] });
  counts.friendChallenges = (counts.friendChallenges ?? 0) + duels.deletedCount;
  const inbound = await FriendModel.deleteMany({ friendId: userId });
  counts.friendsOfOthers = (counts.friendsOfOthers ?? 0) + inbound.deletedCount;
}

/** Financial records are kept for accounting and disputes, but stop identifying the person. */
async function anonymisePayments(userId: string, name: string) {
  const retainUntil = new Date();
  retainUntil.setUTCFullYear(retainUntil.getUTCFullYear() + retentionYears());
  const res = await PaymentModel.updateMany(
    { userId },
    { $set: { userId: `deleted-${subjectHash(userId).slice(0, 16)}`, userName: 'Deleted account', anonymisedAt: new Date(), retainUntil } },
  );
  void name;
  return { count: res.matchedCount, retainUntil };
}

async function sweep(userId: string, counts: Record<string, number>) {
  await detachFromChallenges(userId, counts); // before the generic sweep, which would remove the participation rows
  for (const c of USER_DATA) {
    const res = await c.model.deleteMany({ [c.ownerField]: userId });
    counts[c.key] = (counts[c.key] ?? 0) + res.deletedCount;
  }
}

/**
 * Deletes the account and everything it owns.
 * Order matters: the user record goes first, so every session token (which is checked against the
 * database on each request) stops working on every client immediately. Personal data follows, and a
 * second pass catches anything written by a request that was already in flight.
 */
export async function deleteAccount(userId: string): Promise<DeletionReport> {
  const user = await UserModel.findById(userId).select('name email trialUsedAt').lean();
  const name = (user as any)?.name ?? '';
  if (user?.trialUsedAt) await noteTrial(user.email); // one free trial per mailbox, also for the next account
  await AccountDeletionModel.updateOne(
    { userId },
    { $setOnInsert: { userId, status: 'processing', startedAt: new Date(), counts: {} } },
    { upsert: true },
  );
  await UserModel.deleteOne({ _id: userId });
  return finishDeletion(userId, name);
}

async function finishDeletion(userId: string, name: string): Promise<DeletionReport> {
  const counts: Record<string, number> = {};
  await sweep(userId, counts);
  const payments = await anonymisePayments(userId, name);
  await new Promise((r) => setTimeout(r, 50));
  await sweep(userId, counts);
  const completedAt = new Date();
  await AccountDeletionModel.updateOne(
    { userId },
    {
      $set: { status: 'completed', completedAt, counts, subjectHash: subjectHash(userId), expiresAt: new Date(completedAt.getTime() + 180 * 86_400_000) },
      $unset: { userId: '' },
    },
  );
  return {
    status: 'completed',
    deleted: counts,
    retained: {
      payments: payments.count,
      reason: 'Payment records are kept without your name or email for accounting and dispute purposes.',
      retainUntil: payments.count ? payments.retainUntil.toISOString().slice(0, 10) : null,
    },
  };
}

/** Called on server start: finishes any deletion that was interrupted. Safe to run repeatedly. */
export async function resumePendingDeletions(): Promise<number> {
  const pending = await AccountDeletionModel.find({ status: 'processing', userId: { $type: 'string' } }).lean();
  for (const p of pending as any[]) {
    await UserModel.deleteOne({ _id: p.userId });
    await finishDeletion(p.userId, '');
  }
  return pending.length;
}

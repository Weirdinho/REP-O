/**
 * Read helpers and serializers shared by the API routes.
 */
import {
  BodyMeasurementModel,
  ContentProjectModel,
  ContentVideoModel,
  ConversationModel,
  ExerciseModel,
  PaymentModel,
  SettingModel,
  WorkoutPlanModel,
  WorkoutSessionModel,
  toPlain,
} from './models/index.ts';
import { DEFAULT_PRICING } from '../data/pricing.ts';
import { config } from './config.ts';
import type {
  AIConversation,
  BodyMeasurement,
  ContentProject,
  ContentVideo,
  Exercise,
  PaymentRecord,
  PersonalRecord,
  PricingConfig,
  User,
  WorkoutPlan,
  WorkoutSession,
} from '../types/repwise.ts';

export const DEFAULT_TAGLINE = 'Your intelligent, visual and personal fitness companion.';

export async function getSetting<T>(key: string): Promise<T | null> {
  const doc = await SettingModel.findById(key).lean();
  return (doc?.value as T) ?? null;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await SettingModel.updateOne({ _id: key }, { $set: { value } }, { upsert: true });
}

export async function getPricingConfig(): Promise<PricingConfig> {
  return { ...DEFAULT_PRICING, ...((await getSetting<Partial<PricingConfig>>('pricing_config')) ?? {}) };
}

export function serializeUser(doc: unknown): User {
  const u = toPlain<Record<string, any>>(doc);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    emailVerified: u.emailVerified,
    planTier: u.planTier,
    subscriptionStatus: u.subscriptionStatus,
    billingInterval: u.billingInterval ?? undefined,
    proUntil: u.proUntil ? new Date(u.proUntil).toISOString() : undefined,
    isSample: u.isSample || undefined,
    // Only shows the Admin Studio entry point. Opening it is decided in services/adminAccess.ts.
    canAccessAdmin:
      u.role === 'admin' || u.role === 'content_manager' || config.adminEmails.includes(String(u.email).toLowerCase())
        ? true
        : undefined,
    profile: u.profile,
    createdAt: new Date(u.createdAt).toISOString(),
  };
}

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Number(((part / whole) * 100).toFixed(1))) : 0;

export function serializeVideo(doc: unknown): ContentVideo {
  const v = toPlain<Record<string, any>>(doc);
  const { completions = 0, conversions = 0, clicks, projectId, ...rest } = v;
  return {
    ...rest,
    completionRate: Math.round(percent(completions, v.views)),
    appConversions: conversions,
  } as unknown as ContentVideo;
}

/** Project analytics are derived from the published video's real counters. */
export function serializeProject(doc: unknown, video?: Record<string, any> | null): ContentProject {
  const p = toPlain<Record<string, any>>(doc);
  const views = video?.views ?? 0;
  return {
    ...p,
    analytics: {
      views,
      engagementRate: percent(video?.likes ?? 0, views),
      completionRate: percent(video?.completions ?? 0, views),
      clicks: video?.clicks ?? 0,
      conversions: video?.conversions ?? 0,
    },
  } as unknown as ContentProject;
}

/**
 * The library is the same for everyone and changes only when an administrator edits it, but nearly every calculation needs it (over 1 MB with
 * the animations). It is kept in memory for a minute; other instances see an edit after at most that long. Entries are frozen because they are shared.
 */
const EXERCISE_TTL_MS = 60_000;
let exerciseCache: { at: number; list: Promise<Exercise[]> } | null = null;
let exerciseRevision = 0;
export const exercisesChanged = (): void => { exerciseCache = null; exerciseRevision += 1; };
export function listExercises(): Promise<Exercise[]> {
  if (!exerciseCache || Date.now() - exerciseCache.at > EXERCISE_TTL_MS) {
    const revision = exerciseRevision;
    const list = readExercises().then((xs) => xs.map((x) => Object.freeze(x)));
    const entry = { at: Date.now(), list };
    exerciseCache = entry;
    list.then(() => { if (revision !== exerciseRevision && exerciseCache === entry) exerciseCache = null; }, () => { if (exerciseCache === entry) exerciseCache = null; });
  }
  return exerciseCache.list.then((xs) => [...xs]);
}
async function readExercises(): Promise<Exercise[]> {
  const docs = await ExerciseModel.find().sort({ sortOrder: 1, name: 1 }).lean();
  return docs.map((d) => {
    const { sortOrder, ...rest } = toPlain<Record<string, any>>(d);
    return rest as unknown as Exercise;
  });
}

export async function listUserPlans(userId: string): Promise<WorkoutPlan[]> {
  const docs = await WorkoutPlanModel.find({ userId }).sort({ createdAt: -1 }).lean();
  return docs.map((d) => toPlain<WorkoutPlan>(d));
}

export async function listTemplatePlans(): Promise<WorkoutPlan[]> {
  const docs = await WorkoutPlanModel.find({ isTemplate: true }).sort({ createdAt: 1 }).lean();
  return docs.map((d) => toPlain<WorkoutPlan>(d));
}

/** Hard ceiling for any session list. No code path loads a person's whole history in one query. */
export const MAX_SESSIONS = 1000;
/** Default page size for the workout history endpoint. */
export const DEFAULT_SESSION_PAGE = 500;

export interface SessionQuery {
  /** Only sessions completed at or after this time. */
  since?: Date;
  /** Only sessions completed before this time (cursor for older pages). */
  before?: Date;
  /** Newest-first page size, clamped to MAX_SESSIONS. */
  limit?: number;
}

/**
 * Newest-first sessions. Always bounded: by `since`/`before` when given and by `limit`
 * (default DEFAULT_SESSION_PAGE, never more than MAX_SESSIONS). Served by the
 * { userId, completedAt } index.
 */
export async function listUserSessions(userId: string, q: SessionQuery = {}): Promise<WorkoutSession[]> {
  const limit = Math.min(MAX_SESSIONS, Math.max(1, Math.floor(q.limit ?? DEFAULT_SESSION_PAGE)));
  const range: Record<string, Date> = {};
  if (q.since) range.$gte = q.since;
  if (q.before) range.$lt = q.before;
  const docs = await WorkoutSessionModel.find({ userId, ...(Object.keys(range).length ? { completedAt: range } : {}) })
    .sort({ completedAt: -1 })
    .limit(limit)
    .select('-rewards -rewardsPending') // asked for per workout, not carried around with every list
    .lean();
  // Round-trip through JSON so dates are ISO strings, matching the frontend types.
  return docs.map((d) => JSON.parse(JSON.stringify(toPlain<WorkoutSession>(d))));
}

/** Sessions from the last `days` days. */
export const listRecentSessions = (userId: string, days: number, limit = MAX_SESSIONS, now = new Date()) =>
  listUserSessions(userId, { since: new Date(now.getTime() - days * 86_400_000), limit });

/**
 * All-time personal records. Reads only the sessions that set a PR, and only the PR fields,
 * so it stays cheap however long the history is.
 */
export async function listUserPersonalRecords(userId: string): Promise<PersonalRecord[]> {
  const docs = await WorkoutSessionModel.find({ userId, 'newPRs.0': { $exists: true } })
    .sort({ completedAt: -1 })
    .select('newPRs completedAt')
    .lean();
  return personalRecordsFrom(docs.map((d: any) => ({ newPRs: JSON.parse(JSON.stringify(d.newPRs ?? [])) }) as unknown as WorkoutSession));
}

/** Completion time of the newest session, if any (used for "days since last workout"). */
export async function lastSessionAt(userId: string): Promise<string | null> {
  const doc = await WorkoutSessionModel.findOne({ userId }).sort({ completedAt: -1 }).select('completedAt').lean();
  return doc ? new Date((doc as any).completedAt).toISOString() : null;
}

/** Sessions that contain one exercise, newest first. Uses the { userId, exercises.exerciseId, completedAt } index. */
export async function listSessionsForExercise(userId: string, exerciseId: string, limit = 400): Promise<WorkoutSession[]> {
  const docs = await WorkoutSessionModel.find({ userId, 'exercises.exerciseId': exerciseId })
    .sort({ completedAt: -1 })
    .limit(Math.min(MAX_SESSIONS, limit))
    .lean();
  return docs.map((d) => JSON.parse(JSON.stringify(toPlain<WorkoutSession>(d))));
}

export function personalRecordsFrom(sessions: WorkoutSession[]): PersonalRecord[] {
  const byExercise = new Map<string, PersonalRecord>();
  for (const s of [...sessions].reverse()) {
    for (const pr of s.newPRs ?? []) {
      const prev = byExercise.get(pr.exerciseId);
      if (!prev || pr.estimated1RM > prev.estimated1RM) byExercise.set(pr.exerciseId, pr);
    }
  }
  return Array.from(byExercise.values()).sort((a, b) => (a.achievedAt > b.achievedAt ? -1 : 1));
}

export async function listUserMeasurements(userId: string): Promise<BodyMeasurement[]> {
  const docs = await BodyMeasurementModel.find({ userId }).sort({ date: 1 }).lean();
  return docs.map((d) => toPlain<BodyMeasurement>(d));
}

export async function listUserConversations(userId: string): Promise<AIConversation[]> {
  const docs = await ConversationModel.find({ userId }).sort({ updatedAt: -1 }).limit(50).lean();
  return docs.map((d) => toPlain<AIConversation>(d));
}

export async function listContentVideos(): Promise<ContentVideo[]> {
  const docs = await ContentVideoModel.find().sort({ publishedAt: -1 }).lean();
  return docs.map(serializeVideo);
}

export async function listContentProjects(): Promise<ContentProject[]> {
  const [projects, videos] = await Promise.all([
    ContentProjectModel.find().sort({ updatedAt: -1 }).lean(),
    ContentVideoModel.find({ projectId: { $exists: true } }).lean(),
  ]);
  const byProject = new Map(videos.map((v) => [v.projectId, v]));
  return projects.map((p) => serializeProject(p, byProject.get(String(p._id))));
}

/** Completed payments only; abandoned checkouts are not part of anyone's history. */
export async function listPayments(userId?: string): Promise<PaymentRecord[]> {
  const docs = await PaymentModel.find({ status: { $ne: 'pending' }, ...(userId ? { userId } : {}) })
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();
  return docs.map((d) => {
    const { reference, interval, updatedAt, ...rest } = toPlain<Record<string, any>>(d);
    return { ...rest, createdAt: new Date(rest.createdAt as string).toISOString() } as unknown as PaymentRecord;
  });
}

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
import { DEFAULT_PRICING } from '../data/seedData.ts';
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
    // Only shows the Admin Studio entry point; the admin passcode is still required to open it.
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

export async function listExercises(): Promise<Exercise[]> {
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

export async function listUserSessions(userId: string): Promise<WorkoutSession[]> {
  const docs = await WorkoutSessionModel.find({ userId }).sort({ completedAt: -1 }).lean();
  // Round-trip through JSON so dates are ISO strings, matching the frontend types.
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

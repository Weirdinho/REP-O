/** Loads the data the progression and recovery engines need and applies plan-tier rules to their output. */
import crypto from 'node:crypto';
import type { Exercise, User, WorkoutPlan, WorkoutSession } from '../../types/repwise.ts';
import { findAlternatives } from '../../utils/alternatives.ts';
import { canDoAtHome } from '../../utils/workoutGen/metadata.ts';
import { userEquipmentTags } from '../../utils/exerciseFilters.ts';
import {
  buildProgressionPlan,
  type ProgressionPlan,
  type ProgressionRecommendation,
  type WeeklyHardSets,
} from '../../utils/progressionEngine.ts';
import { RECOVERY_MUSCLES, readinessFromSessions, type CheckIn, type ReadinessResult } from '../../utils/recoveryEngine.ts';
import { numbersComeFrom } from '../../utils/explanationGuard.ts';
import { localParts } from '../../utils/tz.ts';
import { generateTrainingExplanation, isGeminiConfigured } from '../gemini.ts';
import { RecoveryLogModel, TrainingRecommendationModel, newId } from '../models/index.ts';
import { listExercises, listRecentSessions, listUserPlans } from '../repository.ts';
import { sampleExpiry } from '../controllers/helpers.ts';
import { userTimezone } from './notifications.ts';

export const PRO_LOCKED_RECOMMENDATIONS = ['stalled_lifts', 'deload_advice', 'substitutions', 'weekly_hard_sets', 'ai_explanation'] as const;
export const PRO_LOCKED_READINESS = ['per_muscle_breakdown', 'suggested_muscles', 'history'] as const;

export const localToday = async (userId: string): Promise<string> => localParts(new Date(), await userTimezone(userId)).date;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const weekdayOf = (date: string): string => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** The plan the person is using now: the one their latest strength workout came from, otherwise their newest plan. */
export function pickActivePlan(plans: WorkoutPlan[], sessions: WorkoutSession[]): WorkoutPlan | null {
  const strength = plans.filter((p) => p.kind !== 'circuit');
  const latest = [...sessions].filter((s) => s.kind !== 'circuit' && s.planId).sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
  return strength.find((p) => p.id === latest?.planId) ?? strength[0] ?? null;
}

export interface TrainingContext {
  sessions: WorkoutSession[];
  exercises: Exercise[];
  plans: WorkoutPlan[];
  activePlan: WorkoutPlan | null;
}

/** Progression decisions look at the last year of training; older sessions no longer describe current ability. */
export const TRAINING_HISTORY_DAYS = 365;

export async function loadTrainingContext(userId: string): Promise<TrainingContext> {
  const [sessions, exercises, plans] = await Promise.all([listRecentSessions(userId, TRAINING_HISTORY_DAYS, 600), listExercises(), listUserPlans(userId)]);
  return { sessions, exercises, plans, activePlan: pickActivePlan(plans, sessions) };
}

export function computeProgression(user: User, ctx: TrainingContext, today: string): ProgressionPlan {
  return buildProgressionPlan(ctx.sessions, ctx.exercises, user.profile, { today, plan: ctx.activePlan });
}

// ---------- persistence ----------
export interface RecommendationRow {
  id: string;
  exerciseId: string;
  basisSessionId: string;
  status: string;
  userNextWeightKg?: number;
  feedback?: { rating?: string; note?: string };
  createdAt: string;
  respondedAt?: string;
  snapshot: ProgressionRecommendation;
}

export const toRow = (d: any): RecommendationRow => ({
  id: String(d._id),
  exerciseId: d.exerciseId,
  basisSessionId: d.basisSessionId,
  status: d.status,
  ...(d.userNextWeightKg !== undefined && d.userNextWeightKg !== null ? { userNextWeightKg: d.userNextWeightKg } : {}),
  ...(d.feedback && (d.feedback.rating || d.feedback.note) ? { feedback: { ...(d.feedback.rating ? { rating: d.feedback.rating } : {}), ...(d.feedback.note ? { note: d.feedback.note } : {}) } } : {}),
  createdAt: new Date(d.createdAt).toISOString(),
  ...(d.respondedAt ? { respondedAt: new Date(d.respondedAt).toISOString() } : {}),
  snapshot: d.snapshot,
});

/** Creates (or refreshes while still pending) one row per exercise that has a basis workout; returns the rows by exercise. */
export async function persistRecommendations(user: User, recs: ProgressionRecommendation[]): Promise<Map<string, RecommendationRow>> {
  const withBasis = recs.filter((r) => r.basisSessionId && r.action !== 'insufficient_data');
  if (!withBasis.length) return new Map();
  const expiresAt = await sampleExpiry(user);
  const ops: any[] = [];
  for (const r of withBasis) {
    const key = { userId: user.id, exerciseId: r.exerciseId, basisSessionId: r.basisSessionId };
    ops.push({ updateOne: { filter: { ...key, status: 'pending' }, update: { $set: { snapshot: r, exerciseName: r.exerciseName ?? '' } } } });
    ops.push({
      updateOne: {
        filter: key,
        update: { $setOnInsert: { _id: newId('rec'), ...key, exerciseName: r.exerciseName ?? '', snapshot: r, status: 'pending', createdAt: new Date(), ...(expiresAt ? { expiresAt } : {}) } },
        upsert: true,
      },
    });
  }
  try {
    await TrainingRecommendationModel.bulkWrite(ops, { ordered: true });
  } catch (err: any) {
    if (err?.code !== 11000 && !String(err?.message).includes('E11000')) throw err; // concurrent request created the same row
  }
  // A newer workout makes older pending recommendations for the same exercise stale.
  await TrainingRecommendationModel.updateMany(
    { userId: user.id, status: 'pending', $or: withBasis.map((r) => ({ exerciseId: r.exerciseId, basisSessionId: { $ne: r.basisSessionId } })) } as any,
    { $set: { status: 'superseded' } },
  );
  const docs = await TrainingRecommendationModel.find({
    userId: user.id,
    $or: withBasis.map((r) => ({ exerciseId: r.exerciseId, basisSessionId: r.basisSessionId })),
  } as any).lean();
  return new Map(docs.map((d: any) => [d.exerciseId, toRow(d)]));
}

/** After a workout is saved: pending recommendations for exercises in it are completed (no notifications are created). */
export async function supersedePending(userId: string, exerciseIds: string[], sessionId: string): Promise<void> {
  if (!exerciseIds.length) return;
  try {
    await TrainingRecommendationModel.updateMany(
      { userId, exerciseId: { $in: exerciseIds }, status: 'pending', basisSessionId: { $ne: sessionId } },
      { $set: { status: 'superseded', supersededBySessionId: sessionId, respondedAt: new Date() } },
    );
  } catch (err) {
    console.error('supersedePending failed:', String((err as Error)?.message ?? err));
  }
}

// ---------- tier shaping ----------
export interface RecommendationItem {
  recommendationId: string | null;
  status: string;
  userNextWeightKg?: number;
  feedback?: { rating?: string; note?: string };
  createdAt?: string;
  respondedAt?: string;
  exerciseId: string;
  exerciseName?: string;
  muscleGroup?: string;
  action: string;
  nextWeightKg: number | null;
  targetReps: number | null;
  targetRepRange: { min: number; max: number } | null;
  targetSets: number | null;
  confidence: string;
  reasons: string[];
  evidence: ProgressionRecommendation['evidence'];
  sessionsAnalysed: number;
  progressionDetected: boolean;
  equipmentKind: string;
  incrementKg: number | null;
  basisDate?: string;
  basisSessionId?: string;
  /** Pro only. */
  stalled?: boolean;
  substitutions?: Array<{ exerciseId: string; name: string; equipment: string; reason: string }>;
}

const FREE_DELOAD_NOTE = 'Recent sessions suggest backing off. Step back to the lighter weight shown, then build up again.';

/** Free members get the basic next target only: no stalled flag, and a deload is shown as a plain reduction. */
export function shapeRecommendation(snap: ProgressionRecommendation, row: RecommendationRow | undefined, isPro: boolean, ex?: Exercise): RecommendationItem {
  const { goal: _goal, ...rest } = snap;
  const base: RecommendationItem = {
    recommendationId: row?.id ?? null,
    status: row?.status ?? (snap.action === 'insufficient_data' ? 'none' : 'pending'),
    ...(row?.userNextWeightKg !== undefined ? { userNextWeightKg: row.userNextWeightKg } : {}),
    ...(row?.feedback ? { feedback: row.feedback } : {}),
    ...(row ? { createdAt: row.createdAt } : {}),
    ...(row?.respondedAt ? { respondedAt: row.respondedAt } : {}),
    exerciseId: rest.exerciseId,
    exerciseName: rest.exerciseName,
    ...(ex ? { muscleGroup: ex.muscleGroup } : {}),
    action: rest.action,
    nextWeightKg: rest.nextWeightKg,
    targetReps: rest.targetReps,
    targetRepRange: rest.targetRepRange,
    targetSets: rest.targetSets,
    confidence: rest.confidence,
    reasons: rest.reasons,
    evidence: rest.evidence,
    sessionsAnalysed: rest.sessionsAnalysed,
    progressionDetected: rest.progressionDetected,
    equipmentKind: rest.equipmentKind,
    incrementKg: rest.incrementKg,
    basisDate: rest.basisDate,
    basisSessionId: rest.basisSessionId,
  };
  if (isPro) return { ...base, stalled: rest.stalled };
  if (rest.action === 'deload') {
    return { ...base, action: 'reduce', targetSets: rest.targetSets, reasons: [FREE_DELOAD_NOTE] };
  }
  return base;
}

export function substitutionsFor(ex: Exercise | undefined, exercises: Exercise[], user: User) {
  if (!ex) return [];
  return findAlternatives(ex, exercises, { owned: userEquipmentTags(user.profile.availableEquipment ?? []), canDo: user.profile.location === 'Home' ? canDoAtHome(user.profile.availableEquipment) : undefined, limit: 3 }).map((a) => ({
    exerciseId: a.exercise.id,
    name: a.exercise.name,
    equipment: a.exercise.equipment,
    reason: a.reason,
  }));
}

export interface ProRecommendationExtras {
  stalledLifts: Array<{ exerciseId: string; exerciseName?: string; sessionsAnalysed: number; reasons: string[]; substitutions: RecommendationItem['substitutions'] }>;
  deloadAdvice: Array<{ exerciseId: string; exerciseName?: string; nextWeightKg: number | null; targetSets: number | null; reasons: string[] }>;
  weeklyHardSets: WeeklyHardSets;
}

export function proExtras(plan: ProgressionPlan, ctx: TrainingContext, user: User): ProRecommendationExtras {
  const byId = new Map(ctx.exercises.map((e) => [e.id, e]));
  return {
    stalledLifts: plan.stalledLifts.map((r) => ({
      exerciseId: r.exerciseId,
      exerciseName: r.exerciseName,
      sessionsAnalysed: r.sessionsAnalysed,
      reasons: r.reasons,
      substitutions: substitutionsFor(byId.get(r.exerciseId), ctx.exercises, user),
    })),
    deloadAdvice: plan.recommendations
      .filter((r) => r.action === 'deload')
      .map((r) => ({ exerciseId: r.exerciseId, exerciseName: r.exerciseName, nextWeightKg: r.nextWeightKg, targetSets: r.targetSets, reasons: r.reasons })),
    weeklyHardSets: plan.weeklyHardSets,
  };
}

// ---------- AI explanation (Pro) ----------
const explanationCache = new Map<string, { explanation: string; at: number }>();
const clean = (s: unknown) => String(s ?? '').replace(/[\r\n]+/g, ' ').slice(0, 80);

export function explanationContext(items: RecommendationItem[], weekly?: WeeklyHardSets): string {
  const lines = items
    .filter((i) => i.action !== 'insufficient_data')
    .slice(0, 12)
    .map(
      (i) =>
        `- ${clean(i.exerciseName)}: ${i.action}; next weight ${i.nextWeightKg ?? 'none (bodyweight)'}${i.nextWeightKg !== null ? ' kg' : ''}; target reps ${i.targetReps ?? 'n/a'}; sets ${i.targetSets ?? 'n/a'}; why: ${i.reasons.join(' ')}`,
    );
  if (weekly?.byMuscle.length) lines.push(`Hard sets in the last ${weekly.windowDays} days: ${weekly.byMuscle.slice(0, 8).map((m) => `${m.muscle} ${m.hardSets}`).join(', ')}.`);
  return lines.join('\n');
}

export async function explainRecommendations(userId: string, today: string, context: string, kind: 'recommendations' | 'weekly_review' = 'recommendations'): Promise<{ explanation: string | null; explanationSource: 'ai' | 'deterministic' }> {
  const none = { explanation: null, explanationSource: 'deterministic' as const };
  if (!context || !isGeminiConfigured()) return none;
  const key = `${userId}|${today}|${kind}|${crypto.createHash('sha1').update(context).digest('hex')}`;
  const hit = explanationCache.get(key);
  if (hit) return { explanation: hit.explanation, explanationSource: 'ai' };
  try {
    const text = await generateTrainingExplanation(context, kind);
    if (!text || text.length > 1500 || !numbersComeFrom(text, context)) return none;
    if (explanationCache.size > 500) {
      for (const [k, v] of explanationCache) if (Date.now() - v.at > 36 * 3_600_000 || explanationCache.size > 400) explanationCache.delete(k);
    }
    explanationCache.set(key, { explanation: text, at: Date.now() });
    return { explanation: text, explanationSource: 'ai' };
  } catch (err) {
    console.error('training explanation failed:', String((err as Error)?.message ?? err).slice(0, 200));
    return none;
  }
}

// ---------- recovery ----------
export function plannedMusclesForDay(plans: WorkoutPlan[], exercises: Exercise[], date: string): string[] {
  const day = weekdayOf(date);
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const out = new Set<string>();
  for (const p of plans) {
    if (p.kind === 'circuit' || !p.scheduledDays?.includes(day)) continue;
    for (const pe of p.exercises) {
      const g = byId.get(pe.exerciseId)?.muscleGroup;
      if (g && g !== 'Full Body') out.add(g);
      else if (!g) for (const m of pe.targetMuscles ?? []) if (m !== 'Full Body') out.add(m);
    }
  }
  return [...out].filter((m) => (RECOVERY_MUSCLES as readonly string[]).includes(m));
}

export const toCheckIn = (d: any): CheckIn & { date: string } => ({
  date: d.date,
  soreness: d.soreness ?? {},
  fatigue: d.fatigue,
  ...(typeof d.sleepHours === 'number' ? { sleepHours: d.sleepHours } : {}),
});

export async function computeReadiness(user: User, date: string, plannedOverride?: string[]): Promise<ReadinessResult> {
  const ctx = await loadTrainingContext(user.id);
  const log = await RecoveryLogModel.findOne({ userId: user.id, date }).lean();
  return readinessFromSessions({
    today: date,
    sessions: ctx.sessions,
    exercises: ctx.exercises,
    checkIn: log ? toCheckIn(log) : null,
    plannedMuscles: plannedOverride ?? plannedMusclesForDay(ctx.plans, ctx.exercises, date),
  });
}

/** Free: status, guidance and reasons. Pro: also the per-muscle breakdown and suggested muscles. */
export function shapeReadiness(r: ReadinessResult, date: string, isPro: boolean) {
  const base = { date, plan: isPro ? 'pro' : 'free', status: r.status, guidance: r.guidance, reasons: r.reasons, basis: r.basis, disclaimer: r.disclaimer };
  return isPro ? { ...base, perMuscle: r.perMuscle, suggestedMuscles: r.suggestedMuscles, proLocked: [] as string[] } : { ...base, proLocked: [...PRO_LOCKED_READINESS] as string[] };
}

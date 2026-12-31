/** Client-side types and pure helpers for adaptive training recommendations and readiness (docs/feature-api.md section 7). */
import { fromW, maxW, wUnit, wt } from './units.ts';
import type { ProgressionAction, Confidence, EquipmentKind } from './progressionEngine.ts';
import type { ReadinessGuidance, ReadinessStatus, MuscleLoadLevel } from './recoveryEngine.ts';

export type RecAction = ProgressionAction;
export type RecStatus = 'pending' | 'accepted' | 'modified' | 'dismissed' | 'superseded' | 'none';
export type FeedbackRating = 'too_easy' | 'about_right' | 'too_hard';

export interface RecEvidence { date: string; topSetWeight: number; reps: number; rpe: number | null; sets: number }
export interface RecSubstitution { exerciseId: string; name: string; equipment?: string; reason?: string }

export interface RecItem {
  recommendationId: string | null;
  status: RecStatus;
  userNextWeightKg?: number;
  feedback?: { rating?: FeedbackRating; note?: string };
  createdAt?: string;
  respondedAt?: string;
  exerciseId: string;
  exerciseName?: string;
  muscleGroup?: string;
  action: RecAction;
  nextWeightKg: number | null;
  targetReps: number | null;
  targetRepRange: { min: number; max: number } | null;
  targetSets: number | null;
  confidence: Confidence;
  reasons: string[];
  evidence: RecEvidence[];
  sessionsAnalysed: number;
  progressionDetected?: boolean;
  equipmentKind?: EquipmentKind;
  incrementKg: number | null;
  basisDate?: string;
  stalled?: boolean;
  substitutions?: RecSubstitution[];
}

export interface WeeklyMuscle { muscle: string; hardSets: number; primarySets: number; secondarySets: number; unknownIntensitySets: number }
export interface WeeklyHardSetsPayload {
  windowDays: number; from: string; to: string; totalHardSets: number; byMuscle: WeeklyMuscle[];
  unknownIntensityShare: number; flagged: boolean; method: string;
}
export interface StalledLift { exerciseId: string; exerciseName?: string; sessionsAnalysed: number; reasons: string[]; substitutions: RecSubstitution[] }
export interface DeloadAdvice { exerciseId: string; exerciseName?: string; nextWeightKg: number | null; targetSets: number | null; reasons: string[] }

export interface RecommendationsPayload {
  plan: 'free' | 'pro';
  date: string;
  activePlan: { id: string; title: string } | null;
  recommendations: RecItem[];
  method?: string;
  proLocked: string[];
  stalledLifts?: StalledLift[];
  deloadAdvice?: DeloadAdvice[];
  weeklyHardSets?: WeeklyHardSetsPayload;
  explanation?: string | null;
  explanationSource?: 'ai' | 'deterministic';
}

export interface ReadinessPayload {
  date: string;
  plan: 'free' | 'pro';
  status: ReadinessStatus;
  guidance: ReadinessGuidance;
  reasons: string[];
  basis: { hasCheckIn: boolean; hasHistory: boolean; plannedMuscles: string[] };
  disclaimer: string;
  proLocked: string[];
  perMuscle?: Array<{ muscle: string; daysSince: number | null; recentHardSets: number; sorenessReported: number | null; load: MuscleLoadLevel }>;
  suggestedMuscles?: string[];
  /** The person's own answers for this day, when there are any. */
  checkIn?: { fatigue: number; soreness: Record<string, number>; sleepHours?: number | null } | null;
}

export const ACTION_LABEL: Record<RecAction, string> = {
  increase_weight: 'Increase weight',
  increase_reps: 'Add reps',
  hold: 'Hold',
  repeat: 'Repeat',
  reduce: 'Reduce',
  deload: 'Deload',
  insufficient_data: 'Not enough data',
};

/** Badge colours per action (tailwind classes that work in light and dark). */
export const ACTION_TONE: Record<RecAction, string> = {
  increase_weight: 'bg-[#B7F36B] text-[#0B0D0C]',
  increase_reps: 'bg-[#B7F36B]/45 text-[#111412] dark:bg-[#B7F36B]/25 dark:text-[#F4F6F2]',
  hold: 'bg-black/8 dark:bg-white/10 text-[#111412] dark:text-[#F4F6F2]',
  repeat: 'bg-black/8 dark:bg-white/10 text-[#111412] dark:text-[#F4F6F2]',
  reduce: 'bg-amber-400/30 text-[#111412] dark:text-amber-200',
  deload: 'bg-amber-400/30 text-[#111412] dark:text-amber-200',
  insufficient_data: 'border border-dashed border-black/20 dark:border-white/20 text-[#5A635C] dark:text-[#929B94]',
};

export const CONFIDENCE_LABEL: Record<Confidence, string> = { low: 'Low confidence', medium: 'Medium confidence', high: 'High confidence' };

export const STATUS_LABEL: Record<RecStatus, string> = {
  pending: 'Pending', accepted: 'Accepted', modified: 'Modified', dismissed: 'Dismissed', superseded: 'Replaced by a newer workout', none: '',
};

export const RATING_LABEL: Record<FeedbackRating, string> = { too_easy: 'Too easy', about_right: 'About right', too_hard: 'Too hard' };

const fmtNum = (n: number) => String(Math.round(n * 100) / 100);

/** "62.5 kg × 8 × 3 sets" style summary; bodyweight (no weight) shows reps only. */
export function formatTarget(r: Pick<RecItem, 'nextWeightKg' | 'targetReps' | 'targetSets' | 'targetRepRange' | 'action'>, weightOverride?: number | null): string {
  if (r.action === 'insufficient_data') return 'Log this lift in 2 sessions to get a target';
  const w = weightOverride ?? r.nextWeightKg;
  const parts: string[] = [];
  if (w !== null && w !== undefined) parts.push(wt(w));
  if (r.targetReps !== null) parts.push(`${w !== null && w !== undefined ? '× ' : ''}${r.targetReps} reps`);
  else if (r.targetRepRange) parts.push(`${r.targetRepRange.min}-${r.targetRepRange.max} reps`);
  if (r.targetSets !== null) parts.push(`× ${r.targetSets} sets`);
  return parts.join(' ') || 'No numeric target';
}

/** The weight a member will actually see: their own modified weight wins over the suggestion. */
export function effectiveWeight(r: Pick<RecItem, 'nextWeightKg' | 'userNextWeightKg' | 'status'>): number | null {
  return r.status === 'modified' && typeof r.userNextWeightKg === 'number' ? r.userNextWeightKg : r.nextWeightKg;
}

/** Whether a row can be answered (needs a saved id and not already superseded). */
export const canRespond = (r: Pick<RecItem, 'recommendationId' | 'status' | 'action'>): boolean =>
  !!r.recommendationId && r.action !== 'insufficient_data' && r.status !== 'superseded';

/** Rows worth surfacing as "changes" on Home: real, still-open recommendations that move the numbers, biggest first. */
export function topChanges(items: RecItem[], n = 3): RecItem[] {
  const rank: Record<RecAction, number> = { deload: 0, increase_weight: 1, reduce: 2, increase_reps: 3, repeat: 4, hold: 5, insufficient_data: 9 };
  return items
    .filter((i) => i.action !== 'insufficient_data' && i.status !== 'dismissed' && i.status !== 'superseded')
    .filter((i) => i.action === 'increase_weight' || i.action === 'increase_reps' || i.action === 'reduce' || i.action === 'deload')
    .sort((a, b) => rank[a.action] - rank[b.action])
    .slice(0, n);
}

/** Step for the modify input, in the person's unit: the engine's increment, else 2.5 kg. */
export const weightStep = (r: Pick<RecItem, 'incrementKg'>): number => (wUnit() === 'lb' ? 5 : r.incrementKg && r.incrementKg > 0 ? r.incrementKg : 2.5);

/** Reads what the person typed in their unit; `value` is kilograms. */

export function parseWeightInput(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const t = raw.trim().replace(',', '.');
  if (!t) return { ok: false, error: `Enter a weight in ${wUnit()}.` };
  const n = Number(t);
  if (!Number.isFinite(n)) return { ok: false, error: 'Enter a number.' };
  if (n < 0 || fromW(n) > 1000) return { ok: false, error: `Weight must be between 0 and ${maxW(1000)} ${wUnit()}.` };
  return { ok: true, value: Math.round(fromW(n) * 100) / 100 };
}

export function nudgeWeight(current: string, step: number, dir: 1 | -1): string {
  const base = Number(current.replace(',', '.'));
  const next = Math.min(maxW(1000), Math.max(0, (Number.isFinite(base) ? base : 0) + dir * step));
  return fmtNum(next);
}

// ---------- readiness ----------
export const GUIDANCE_LABEL: Record<ReadinessGuidance, string> = {
  train_as_planned: 'Train as planned',
  reduce_volume: 'Reduce volume',
  train_other_muscle_group: 'Train another muscle group',
  lighter_session: 'Lighter session',
  rest_day: 'Rest day',
};

export const SORENESS_LABEL = ['None', 'Mild', 'Moderate', 'Severe'] as const;
export const FATIGUE_LABEL = ['Fresh', 'Light', 'Moderate', 'Tired', 'Exhausted'] as const;

export interface CheckInDraft { fatigue: number | null; soreness: Record<string, number>; sleepHours: string }

export type CheckInBuild = { ok: true; body: { soreness: Record<string, number>; fatigue: number; sleepHours?: number } } | { ok: false; error: string };

/** Validates the sheet state and builds the POST body. Only muscles the person set above 0 (or explicitly 0) are sent. */
export function buildCheckIn(d: CheckInDraft): CheckInBuild {
  if (d.fatigue === null || !Number.isInteger(d.fatigue) || d.fatigue < 1 || d.fatigue > 5) return { ok: false, error: 'Pick how tired you feel, from 1 to 5.' };
  const soreness: Record<string, number> = {};
  for (const [m, v] of Object.entries(d.soreness)) if (Number.isInteger(v) && v >= 0 && v <= 3) soreness[m] = v;
  const body: { soreness: Record<string, number>; fatigue: number; sleepHours?: number } = { soreness, fatigue: d.fatigue };
  const s = d.sleepHours.trim().replace(',', '.');
  if (s) {
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0 || n > 24) return { ok: false, error: 'Sleep must be between 0 and 24 hours.' };
    body.sleepHours = Math.round(n * 10) / 10;
  }
  return { ok: true, body };
}

/** Per-viewer convenience only: remember today's check-in values so the sheet can be edited (the server never returns them to free users). */
export const checkInStorageKey = (userId: string | undefined, date: string) => `repwise:checkin:${userId ?? 'anon'}:${date}`;

/** Form values from saved answers. */
export const draftFromCheckIn = (c: NonNullable<ReadinessPayload['checkIn']>): CheckInDraft => ({ fatigue: c.fatigue, soreness: { ...c.soreness }, sleepHours: typeof c.sleepHours === 'number' ? String(c.sleepHours) : '' });

export function parseStoredCheckIn(raw: string | null): CheckInDraft | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<CheckInDraft>;
    if (!v || typeof v !== 'object') return null;
    const fatigue = typeof v.fatigue === 'number' && v.fatigue >= 1 && v.fatigue <= 5 ? v.fatigue : null;
    const soreness: Record<string, number> = {};
    if (v.soreness && typeof v.soreness === 'object') for (const [k, n] of Object.entries(v.soreness)) if (typeof n === 'number' && n >= 0 && n <= 3) soreness[k] = n;
    return { fatigue, soreness, sleepHours: typeof v.sleepHours === 'string' ? v.sleepHours : '' };
  } catch {
    return null;
  }
}

export const LOAD_LABEL: Record<MuscleLoadLevel, string> = { low: 'Low load', moderate: 'Moderate load', high: 'High load' };

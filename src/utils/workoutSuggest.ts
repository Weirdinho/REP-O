/** View-model helpers for GET /training/recommendations in the active workout (Free and Pro payloads). */

import { wt } from './units.ts';
export type SuggestionStatus = 'pending' | 'accepted' | 'modified';

export interface Suggestion {
  recommendationId: string;
  exerciseId: string;
  action: string;
  /** null for bodyweight / no load. */
  weightKg: number | null;
  reps: number;
  sets?: number;
  confidence?: string;
  reasons: string[];
  /** pending = awaiting an answer; accepted/modified = already answered (weightKg is then the athlete's number). */
  status: SuggestionStatus;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const ACTION_LABEL: Record<string, string> = {
  increase_weight: 'Add weight',
  increase_reps: 'Add a rep',
  hold: 'Hold steady',
  repeat: 'Repeat last time',
  reduce: 'Ease off',
  deload: 'Deload',
};
export const actionLabel = (a: string) => ACTION_LABEL[a] ?? 'Suggested';

/**
 * exerciseId -> suggestion. Rows without numbers (`insufficient_data`, no recommendationId, no target reps),
 * dismissed or superseded rows are left out so nothing misleading is shown. Unknown fields (Pro extras) are ignored.
 */
export function parseSuggestions(payload: unknown): Map<string, Suggestion> {
  const out = new Map<string, Suggestion>();
  if (!isObj(payload) || !Array.isArray(payload.recommendations)) return out;
  for (const r of payload.recommendations) {
    if (!isObj(r)) continue;
    const id = typeof r.recommendationId === 'string' && r.recommendationId ? r.recommendationId : null;
    const exerciseId = typeof r.exerciseId === 'string' ? r.exerciseId : null;
    const action = typeof r.action === 'string' ? r.action : '';
    if (!id || !exerciseId || action === 'insufficient_data') continue;
    const status = typeof r.status === 'string' ? r.status : 'pending';
    if (status === 'dismissed' || status === 'superseded') continue;
    const reps = num(r.targetReps);
    if (reps === null || reps < 1) continue;
    const userWeight = num(r.userNextWeightKg);
    const weight = (status === 'modified' || status === 'accepted') && userWeight !== null ? userWeight : num(r.nextWeightKg);
    out.set(exerciseId, {
      recommendationId: id,
      exerciseId,
      action,
      weightKg: weight,
      reps: Math.round(reps),
      ...(num(r.targetSets) !== null ? { sets: Math.round(num(r.targetSets) as number) } : {}),
      ...(typeof r.confidence === 'string' ? { confidence: r.confidence } : {}),
      reasons: Array.isArray(r.reasons) ? r.reasons.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [],
      status: status === 'accepted' || status === 'modified' ? status : 'pending',
    });
  }
  return out;
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''));

/** "62.5 kg × 8", or "8 reps" for bodyweight. */
export function formatTarget(weightKg: number | null, reps: number): string {
  return weightKg !== null && weightKg > 0 ? `${wt(weightKg)} × ${reps}` : `${reps} reps`;
}

export interface SetLike { completed: boolean; type?: string; weightKg?: number; reps?: number }

/** Prefill the not-yet-completed working sets (warm-ups and ticked sets are left alone). */
export function applyTarget<T extends SetLike>(sets: T[], weightKg: number | null, reps: number): T[] {
  return sets.map((s) =>
    s.completed || s.type === 'warmup'
      ? s
      : { ...s, reps, ...(weightKg !== null ? { weightKg } : {}) },
  );
}

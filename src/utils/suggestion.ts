/**
 * Presentation logic for GET /training/recommendations rows on the active-workout screen.
 * Shows nothing for insufficient data, unanswerable (no id) or already dismissed / superseded rows.
 * Works with both the Free payload and the richer Pro one (only common fields are used).
 */
import { wt } from './units.ts';
export interface RecommendationRow {
  recommendationId: string | null;
  status: 'pending' | 'accepted' | 'modified' | 'dismissed' | 'superseded' | 'none' | string;
  userNextWeightKg?: number | null;
  exerciseId: string;
  exerciseName?: string;
  action: 'increase_weight' | 'increase_reps' | 'hold' | 'repeat' | 'reduce' | 'deload' | 'insufficient_data' | string;
  nextWeightKg: number | null;
  targetReps: number | null;
  targetRepRange?: { min: number; max: number } | null;
  targetSets?: number | null;
  confidence?: 'low' | 'medium' | 'high' | string;
  reasons?: string[];
  evidence?: Array<{ date: string; topSetWeight: number; reps: number; rpe: number | null; sets: number }>;
  sessionsAnalysed?: number;
  stalled?: boolean;
}

export const fmtKg = (n: number): string => String(Math.round(n * 100) / 100);

export interface SuggestionView {
  id: string;
  /** "Suggested: 62.5 kg × 8" */
  label: string;
  actionLabel: string;
  weightKg: number | null;
  reps: number | null;
  /** Pending rows can be answered; accepted / modified rows are shown as applied. */
  state: 'pending' | 'accepted' | 'modified';
}

const ACTION_LABEL: Record<string, string> = {
  increase_weight: 'Add weight',
  increase_reps: 'Add a rep',
  hold: 'Hold',
  repeat: 'Repeat',
  reduce: 'Ease off',
  deload: 'Deload',
};

export function suggestionView(row: RecommendationRow | null | undefined): SuggestionView | null {
  if (!row || row.action === 'insufficient_data' || !row.recommendationId) return null;
  if (row.status !== 'pending' && row.status !== 'accepted' && row.status !== 'modified') return null;
  const weight = row.status === 'modified' && typeof row.userNextWeightKg === 'number' ? row.userNextWeightKg : row.nextWeightKg;
  const reps = row.targetReps;
  if (weight === null && reps === null) return null;
  const parts: string[] = [];
  if (weight !== null && weight !== undefined) parts.push(wt(weight));
  if (reps !== null && reps !== undefined) parts.push(weight !== null && weight !== undefined ? `× ${reps}` : `${reps} reps`);
  return {
    id: row.recommendationId,
    label: `Suggested: ${parts.join(' ')}`,
    actionLabel: ACTION_LABEL[row.action] ?? 'Suggestion',
    weightKg: weight ?? null,
    reps: reps ?? null,
    state: row.status === 'pending' ? 'pending' : (row.status as 'accepted' | 'modified'),
  };
}

export function recommendationFor(rows: RecommendationRow[] | null | undefined, exerciseId: string): RecommendationRow | null {
  return rows?.find((r) => r.exerciseId === exerciseId) ?? null;
}

/** Fills the sets that are still to do; warm-ups and finished sets are untouched. */
export function applySuggestionToSets<S extends { completed: boolean; type?: string; weightKg?: number; reps?: number }>(
  sets: S[],
  weightKg: number | null,
  reps: number | null,
): S[] {
  return sets.map((s) =>
    s.completed || s.type === 'warmup'
      ? s
      : { ...s, ...(weightKg !== null ? { weightKg } : {}), ...(reps !== null && reps > 0 ? { reps } : {}) },
  );
}

/** Validates the weight typed into the Modify sheet (0-1000, the server's range). */
export function parseModifyWeight(raw: string): number | null {
  const n = Number(raw.trim().replace(',', '.'));
  return raw.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : null;
}

export function confidenceNote(c: string | undefined): string {
  return c === 'high' ? 'High confidence' : c === 'medium' ? 'Medium confidence' : c === 'low' ? 'Low confidence' : '';
}

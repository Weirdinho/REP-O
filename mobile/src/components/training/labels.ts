import { wt } from '@shared/utils/units';
import type { RecAction, RecItem } from './types';
import type { ReadinessGuidance, ReadinessStatus } from '@shared/utils/recoveryEngine';

export const ACTION_LABEL: Record<RecAction, string> = {
  increase_weight: 'Add weight',
  increase_reps: 'Add a rep',
  hold: 'Hold',
  repeat: 'Repeat',
  reduce: 'Reduce',
  deload: 'Deload',
  insufficient_data: 'Not enough data',
};

export const GUIDANCE_LABEL: Record<ReadinessGuidance, string> = {
  train_as_planned: 'Train as planned',
  reduce_volume: 'Reduce volume',
  train_other_muscle_group: 'Train another muscle group',
  lighter_session: 'Lighter session',
  rest_day: 'Rest day',
};

export const STATUS_LABEL: Record<ReadinessStatus, string> = {
  ready: 'Ready',
  caution: 'Take care',
  rest_suggested: 'Rest suggested',
  insufficient_data: 'Not enough data',
};

export const SORENESS_LABEL = ['None', 'Mild', 'Moderate', 'Severe'] as const;
export const FATIGUE_LABEL = ['', 'Fresh', 'Light', 'Moderate', 'Heavy', 'Exhausted'] as const;
export const RATING_LABEL = { too_easy: 'Too easy', about_right: 'About right', too_hard: 'Too hard' } as const;

export const kg = (n: number) => wt(n);

/** "62.5 kg × 8 reps · 3 sets" built only from the numbers the server sent. */
export function targetLine(r: RecItem): string | null {
  if (r.action === 'insufficient_data') return null;
  const parts: string[] = [];
  const reps = r.targetReps !== null ? `${r.targetReps} reps` : null;
  if (r.nextWeightKg !== null) parts.push(reps ? `${kg(r.nextWeightKg)} × ${reps}` : kg(r.nextWeightKg));
  else if (reps) parts.push(`${reps} (bodyweight)`);
  if (r.targetSets !== null) parts.push(`${r.targetSets} sets`);
  return parts.length ? parts.join(' · ') : null;
}

/** Changes worth surfacing first on Home. */
export const isChange = (a: RecAction) => a === 'increase_weight' || a === 'increase_reps' || a === 'reduce' || a === 'deload';

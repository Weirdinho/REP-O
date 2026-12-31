/** Shapes and wording for GET /api/training/insights, shared by the web app and the native app. */
import { wt } from './units.ts';
import type { LiftStatus, LiftTrend } from './strengthTrends.ts';
import type { MuscleInsight, VolumeBand } from './muscleInsights.ts';
import type { ScheduleFit } from './scheduleFit.ts';
import type { CoachSuggestion } from './coachSuggestions.ts';

export type InsightMuscle = Partial<MuscleInsight> & Pick<MuscleInsight, 'muscle' | 'weeklyAvg' | 'last7' | 'band'> & {
  load?: 'low' | 'moderate' | 'high';
  ideas?: Array<{ exerciseId: string; name: string; equipment: string }>;
};
export interface TrainingInsightsResponse {
  plan: 'free' | 'pro';
  date: string;
  muscles: { status: 'ok' | 'insufficient_data'; reason: string | null; weeks: number; historyWeeks: number; items: InsightMuscle[]; attention: string[] };
  strength: { lifts: LiftTrend[]; total: number };
  schedule: (ScheduleFit & { planId: string | null; planTitle: string | null }) | null;
  method: string;
  proLocked: string[];
}
export interface SuggestionsResponse { suggestions: CoachSuggestion[] }

export const BAND_LABEL: Record<VolumeBand, string> = { none: 'None', low: 'Low', moderate: 'Moderate', solid: 'Solid', high: 'High' };
export const STATUS_LABEL: Record<LiftStatus, string> = { new: 'New', progressing: 'Going up', steady: 'Steady', slipping: 'Slipping', plateau: 'Plateau' };
export const FLAG_LABEL = { under: 'Could use more', over: 'Very high', spike: 'Sudden jump' } as const;
export const LOAD_LABEL = { low: 'Light', moderate: 'Moderate', high: 'Heavy' } as const;
export const DIRECTION_LABEL = { up: 'Rising', down: 'Falling', flat: 'Steady' } as const;

/** Bar length for weekly sets: the scale ends at 24 so that 10 and 20 have fixed places. */
export const VOLUME_SCALE = 24;
export const volumeWidth = (sets: number): number => Math.min(1, Math.max(0, sets / VOLUME_SCALE));

/** Flagged muscles first (in the server's order), then the rest by weekly sets. */
export function sortMuscles(r: TrainingInsightsResponse): InsightMuscle[] {
  const at = (m: InsightMuscle) => { const k = r.muscles.attention.indexOf(m.muscle); return k < 0 ? 99 : k; };
  return [...r.muscles.items].sort((a, b) => at(a) - at(b) || b.weeklyAvg - a.weeklyAvg || a.muscle.localeCompare(b.muscle));
}

export const askAboutLift = (l: LiftTrend): string =>
  l.status === 'plateau' ? `My ${l.name} has stalled at about ${l.best} ${l.unit}. Which of the options fits me best, and how do I start?` : `How do I keep my ${l.name} moving up from here?`;

export function milestoneText(l: LiftTrend): string | null {
  const m = l.milestone;
  if (!m) return null;
  return `Next: ${wt(m.target)}, ${wt(m.remaining)} to go${m.weeks ? `. About ${m.weeks} ${m.weeks === 1 ? 'week' : 'weeks'} if the last weeks continue` : ''}.`;
}

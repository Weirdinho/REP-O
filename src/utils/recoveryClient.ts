/** Shape and wording of GET /api/recovery/overview, shared by the web app and the native app. */
import { FINE_MUSCLE_IDS, type FineMuscleId } from '../data/anatomy/muscles.ts';
import { groupOfMuscle } from './muscleVolume.ts';
import type { DayRow, FactKind, FatigueSign, MuscleRecovery, MuscleState, RestAdvice, WeekRow } from './recoveryOverview.ts';

export interface RecoveryOverviewResponse {
  plan: 'free' | 'pro';
  date: string;
  checkedIn: boolean;
  advice: RestAdvice;
  signs: FatigueSign[];
  muscles: MuscleRecovery[];
  days: DayRow[];
  weeks: WeekRow[];
  totals: { checkIns: number; trainingDays: number; historyDays: number };
  method: string;
  proLocked: string[];
}
export const KIND_LABEL: Record<FactKind, string> = { logged: 'From your workouts', reported: 'You entered', estimate: 'Estimate' };
export const STATE_LABEL: Record<MuscleState, string> = { recovering: 'Recovering', almost: 'Almost ready', rested: 'Rested', not_trained: 'Not trained lately' };

export const readyText = (m: MuscleRecovery): string =>
  m.state === 'not_trained' ? STATE_LABEL.not_trained : m.daysLeft === 0 ? 'Rested' : m.daysLeft === 1 ? 'Ready by tomorrow' : `Ready in ${m.daysLeft} days`;

/** Most rest still needed first. */
export const sortRecovery = (ms: MuscleRecovery[]): MuscleRecovery[] => {
  const order: Record<MuscleState, number> = { recovering: 0, almost: 1, rested: 2, not_trained: 3 };
  return [...ms].sort((a, b) => order[a.state] - order[b.state] || b.daysLeft - a.daysLeft || a.muscle.localeCompare(b.muscle));
};
/** Body-map colour per detailed muscle: the more rest its group still needs, the stronger the colour. */
export function recoveryIntensity(ms: MuscleRecovery[]): Partial<Record<FineMuscleId, number>> {
  const by = new Map(ms.map((m) => [m.muscle as string, m.remaining]));
  return Object.fromEntries(FINE_MUSCLE_IDS.map((id) => [id, by.get(groupOfMuscle(id)) ?? 0]));
}
export const recoveryOf = (ms: MuscleRecovery[], id: FineMuscleId): MuscleRecovery | undefined => ms.find((m) => m.muscle === groupOfMuscle(id));

export type TrendKey = 'sets' | 'fatigue' | 'sleepHours';
export const TRENDS: Array<{ key: TrendKey; label: string; unit: string; kind: FactKind; empty: string }> = [
  { key: 'sets', label: 'Hard sets a week', unit: 'sets', kind: 'logged', empty: 'No sets logged in the last 12 weeks.' },
  { key: 'fatigue', label: 'How tired you felt', unit: 'of 5', kind: 'reported', empty: 'Do a check-in now and then to see this.' },
  { key: 'sleepHours', label: 'Sleep', unit: 'h', kind: 'reported', empty: 'Add your sleep to a check-in to see this.' },
];
export const trendPoints = (weeks: WeekRow[], key: TrendKey): Array<{ start: string; value: number | null }> => weeks.map((w) => ({ start: w.start, value: w[key] }));

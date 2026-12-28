import type { AdaptiveResult } from '../utils/adaptiveCalories.ts';

export interface AdaptiveTargetResponse {
  hasGoals: boolean;
  date?: string;
  target?: { calories: number; proteinG: number; carbsG: number; fatG: number; manual: boolean; objective: 'lose' | 'maintain' | 'gain' };
  today?: { consumedKcal: number; remainingKcal: number; loggedToday: boolean };
  weight?: { trendKg: number | null; slopeKgPerWeek: number | null; uncertaintyKgPerWeek: number | null; weighIns: number; targetKg: number | null; remainingKg: number | null; series: Array<{ date: string; weightKg: number; trendKg: number }> };
  analysis?: AdaptiveResult;
  history?: Array<{ date: string; from: number; to: number; kind: 'accepted' | 'undo' | 'manual'; note?: string }>;
}

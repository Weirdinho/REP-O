import type { UpcomingReward, LevelInfo } from './engagement.ts';

export type TodayAction = 'set_up' | 'done' | 'train' | 'train_lighter' | 'optional' | 'rest';

export interface TodayWorkout {
  planId: string; title: string; muscles: string[]; exerciseCount: number; durationMin: number; lighter: boolean; programmeNote?: string;
}

export interface TodayDecision {
  action: TodayAction;
  headline: string;
  reasons: string[];
  workout: TodayWorkout | null;
  alternatives: Array<{ planId: string; title: string; muscles: string[] }>;
  weekly: { done: number; target: number; remaining: number; weekStart: string };
  missed: { date: string; weekday: string; title: string } | null;
  next: { date: string; weekday: string; title: string } | null;
}

export interface TodayResponse {
  date: string;
  decision: TodayDecision;
  readiness: { status: string; guidance: string } | null;
  programme: { week: number; phase: 'build' | 'deload'; label: string } | null;
  recent: Array<{ id: string; title: string; completedAt: string; durationSec: number; totalSets: number; totalVolumeKg: number }>;
  nutrition: { calorieTarget: number; consumedKcal: number; remainingKcal: number; proteinG: number; consumedProteinG: number; entriesToday: number } | null;
  milestones: { level: LevelInfo; upcoming: UpcomingReward[] } | null;
}

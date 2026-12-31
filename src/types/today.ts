import type { DashboardLayout } from '../utils/dashboard.ts';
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
  /** Monday to Sunday of the current week, from logged workouts, cardio and mobility (never steps or estimates). */
  week: { days: TodayWeekDay[]; streakDays: number; weeksOnTarget: number };
  /** Planned workouts over the next seven days (today not included). */
  schedule: Array<{ date: string; weekday: string; planId: string; title: string; durationMin: number; exerciseCount: number }>;
  /** Personal bests from the last 30 days that beat an earlier result (a first log is not a record). */
  records: TodayRecord[];
  coach: TodayCoachNote | null;
  water: { ml: number; goalMl: number } | null;
  layout: DashboardLayout;
}

export interface TodayWeekDay { date: string; weekday: string; isToday: boolean; workouts: number; trainingMin: number; cardioMin: number; mobilityMin: number; planned: string | null }
export interface TodayRecord { exerciseId: string; exerciseName: string; weightKg: number; reps: number; estimated1RM: number; previousE1RM: number; achievedAt: string }
export interface TodayCoachNote { kind: 'increase' | 'stalled' | 'reps' | 'ease' | 'hold'; title: string; body: string; exerciseId: string; /** Question to open the AI Coach with. */ ask: string }

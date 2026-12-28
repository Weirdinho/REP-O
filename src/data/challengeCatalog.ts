import type { ChallengeCategory, ChallengeDifficulty, ChallengeMetric } from '../types/engagement.ts';

/**
 * Official challenge templates. Adding a challenge is adding a row here: the engine generates a dated instance for each
 * period, measures it from verified activity with `metric`, and pays `xp` once on completion. Targets are set so a
 * typical person at that difficulty can finish without skipping rest days.
 */
export type ChallengePeriodKind = 'day' | 'week' | 'month';

export interface ChallengeTemplate {
  key: string;
  period: ChallengePeriodKind;
  name: string;
  description: string;
  category: ChallengeCategory;
  metric: ChallengeMetric;
  unit: string;
  target: number;
  difficulty: ChallengeDifficulty;
  xp: number;
  /** Leaderboard points on completion (the original consistency board). */
  points: number;
  /** Rotates by week/month for muscle challenges. */
  muscleGroups?: string[];
  /** 'comeback': offered to people returning from a break. 'needs-nutrition-goal': hidden until a nutrition goal exists. 'community': shows a community total. */
  tags?: string[];
}

const T = (t: ChallengeTemplate): ChallengeTemplate => t;
const REAL = '5 minutes and 3 working sets or more';

export const CHALLENGE_TEMPLATES: ChallengeTemplate[] = [
  // ---- DAILY ----
  // Step challenges need real step data from a health platform. They stay hidden until some exists (see needs-steps).
  T({ key: 'daily-steps-5k', period: 'day', name: '5,000 steps', description: 'Walk 5,000 steps today, as counted by Apple Health or Health Connect.', category: 'steps', metric: 'steps_best_day', unit: 'steps', target: 5000, difficulty: 'beginner', xp: 15, points: 2, tags: ['needs-steps'] }),
  T({ key: 'daily-steps-10k', period: 'day', name: '10,000 steps', description: 'Walk 10,000 steps today, as counted by Apple Health or Health Connect.', category: 'steps', metric: 'steps_best_day', unit: 'steps', target: 10000, difficulty: 'intermediate', xp: 25, points: 3, tags: ['needs-steps'] }),
  T({ key: 'daily-workout', period: 'day', name: 'Train today', description: `Finish one real workout today (${REAL}).`, category: 'workouts', metric: 'workouts', unit: 'workout', target: 1, difficulty: 'beginner', xp: 15, points: 2 }),
  T({ key: 'daily-exercises', period: 'day', name: 'Four different exercises', description: 'Log four different exercises in today\'s workout.', category: 'workouts', metric: 'distinct_exercises', unit: 'exercises', target: 4, difficulty: 'beginner', xp: 15, points: 2 }),
  T({ key: 'daily-sets', period: 'day', name: '15 working sets', description: 'Complete 15 working sets today. Warm-ups do not count.', category: 'strength', metric: 'working_sets', unit: 'sets', target: 15, difficulty: 'intermediate', xp: 20, points: 2 }),
  T({ key: 'daily-cardio', period: 'day', name: '20 minutes of cardio', description: 'Track 20 minutes of cardio with the timer or GPS today. A brisk walk counts.', category: 'cardio', metric: 'cardio_minutes', unit: 'min', target: 20, difficulty: 'beginner', xp: 15, points: 2 }),
  T({ key: 'daily-meals', period: 'day', name: 'Log your meals', description: 'Log at least two meals today. Rest days count too.', category: 'nutrition', metric: 'nutrition_days', unit: 'day', target: 1, difficulty: 'beginner', xp: 10, points: 1 }),
  T({ key: 'daily-protein', period: 'day', name: 'Hit your protein', description: 'Reach 90% of your daily protein target, with at least two meals logged.', category: 'nutrition', metric: 'protein_days', unit: 'day', target: 1, difficulty: 'intermediate', xp: 20, points: 2, tags: ['needs-nutrition-goal'] }),

  // ---- WEEKLY ----
  T({ key: 'week-active-3', period: 'week', name: 'Three active days', description: 'Be active on three different days this week. Workouts and tracked cardio both count, and a gentle restart is fine.', category: 'consistency', metric: 'active_days', unit: 'days', target: 3, difficulty: 'beginner', xp: 50, points: 10, tags: ['comeback'] }),
  T({ key: 'week-mobility-3', period: 'week', name: 'Three mobility sessions', description: 'Finish three timed mobility sessions this week (5 minutes or more each). Run them in the app: typed-in sessions do not count.', category: 'mobility', metric: 'mobility_sessions', unit: 'sessions', target: 3, difficulty: 'beginner', xp: 40, points: 8 }),
  T({ key: 'week-mobility-60', period: 'week', name: '60 minutes of mobility', description: 'Build up 60 minutes of timed stretching and mobility work this week.', category: 'mobility', metric: 'mobility_minutes', unit: 'min', target: 60, difficulty: 'intermediate', xp: 60, points: 12 }),
  T({ key: 'week-steps-50k', period: 'week', name: '50,000 steps this week', description: 'Walk 50,000 steps this week, as counted by Apple Health or Health Connect.', category: 'steps', metric: 'steps_total', unit: 'steps', target: 50000, difficulty: 'beginner', xp: 70, points: 12, tags: ['needs-steps'] }),
  T({ key: 'week-steps-goal-7', period: 'week', name: 'Hit your step goal 7 days running', description: 'Meet your own daily step goal on all seven days of the week. Set the goal in the Steps card.', category: 'steps', metric: 'steps_goal_streak', unit: 'days', target: 7, difficulty: 'intermediate', xp: 90, points: 15, tags: ['needs-steps'] }),
  T({ key: 'week-active-4', period: 'week', name: 'Four active days', description: 'Be active on four different days this week.', category: 'consistency', metric: 'active_days', unit: 'days', target: 4, difficulty: 'intermediate', xp: 70, points: 15 }),
  T({ key: 'week-workouts-3', period: 'week', name: '3 workouts this week', description: `Finish three real workouts (${REAL}) this week.`, category: 'workouts', metric: 'workouts', unit: 'workouts', target: 3, difficulty: 'beginner', xp: 60, points: 10 }),
  T({ key: 'week-workouts-4', period: 'week', name: '4 workouts this week', description: `Finish four real workouts (${REAL}) this week.`, category: 'workouts', metric: 'workouts', unit: 'workouts', target: 4, difficulty: 'intermediate', xp: 90, points: 15 }),
  T({ key: 'week-workouts-5', period: 'week', name: '5 workouts this week', description: `Finish five real workouts (${REAL}) this week. Plan your rest days around them.`, category: 'workouts', metric: 'workouts', unit: 'workouts', target: 5, difficulty: 'advanced', xp: 130, points: 20 }),
  T({ key: 'week-muscle', period: 'week', name: 'Muscle focus: 15 sets', description: 'Complete 15 working sets for this week\'s focus area.', category: 'muscle', metric: 'muscle_sets', unit: 'sets', target: 15, difficulty: 'intermediate', xp: 70, points: 12, muscleGroups: ['Chest', 'Back', 'Quadriceps', 'Shoulders', 'Glutes', 'Hamstrings', 'Biceps', 'Triceps'] }),
  T({ key: 'week-volume-8k', period: 'week', name: 'Move 8 tonnes', description: 'Lift 8,000 kg in total across this week\'s workouts (warm-ups excluded).', category: 'volume', metric: 'volume_kg', unit: 'kg', target: 8000, difficulty: 'beginner', xp: 50, points: 10 }),
  T({ key: 'week-volume-15k', period: 'week', name: 'Move 15 tonnes', description: 'Lift 15,000 kg in total this week (warm-ups excluded).', category: 'volume', metric: 'volume_kg', unit: 'kg', target: 15000, difficulty: 'intermediate', xp: 80, points: 15 }),
  T({ key: 'week-volume-25k', period: 'week', name: 'Move 25 tonnes', description: 'Lift 25,000 kg in total this week (warm-ups excluded).', category: 'volume', metric: 'volume_kg', unit: 'kg', target: 25000, difficulty: 'advanced', xp: 120, points: 20 }),
  T({ key: 'week-improve-1', period: 'week', name: 'Beat a previous best', description: 'Lift a heavier working weight than ever before on one exercise you have trained previously.', category: 'strength', metric: 'weight_increases', unit: 'exercise', target: 1, difficulty: 'intermediate', xp: 70, points: 12 }),
  T({ key: 'week-improve-3', period: 'week', name: 'Three lifts, heavier', description: 'Lift a heavier working weight than ever before on three different exercises.', category: 'strength', metric: 'weight_increases', unit: 'exercises', target: 3, difficulty: 'advanced', xp: 120, points: 20 }),
  T({ key: 'week-cardio-60', period: 'week', name: '60 minutes of cardio', description: 'Track 60 minutes of cardio this week with the timer or GPS.', category: 'cardio', metric: 'cardio_minutes', unit: 'min', target: 60, difficulty: 'beginner', xp: 50, points: 10 }),
  T({ key: 'week-cardio-150', period: 'week', name: '150 minutes of cardio', description: 'Track 150 minutes of cardio this week, in line with common weekly activity guidance.', category: 'cardio', metric: 'cardio_minutes', unit: 'min', target: 150, difficulty: 'intermediate', xp: 100, points: 15 }),
  T({ key: 'reps-500', period: 'week', name: '500 reps this week', description: 'Complete 500 working reps across your workouts this week.', category: 'strength', metric: 'total_reps', unit: 'reps', target: 500, difficulty: 'intermediate', xp: 60, points: 15 }),
  T({ key: 'week-logging-5', period: 'week', name: 'Log meals five days', description: 'Log at least two meals on five days this week.', category: 'nutrition', metric: 'nutrition_days', unit: 'days', target: 5, difficulty: 'beginner', xp: 50, points: 8 }),

  // ---- MONTHLY ----
  T({ key: 'month-mobility-days-12', period: 'month', name: 'Mobility on 12 days', description: 'Do a timed mobility session on 12 different days this month.', category: 'mobility', metric: 'mobility_days', unit: 'days', target: 12, difficulty: 'intermediate', xp: 120, points: 14 }),
  T({ key: 'month-steps-200k', period: 'month', name: 'Walk 200,000 steps', description: 'Reach 200,000 steps this month, as counted by Apple Health or Health Connect.', category: 'steps', metric: 'steps_total', unit: 'steps', target: 200000, difficulty: 'beginner', xp: 120, points: 14, tags: ['needs-steps'] }),
  T({ key: 'month-steps-350k', period: 'month', name: 'Walk 350,000 steps', description: 'Reach 350,000 steps this month, as counted by Apple Health or Health Connect.', category: 'steps', metric: 'steps_total', unit: 'steps', target: 350000, difficulty: 'intermediate', xp: 200, points: 20, tags: ['needs-steps'] }),
  T({ key: 'month-workouts-8', period: 'month', name: '8 workouts this month', description: `Finish eight real workouts (${REAL}) this month.`, category: 'workouts', metric: 'workouts', unit: 'workouts', target: 8, difficulty: 'beginner', xp: 100, points: 12 }),
  T({ key: 'workouts-12', period: 'month', name: '12 workouts this month', description: `Finish 12 real workouts (${REAL}) before the month ends.`, category: 'workouts', metric: 'workouts', unit: 'workouts', target: 12, difficulty: 'intermediate', xp: 150, points: 15 }),
  T({ key: 'month-workouts-16', period: 'month', name: '16 workouts this month', description: `Finish 16 real workouts (${REAL}) this month.`, category: 'workouts', metric: 'workouts', unit: 'workouts', target: 16, difficulty: 'intermediate', xp: 200, points: 18 }),
  T({ key: 'month-workouts-20', period: 'month', name: '20 workouts this month', description: `Finish 20 real workouts (${REAL}) this month. Keep your rest days.`, category: 'workouts', metric: 'workouts', unit: 'workouts', target: 20, difficulty: 'advanced', xp: 260, points: 20 }),
  T({ key: 'month-volume-40k', period: 'month', name: 'Move 40 tonnes', description: 'Lift 40,000 kg in total this month (warm-ups excluded).', category: 'volume', metric: 'volume_kg', unit: 'kg', target: 40000, difficulty: 'beginner', xp: 100, points: 12 }),
  T({ key: 'month-volume-80k', period: 'month', name: 'Move 80 tonnes', description: 'Lift 80,000 kg in total this month (warm-ups excluded).', category: 'volume', metric: 'volume_kg', unit: 'kg', target: 80000, difficulty: 'intermediate', xp: 160, points: 15 }),
  T({ key: 'month-volume-150k', period: 'month', name: 'Move 150 tonnes', description: 'Lift 150,000 kg in total this month (warm-ups excluded).', category: 'volume', metric: 'volume_kg', unit: 'kg', target: 150000, difficulty: 'advanced', xp: 250, points: 20 }),
  T({ key: 'month-improve-3', period: 'month', name: 'Get stronger on 3 lifts', description: 'Lift a heavier working weight than ever before on three different exercises this month.', category: 'strength', metric: 'weight_increases', unit: 'exercises', target: 3, difficulty: 'intermediate', xp: 150, points: 15 }),
  T({ key: 'month-improve-6', period: 'month', name: 'Get stronger on 6 lifts', description: 'Lift a heavier working weight than ever before on six different exercises this month.', category: 'strength', metric: 'weight_increases', unit: 'exercises', target: 6, difficulty: 'advanced', xp: 250, points: 20 }),
  T({ key: 'month-prs-1', period: 'month', name: 'Set a personal record', description: 'Set at least one new personal record in a workout this month.', category: 'strength', metric: 'pr_count', unit: 'PR', target: 1, difficulty: 'beginner', xp: 80, points: 10 }),
  T({ key: 'month-prs-3', period: 'month', name: 'Three personal records', description: 'Set three new personal records this month.', category: 'strength', metric: 'pr_count', unit: 'PRs', target: 3, difficulty: 'intermediate', xp: 150, points: 15 }),
  T({ key: 'month-prs-5', period: 'month', name: 'Five personal records', description: 'Set five new personal records this month.', category: 'strength', metric: 'pr_count', unit: 'PRs', target: 5, difficulty: 'advanced', xp: 220, points: 20 }),
  T({ key: 'month-weeks-3', period: 'month', name: 'Three days, every week', description: 'Be active on at least three days in each of four weeks this month.', category: 'consistency', metric: 'weeks_with_3_days', unit: 'weeks', target: 4, difficulty: 'beginner', xp: 120, points: 12 }),
  T({ key: 'four-days-weekly', period: 'month', name: 'Four days, every week', description: 'Be active at least four days in each of four weeks this month. Workouts and tracked cardio both count.', category: 'consistency', metric: 'weeks_with_4_days', unit: 'weeks', target: 4, difficulty: 'intermediate', xp: 180, points: 15 }),
  T({ key: 'month-streak-3', period: 'month', name: 'Three-day streak', description: 'Be active three days in a row at some point this month.', category: 'consistency', metric: 'streak_days', unit: 'days', target: 3, difficulty: 'beginner', xp: 60, points: 8 }),
  T({ key: 'streak-7', period: 'month', name: 'Seven-day streak', description: 'Be active seven days in a row at some point this month. Light walks count as active days.', category: 'consistency', metric: 'streak_days', unit: 'days', target: 7, difficulty: 'intermediate', xp: 120, points: 15 }),
  T({ key: 'month-fullbody', period: 'month', name: 'Six full-body sessions', description: 'Finish six workouts that train at least four different muscle areas with two or more working sets each.', category: 'workouts', metric: 'full_body_workouts', unit: 'sessions', target: 6, difficulty: 'intermediate', xp: 140, points: 15 }),
  T({ key: 'cardio-4', period: 'month', name: 'Four cardio sessions', description: 'Complete four tracked cardio sessions this month.', category: 'cardio', metric: 'cardio_sessions', unit: 'sessions', target: 4, difficulty: 'beginner', xp: 80, points: 10 }),
  T({ key: 'cardio-8', period: 'month', name: 'Eight cardio sessions', description: 'Complete eight tracked cardio sessions this month.', category: 'cardio', metric: 'cardio_sessions', unit: 'sessions', target: 8, difficulty: 'intermediate', xp: 140, points: 15 }),
  T({ key: 'run-20km', period: 'month', name: 'Cover 20 km', description: 'Run, walk, cycle or hike 20 km in total with the cardio tracker (timer or GPS sessions).', category: 'cardio', metric: 'cardio_distance_km', unit: 'km', target: 20, difficulty: 'intermediate', xp: 140, points: 15 }),
  T({ key: 'month-logging-15', period: 'month', name: 'Log meals 15 days', description: 'Log at least two meals on 15 different days this month.', category: 'nutrition', metric: 'nutrition_days', unit: 'days', target: 15, difficulty: 'beginner', xp: 100, points: 10 }),
  T({ key: 'month-protein-15', period: 'month', name: 'Protein on target, 15 days', description: 'Reach 90% of your protein target on 15 days this month, with two or more meals logged each day.', category: 'nutrition', metric: 'protein_days', unit: 'days', target: 15, difficulty: 'intermediate', xp: 150, points: 15, tags: ['needs-nutrition-goal'] }),
  T({ key: 'muscle-sets', period: 'month', name: 'Muscle focus: 50 sets', description: 'Complete 50 working sets for this month\'s focus muscle group.', category: 'muscle', metric: 'muscle_sets', unit: 'sets', target: 50, difficulty: 'intermediate', xp: 120, points: 15, muscleGroups: ['Back', 'Chest', 'Quadriceps', 'Shoulders', 'Glutes', 'Hamstrings'] }),
  T({ key: 'community-month', period: 'month', name: 'Community month: 8 workouts', description: 'A challenge the whole community shares. Finish eight real workouts yourself, and watch the community total grow as everyone who joins adds theirs.', category: 'workouts', metric: 'workouts', unit: 'workouts', target: 8, difficulty: 'beginner', xp: 100, points: 12, tags: ['community'] }),
];

export const TEMPLATE_BY_KEY = new Map(CHALLENGE_TEMPLATES.map((t) => [t.key, t]));

/** Step challenges offered every day, only to people with real step data. */
export const STEP_DAILY_KEYS = ['daily-steps-5k', 'daily-steps-10k'];

/** Which of three daily challenges to offer on a date: one training, one cardio, one nutrition, rotating. */
export function dailyKeys(date: string): string[] {
  const n = Number(date.slice(0, 4)) * 372 + Number(date.slice(5, 7)) * 31 + Number(date.slice(8, 10));
  return [['daily-workout', 'daily-exercises', 'daily-sets'][n % 3], 'daily-cardio', ['daily-meals', 'daily-protein'][n % 2]];
}

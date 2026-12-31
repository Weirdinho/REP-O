/**
 * What Free and Pro include. One list for everyone: the server takes its limits and gate names from here, and the website, the app and
 * the public pricing page show it. Change a limit here (or its environment variable) and both the rule and every comparison change.
 * Rules for this list: only what the server really does today, no plans for the future, and always the actual number or content.
 * `scripts/e2e-entitlements.mjs` signs in as a Free and a Pro member and checks each difference against the running server.
 */
export interface PlanLimits {
  savedPlans: number;
  strengthLifts: number;
  mealIdeas: { free: number; pro: number };
  mealPlanDays: { free: number; pro: number };
  foodPhotosPerDay: { free: number; pro: number };
  recoveryDays: number;
  aiRequestsPerHour: number;
}

export const DEFAULT_PLAN_LIMITS: PlanLimits = {
  savedPlans: 3,
  strengthLifts: 3,
  mealIdeas: { free: 3, pro: 8 },
  mealPlanDays: { free: 3, pro: 14 },
  foodPhotosPerDay: { free: 3, pro: 40 },
  recoveryDays: 7,
  aiRequestsPerHour: 30,
};

/** full = everything; limited = part of it, or up to a number; none = not included. */
export type Access = 'full' | 'limited' | 'none';
export interface PlanSide { access: Access; text: string }
export interface PlanFeature {
  id: PlanFeatureId;
  name: string;
  free: PlanSide;
  pro: PlanSide;
  /** Why it is worth having. Required for every difference: it is what a locked screen shows. */
  why?: string;
}
export interface PlanCategory { id: string; name: string; features: PlanFeature[] }

export type PlanFeatureId =
  | 'workout_logging' | 'saved_plans' | 'workout_generator' | 'exercise_library' | 'pro_exercises' | 'next_targets' | 'stalled_lifts' | 'programmes' | 'cardio' | 'cardio_analytics' | 'mobility'
  | 'coach' | 'coach_training' | 'coach_nutrition' | 'ai_summaries'
  | 'exercise_anatomy' | 'muscle_map' | 'muscle_map_range' | 'muscle_detail' | 'volume_check' | 'muscle_recovery'
  | 'food_log' | 'food_goals' | 'food_photos' | 'meal_ideas' | 'pantry' | 'meal_plan' | 'meal_plan_fill' | 'saved_meals' | 'copy_day' | 'nutrition_trends'
  | 'summaries' | 'records' | 'body' | 'weekly_review' | 'strength_history' | 'advanced_analytics'
  | 'readiness' | 'readiness_detail' | 'recovery_history' | 'today' | 'challenges' | 'custom_challenges' | 'account_data';

const both = (id: PlanFeatureId, name: string, text: string): PlanFeature => ({ id, name, free: { access: 'full', text }, pro: { access: 'full', text } });
const proOnly = (id: PlanFeatureId, name: string, pro: string, why: string, free = 'Not included'): PlanFeature => ({ id, name, free: { access: 'none', text: free }, pro: { access: 'full', text: pro }, why });
const more = (id: PlanFeatureId, name: string, free: string, pro: string, why: string): PlanFeature => ({ id, name, free: { access: 'limited', text: free }, pro: { access: 'full', text: pro }, why });

/** `proExercises`: names of the exercises marked Pro in the library right now (editable in the database, so never hard-coded). */
export function planCategories(l: PlanLimits = DEFAULT_PLAN_LIMITS, proExercises: string[] = []): PlanCategory[] {
  const n = proExercises.length;
  return [
    {
      id: 'training', name: 'Workouts and training', features: [
        both('workout_logging', 'Workout logging and history', 'Unlimited workouts and full history, with rest timer, set types, supersets and circuits'),
        more('saved_plans', 'Saved workout plans', `Up to ${l.savedPlans}, built by you or by REPWISE`, 'Unlimited', 'Keep a full split, a home version and a travel version side by side instead of deleting one to make room.'),
        both('workout_generator', 'Workout generator', 'Workouts built from your level, equipment, time and injuries, with a reason for each exercise'),
        both('exercise_library', 'Exercise library', 'Animated front and side demos, technique cues, common mistakes and alternatives'),
        ...(n ? [more('pro_exercises', 'Pro exercises', `Viewable, but not usable in your workouts: ${proExercises.join(', ')}`, `Add ${n === 1 ? 'it' : n === 2 ? 'both' : `all ${n}`} to your plans and workouts`, 'Use these lifts in your own plans, with the same targets and progress tracking as every other exercise.')] : []),
        both('next_targets', 'Progressive overload targets', 'Next weight, reps and sets for each lift, based on what you logged'),
        proOnly('stalled_lifts', 'Stalled lifts and deload advice', 'Flags lifts that stopped moving, suggests when to go lighter, offers swaps and counts weekly hard sets', 'Know when a lift has stopped improving and what to change, instead of repeating the same weight for weeks.', 'You see the next target only'),
        proOnly('programmes', 'Multi-week programmes', '3 to 12 weeks built on one of your plans, with build-up and lighter weeks', 'Follow a planned build-up with lighter weeks placed for you, rather than the same session every week.'),
        both('cardio', 'Cardio tracking', '12 activities with timer, GPS in the phone app or manual entry, weekly goals and history'),
        proOnly('cardio_analytics', 'Cardio analytics', 'Time and distance by activity, personal bests, pace trend and 4-week change', 'See whether you are getting faster or just going further, from your own sessions.'),
        both('mobility', 'Mobility sessions', 'Guided stretching and mobility sessions with history'),
      ],
    },
    {
      id: 'coach', name: 'AI Coach', features: [
        both('coach', 'AI Coach chat', `Up to ${l.aiRequestsPerHour} AI requests an hour. The limit is the same on both plans`),
        more('coach_training', 'What the coach knows about your training', `Profile, recent workouts, records, next targets and ${l.strengthLifts} lifts`, 'Also muscle balance, top lifts, plateau options, weekly set levels, per-muscle readiness and your weekly review', 'Answers can point at the muscle you are neglecting or the lift that stalled, because the coach can see it.'),
        proOnly('coach_nutrition', 'Coach reads your food log', 'Uses your logged calories, macros and goals in its answers', 'Ask “am I eating enough to grow?” and get an answer from what you really ate.', 'General nutrition advice only. The coach never sees your food log'),
        proOnly('ai_summaries', 'AI explanations', 'Your targets and weekly review in plain language, using only your own numbers', 'Read what your week means in a few sentences instead of working it out from the figures.', 'You see the same figures without the AI wording'),
      ],
    },
    {
      id: 'muscles', name: 'Muscle analytics', features: [
        both('exercise_anatomy', 'Muscles worked by each exercise', 'Front and back body view with primary, supporting and stabilising muscles'),
        both('muscle_map', 'Training volume body map', 'Sets per muscle for the last week or month'),
        proOnly('muscle_map_range', 'Body map for any dates', 'Any range up to a year', 'Compare a training block with the one before it, not only this week or month.', 'Week and month only'),
        proOnly('muscle_detail', 'Detail for each muscle', 'Weekly trend, how often you train it, direct and indirect sets, top exercises and past sessions', 'Find out which exercises really build a muscle and how its volume has changed.', 'You see the total for the week or month'),
        more('volume_check', 'Weekly set levels', 'Average weekly sets and level for each muscle', 'Also which muscles need more or less, 12 weeks of change and exercises to add', 'See what is missing from your week and add an exercise that fixes it.'),
        proOnly('muscle_recovery', 'Muscle recovery map', 'When each muscle is likely ready to train again', 'Pick today’s session around what has recovered.'),
      ],
    },
    {
      id: 'nutrition', name: 'Nutrition', features: [
        both('food_log', 'Food and water tracking', 'Unlimited, with Nigerian, West African and international foods and your own custom foods'),
        both('food_goals', 'Calorie and macro goals', 'Targets from your body and goal, daily progress, and suggested changes from your weight trend'),
        more('food_photos', 'Meal and food-label photos', `${l.foodPhotosPerDay.free} a day`, `${l.foodPhotosPerDay.pro} a day`, 'Photograph every meal of the day instead of choosing which ones to type in.'),
        more('meal_ideas', 'Meal ideas', `${l.mealIdeas.free} at a time, fitted to what you have left today`, `${l.mealIdeas.pro} at a time, fitted to what you have left today`, 'More choices that fit your remaining calories and macros.'),
        proOnly('pantry', 'Pantry matching', 'Ideas that use what is in your kitchen come first', 'Cook with what you already have at home.'),
        more('meal_plan', 'Meal plan', `${l.mealPlanDays.free} days ahead`, `${l.mealPlanDays.pro} days ahead`, 'Plan a full shop and the week after it, not only the next few days.'),
        proOnly('meal_plan_fill', 'Fill a day and shopping list', 'Fills empty meals to match your goals, and lists what to cook or buy', 'Get a day that meets your targets in one tap, with one list to shop from.'),
        proOnly('saved_meals', 'Saved meals', 'Save up to 60 meals as templates and log each one again in one tap', 'Log a breakfast you eat every day in one tap instead of food by food.'),
        proOnly('copy_day', 'Copy meals and days', 'Repeat an earlier meal or a whole day in one tap', 'If today looks like yesterday, your log is done in one tap.'),
        both('nutrition_trends', 'Nutrition trends', 'Calories and macros over 7, 30 or 90 days, next to your weight and workouts'),
      ],
    },
    {
      id: 'progress', name: 'Progress and reports', features: [
        both('summaries', 'Weekly and monthly summaries', 'Workouts, sets, volume, consistency and a training calendar'),
        both('records', 'Personal records', 'Found automatically for every exercise'),
        both('body', 'Body weight and measurements', 'Unlimited entries with charts and a goal weight'),
        both('weekly_review', 'Weekly review', 'What went well and what to do next, every week'),
        more('strength_history', 'Strength progress', `Your ${l.strengthLifts} most trained lifts, with the change over time`, 'Every lift, with its full history, next milestone and what to try on a plateau', 'Follow every lift you train, and spot a plateau early enough to act on it.'),
        proOnly('advanced_analytics', 'Advanced charts and monthly report', 'Muscle distribution, progression chart for each exercise and a monthly report with what to focus on', 'See where your work goes, how each exercise has moved, and what deserves attention next month.'),
      ],
    },
    {
      id: 'more', name: 'Recovery, community and your account', features: [
        both('readiness', 'Readiness check-in', 'Daily check-in with guidance on how hard to train'),
        proOnly('readiness_detail', 'Readiness for each muscle', 'Load and days since training for each muscle, and which to train today', 'Go from “take it easy” to knowing which muscles are fine to train hard.', 'Overall guidance only'),
        more('recovery_history', 'Recovery history', `Last ${l.recoveryDays} days`, 'Last 28 days and 12 weeks of training, tiredness and sleep trends', 'Notice a slow build-up of tiredness that a single week does not show.'),
        both('today', 'Today screen', 'Choose which cards you see and in what order'),
        both('challenges', 'Challenges, duels, badges and leaderboard', 'Join official, public and invited challenges'),
        proOnly('custom_challenges', 'Host your own challenge', 'Your goal and dates, with a private invite code', 'Set up a challenge for your gym partners or family.', 'You can join challenges, not create them'),
        both('account_data', 'Your data', 'Use it on phone and web, train offline, and download or delete everything at any time'),
      ],
    },
  ];
}

export const isDifferent = (f: PlanFeature): boolean => f.free.access !== f.pro.access || f.free.text !== f.pro.text;

export function findPlanFeature(id: string, l?: PlanLimits, proExercises: string[] = ['']): { feature: PlanFeature; category: PlanCategory } | null {
  for (const category of planCategories(l, proExercises)) {
    const feature = category.features.find((f) => f.id === id);
    if (feature) return { feature, category };
  }
  return null;
}

export const planFeatureName = (id: PlanFeatureId): string => findPlanFeature(id)?.feature.name ?? id;

/** Keys the API lists under `proLocked`, and the comparison row each belongs to. */
export const LOCKED_KEY_FEATURE: Record<string, PlanFeatureId> = {
  stalled_lifts: 'stalled_lifts', deload_advice: 'stalled_lifts', substitutions: 'stalled_lifts', weekly_hard_sets: 'stalled_lifts', ai_explanation: 'ai_summaries',
  per_muscle_breakdown: 'readiness_detail', suggested_muscles: 'readiness_detail', history: 'recovery_history',
  volume_flags: 'volume_check', muscle_trends: 'volume_check', exercise_ideas: 'volume_check', strength_history: 'strength_history', plateaus: 'strength_history', milestones: 'strength_history',
  muscle_recovery: 'muscle_recovery', weekly_trends: 'recovery_history',
  custom_range: 'muscle_map_range', muscle_detail: 'muscle_detail', weekly_trend: 'muscle_detail', top_exercises: 'muscle_detail', recent_sessions: 'muscle_detail', frequency: 'muscle_detail',
  two_week_plan: 'meal_plan', fill_day: 'meal_plan_fill', shopping_list: 'meal_plan_fill', saved_meals: 'saved_meals',
};

export const PLAN_TAGLINE = {
  free: 'Everything you need to train, eat and track, with no time limit.',
  pro: 'Shows what to change: deeper analysis, a coach that knows your food, and no plan limits.',
} as const;

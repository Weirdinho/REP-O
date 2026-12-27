import type { BadgeDefinition, BadgeRarity } from '../types/engagement.ts';

const POINTS: Record<BadgeRarity, number> = { common: 5, uncommon: 10, rare: 25, epic: 50, legendary: 100 };
const b = (
  id: string,
  name: string,
  description: string,
  requirement: string,
  icon: string,
  rarity: BadgeRarity,
  category: BadgeDefinition['category'],
  stat: BadgeDefinition['stat'],
  target: number,
): BadgeDefinition => ({ id, name, description, requirement, icon, rarity, category, stat, target, points: POINTS[rarity] });

/** Definitions live in code so they are versioned with the rules that unlock them. Icons are lucide-react names. */
export const BADGES: BadgeDefinition[] = [
  b('first-workout', 'First Workout', 'You logged your first real session. Everything starts here.', 'Complete 1 workout', 'Flag', 'common', 'workouts', 'workouts', 1),
  b('workouts-10', '10 Workouts', 'Ten sessions in the books.', 'Complete 10 workouts', 'Dumbbell', 'uncommon', 'workouts', 'workouts', 10),
  b('workouts-50', '50 Workouts', 'Fifty sessions: training is a habit now.', 'Complete 50 workouts', 'Medal', 'rare', 'workouts', 'workouts', 50),
  b('workouts-100', '100 Workouts', 'A hundred sessions. Few people get here.', 'Complete 100 workouts', 'Trophy', 'epic', 'workouts', 'workouts', 100),
  b('streak-7', '7-Day Streak', 'A full week of showing up.', 'Be active (workout or verified cardio) 7 days in a row', 'Flame', 'uncommon', 'consistency', 'streakDays', 7),
  b('streak-30', '30-Day Streak', 'Thirty days in a row. That is discipline.', 'Be active 30 days in a row', 'Flame', 'legendary', 'consistency', 'streakDays', 30),
  b('first-pr', 'First Personal Record', 'You lifted more than ever before.', 'Set 1 personal record', 'TrendingUp', 'common', 'strength', 'prs', 1),
  b('strength-50t', 'Strength Milestone', 'Fifty tonnes moved across all your sets.', 'Lift 50,000 kg in total (warm-ups excluded)', 'Weight', 'rare', 'strength', 'liftedKg', 50_000),
  b('strength-250t', 'Heavy Hauler', 'A quarter of a million kilograms moved.', 'Lift 250,000 kg in total', 'Weight', 'epic', 'strength', 'liftedKg', 250_000),
  b('first-cardio', 'First Cardio Session', 'Your first timed or tracked cardio session.', 'Complete 1 verified cardio session', 'Activity', 'common', 'cardio', 'cardioSessions', 1),
  b('cardio-50km', 'Cardio Milestone', 'Fifty kilometres of tracked cardio.', 'Cover 50 km in verified cardio sessions', 'Route', 'uncommon', 'cardio', 'cardioKm', 50),
  b('cardio-250km', 'Road Warrior', 'Two hundred and fifty kilometres on the clock.', 'Cover 250 km in verified cardio sessions', 'Route', 'epic', 'cardio', 'cardioKm', 250),
  b('challenge-first', 'Challenge Accepted', 'You finished your first challenge.', 'Complete 1 challenge', 'Target', 'common', 'challenges', 'challengesCompleted', 1),
  b('challenge-champion', 'Challenge Champion', 'Three challenges completed.', 'Complete 3 challenges', 'Crown', 'rare', 'challenges', 'challengesCompleted', 3),
  b('consistency-award', 'Consistency Award', 'Four days a week, four weeks running.', 'Be active 4+ days in each of 4 consecutive weeks', 'CalendarCheck', 'rare', 'consistency', 'fourDayWeekStreak', 4),
  b('early-riser', 'Early Riser', 'Five workouts that started before 7 am.', 'Start 5 workouts before 7:00 (your timezone)', 'Sunrise', 'uncommon', 'habits', 'earlyWorkouts', 5),
];
export const BADGE_BY_ID = new Map(BADGES.map((x) => [x.id, x]));

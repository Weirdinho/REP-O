import type { BadgeCategory, BadgeDefinition, BadgeRarity } from '../types/engagement.ts';
import { BADGE_XP } from '../utils/xp.ts';
import { SEASONAL_EVENTS } from './seasonalEvents.ts';

const POINTS: Record<BadgeRarity, number> = { common: 5, uncommon: 10, rare: 25, epic: 50, legendary: 100 };

const make = (d: Omit<BadgeDefinition, 'points' | 'xp'>): BadgeDefinition => ({ ...d, points: POINTS[d.rarity], xp: BADGE_XP[d.rarity] });

type Tier = [id: string, name: string, target: number, rarity: BadgeRarity, description: string];

/** One tiered ladder: same stat, rising targets. `req` builds the plain-language requirement from a target. */
function ladder(family: string, familyName: string, category: BadgeCategory, icon: string, stat: string, req: (n: number) => string, tiers: Tier[]): BadgeDefinition[] {
  return tiers.map(([id, name, target, rarity, description], i) =>
    make({ id, name, description, requirement: req(target), icon, rarity, category, stat, target, family, familyName, tier: i + 1 }),
  );
}
const single = (id: string, name: string, description: string, requirement: string, icon: string, rarity: BadgeRarity, category: BadgeCategory, stat: string, target: number): BadgeDefinition =>
  make({ id, name, description, requirement, icon, rarity, category, stat, target });

const n0 = (n: number) => n.toLocaleString('en-US');

/**
 * Definitions live in code so they are versioned with the rules that unlock them. Every badge names a stat the server
 * actually measures (see badgeStats in utils/engagement.ts) and a numeric target; nothing is awarded on trust.
 * Existing ids are kept so badges people already earned stay earned.
 */
export const BADGES: BadgeDefinition[] = [
  // ---- CONSISTENCY ----
  ...ladder('workouts', 'Workout Consistency', 'consistency', 'flag', 'workouts', (n) => `Complete ${n0(n)} workout${n === 1 ? '' : 's'}`, [
    ['first-workout', 'First Session', 1, 'common', 'You logged your first real session. Everything starts here.'],
    ['workouts-10', 'Getting Started', 10, 'uncommon', 'Ten sessions in the books.'],
    ['workouts-25', 'Consistent', 25, 'uncommon', 'Twenty-five sessions: showing up is becoming normal.'],
    ['workouts-50', 'Dedicated', 50, 'rare', 'Fifty sessions: training is a habit now.'],
    ['workouts-100', 'Unstoppable', 100, 'epic', 'A hundred sessions. Few people get here.'],
    ['workouts-250', 'Iron Lifer', 250, 'legendary', 'Two hundred and fifty sessions. This is who you are now.'],
  ]),
  ...ladder('streak', 'Active Streak', 'consistency', 'flame', 'streakDays', (n) => `Be active (workout or verified cardio) ${n} days in a row`, [
    ['streak-3', '3-Day Streak', 3, 'common', 'Three days running.'],
    ['streak-7', '7-Day Streak', 7, 'uncommon', 'A full week of showing up.'],
    ['streak-14', 'Fortnight Strong', 14, 'rare', 'Two weeks without a gap.'],
    ['streak-30', '30-Day Streak', 30, 'epic', 'Thirty days in a row. That is discipline.'],
  ]),
  ...ladder('habit', 'Weekly Habit', 'consistency', 'calendar', 'weekStreak3', (n) => `Be active 3+ days in each of ${n} consecutive weeks`, [
    ['habit-4', 'Habit Forming', 4, 'uncommon', 'Four weeks of steady training.'],
    ['habit-8', 'Locked In', 8, 'rare', 'Eight weeks in a row, rest days and all.'],
    ['habit-12', 'Unbreakable Habit', 12, 'epic', 'A full quarter of consistent weeks.'],
    ['habit-26', 'Half-Year Habit', 26, 'legendary', 'Twenty-six consecutive weeks. A real lifestyle.'],
  ]),
  single('consistency-award', 'Consistency Award', 'Four days a week, four weeks running.', 'Be active 4+ days in each of 4 consecutive weeks', 'calendar', 'rare', 'consistency', 'fourDayWeekStreak', 4),
  single('comeback', 'Comeback', 'You took a break and came back. That takes more than starting out.', 'Be active 3 days within a week after 14+ days away', 'comeback', 'uncommon', 'consistency', 'comebacks', 1),

  // ---- STRENGTH ----
  ...ladder('prs', 'Personal Records', 'strength', 'trend', 'prs', (n) => `Set ${n0(n)} personal record${n === 1 ? '' : 's'}`, [
    ['first-pr', 'First PR', 1, 'common', 'You lifted more than ever before.'],
    ['prs-5', 'Strength Builder', 5, 'uncommon', 'Five personal records and climbing.'],
    ['prs-25', 'Strength Milestone', 25, 'rare', 'Twenty-five new bests.'],
    ['prs-100', 'Record Breaker', 100, 'epic', 'One hundred personal records.'],
  ]),
  ...ladder('heavy', 'Heavy Session', 'strength', 'kettlebell', 'bestSessionKg', (n) => `Lift ${n0(n)} kg in a single session (warm-ups excluded)`, [
    ['heavy-5t', 'Heavy Lifter', 5_000, 'uncommon', 'Five tonnes moved in one session.'],
    ['heavy-10t', 'Heavy Hitter', 10_000, 'rare', 'Ten tonnes in a single session.'],
  ]),
  single('pr-hunter', 'Personal Best Hunter', 'New bests in five different sessions.', 'Set a personal record in 5 different sessions', 'target', 'rare', 'strength', 'prSessions', 5),

  // ---- VOLUME ----
  ...ladder('volume', 'Training Volume', 'volume', 'dumbbell', 'liftedKg', (n) => `Lift ${n0(n)} kg in total (warm-ups excluded)`, [
    ['volume-10t', 'Volume Rookie', 10_000, 'common', 'Ten tonnes moved across all your sets.'],
    ['strength-50t', 'Iron Collector', 50_000, 'uncommon', 'Fifty tonnes moved across all your sets.'],
    ['volume-100t', 'Hundred Tonner', 100_000, 'rare', 'A hundred thousand kilograms.'],
    ['strength-250t', 'Heavy Hauler', 250_000, 'epic', 'A quarter of a million kilograms moved.'],
    ['volume-500t', 'Volume Legend', 500_000, 'legendary', 'Half a million kilograms lifted.'],
  ]),

  // ---- ENDURANCE ----
  ...ladder('cardio-sessions', 'Cardio Sessions', 'endurance', 'pulse', 'cardioSessions', (n) => `Complete ${n} verified cardio session${n === 1 ? '' : 's'}`, [
    ['first-cardio', 'Cardio Starter', 1, 'common', 'Your first timed or tracked cardio session.'],
    ['cardio-10', 'Cardio Regular', 10, 'uncommon', 'Ten tracked sessions.'],
    ['cardio-50', 'Cardio Devotee', 50, 'rare', 'Fifty tracked sessions.'],
  ]),
  ...ladder('cardio-km', 'Distance', 'endurance', 'route', 'cardioKm', (n) => `Cover ${n} km in verified cardio sessions`, [
    ['cardio-25km', 'Warm Legs', 25, 'common', 'Twenty-five kilometres of tracked cardio.'],
    ['cardio-50km', 'Distance Builder', 50, 'uncommon', 'Fifty kilometres of tracked cardio.'],
    ['cardio-100km', 'Century Mover', 100, 'rare', 'A hundred kilometres on the clock.'],
    ['cardio-250km', 'Endurance Machine', 250, 'epic', 'Two hundred and fifty kilometres.'],
    ['cardio-500km', 'Road Warrior', 500, 'legendary', 'Five hundred kilometres under your own power.'],
  ]),
  ...ladder('cardio-min', 'Time Moving', 'endurance', 'bolt', 'cardioMinutes', (n) => `Log ${n0(n)} minutes of verified cardio`, [
    ['cardio-600min', 'Ten Hours Moving', 600, 'uncommon', 'Ten hours of tracked cardio.'],
    ['cardio-3000min', 'Stamina Engine', 3_000, 'rare', 'Fifty hours of tracked cardio.'],
  ]),

  // ---- MUSCLE DEVELOPMENT ----
  ...([
    ['chest', 'Chest', 'chestSets', 'chest', 'Chest Builder', 'Chest Champion'],
    ['back', 'Back', 'backSets', 'back', 'Back Specialist', 'Back Champion'],
    ['legs', 'Legs', 'legSets', 'legs', 'Leg Day Regular', 'Leg Day Champion'],
    ['shoulders', 'Shoulders', 'shoulderSets', 'shoulders', 'Shoulder Specialist', 'Shoulder Champion'],
    ['arms', 'Arms', 'armSets', 'arm', 'Arm Architect', 'Arm Champion'],
    ['core', 'Core', 'coreSets', 'core', 'Core Foundation', 'Core Champion'],
  ] as const).flatMap(([key, label, stat, icon, n1, n2]) =>
    ladder(`muscle-${key}`, `${label} Development`, 'muscle', icon, stat, (n) => `Complete ${n} working sets for ${label.toLowerCase()}`, [
      [`muscle-${key}-100`, n1, 100, 'uncommon', `A hundred working sets for ${label.toLowerCase()}.`],
      [`muscle-${key}-500`, n2, 500, 'epic', `Five hundred working sets for ${label.toLowerCase()}.`],
    ]),
  ),
  single('balanced-builder', 'Balanced Builder', 'You trained every major area, not just your favourites.', 'Complete 25+ working sets in each of 6 areas (chest, back, legs, shoulders, arms, core)', 'balance', 'rare', 'muscle', 'balancedGroups', 6),

  // ---- NUTRITION ----
  ...ladder('nutrition-days', 'Food Logging', 'nutrition', 'apple', 'nutritionDays', (n) => `Log at least two meals on ${n} different days`, [
    ['nutrition-3', 'Nutrition Beginner', 3, 'common', 'You started tracking what you eat.'],
    ['nutrition-14', 'Logging Habit', 14, 'uncommon', 'Two weeks of food logging.'],
    ['nutrition-60', 'Nutrition Regular', 60, 'rare', 'Sixty days of logged meals.'],
    ['nutrition-150', 'Nutrition Pro', 150, 'epic', 'A hundred and fifty days of logged meals.'],
  ]),
  ...ladder('protein', 'Protein Consistency', 'nutrition', 'leaf', 'proteinDays', (n) => `Reach 90% of your protein target on ${n} days (2+ meals logged)`, [
    ['protein-7', 'Protein Consistency', 7, 'uncommon', 'Seven days at your protein target.'],
    ['protein-30', 'Protein Pro', 30, 'rare', 'Thirty days at your protein target.'],
    ['protein-100', 'Protein Legend', 100, 'epic', 'A hundred days at your protein target.'],
  ]),
  ...ladder('macros', 'Macro Mastery', 'nutrition', 'target', 'macroDays', (n) => `Land calories, protein, carbs and fat within 15% of target on ${n} days (3+ meals logged)`, [
    ['macro-10', 'Macro Master', 10, 'rare', 'Ten days with every macro on target.'],
    ['macro-30', 'Macro Grandmaster', 30, 'epic', 'Thirty days with every macro on target.'],
  ]),

  // ---- MOBILITY (only timed, server-verified sessions count) ----
  ...ladder('mobility-sessions', 'Mobility Sessions', 'mobility', 'leaf', 'mobilitySessions', (n) => `Complete ${n} timed mobility session${n === 1 ? '' : 's'} (5+ minutes each)`, [
    ['mobility-1', 'First Stretch', 1, 'common', 'You finished a timed mobility session.'],
    ['mobility-10', 'Loosening Up', 10, 'uncommon', 'Ten timed mobility sessions.'],
    ['mobility-40', 'Supple Habit', 40, 'rare', 'Forty timed mobility sessions.'],
    ['mobility-100', 'Mobility Devotee', 100, 'epic', 'A hundred timed mobility sessions.'],
  ]),
  ...ladder('mobility-streak', 'Mobility Streak', 'mobility', 'flame', 'mobilityStreakDays', (n) => `Do timed mobility on ${n} days in a row`, [
    ['mobility-streak-3', 'Three-Day Flow', 3, 'common', 'Mobility three days running.'],
    ['mobility-streak-7', 'Weekly Flow', 7, 'rare', 'Mobility seven days running.'],
    ['mobility-streak-21', 'Flexible Habit', 21, 'epic', 'Mobility twenty-one days running.'],
  ]),

  // ---- STEPS (platform-verified steps counted after connecting) ----
  ...ladder('steps-total', 'Step Total', 'steps', 'mountain', 'stepsTotal', (n) => `Walk ${n0(n)} steps in total, counted by Apple Health or Health Connect after you connect`, [
    ['steps-50k', 'First 50K Steps', 50000, 'common', 'Fifty thousand verified steps.'],
    ['steps-250k', 'Quarter Million', 250000, 'uncommon', 'A quarter of a million verified steps.'],
    ['steps-1m', 'Million Stepper', 1000000, 'rare', 'One million verified steps.'],
    ['steps-5m', 'Long Haul Walker', 5000000, 'epic', 'Five million verified steps.'],
  ]),
  ...ladder('steps-day', 'Big Walking Day', 'steps', 'flame', 'stepsBestDay', (n) => `Walk ${n0(n)} steps in a single day (counted by your phone's health platform)`, [
    ['steps-day-10k', '10K Day', 10000, 'uncommon', 'Ten thousand steps in one day.'],
    ['steps-day-20k', '20K Day', 20000, 'epic', 'Twenty thousand steps in one day.'],
  ]),
  ...ladder('steps-streak', 'Step Goal Streak', 'steps', 'target', 'stepGoalStreak', (n) => `Meet your own daily step goal ${n} days in a row`, [
    ['steps-streak-3', 'Goal Getter', 3, 'common', 'Your step goal three days running.'],
    ['steps-streak-7', 'Goal Week', 7, 'rare', 'Your step goal seven days running.'],
    ['steps-streak-30', 'Goal Month', 30, 'epic', 'Your step goal thirty days running.'],
  ]),

  // ---- PROGRESS ----
  single('first-week', 'First Week Completed', 'A full week of real training.', 'Be active on 3+ days in one calendar week', 'calendar', 'common', 'progress', 'strongWeeks', 1),
  ...ladder('months', 'Strong Months', 'progress', 'mountain', 'strongMonths', (n) => `Be active on 8+ days in each of ${n} calendar month${n === 1 ? '' : 's'}`, [
    ['month-1', 'First Month Completed', 1, 'uncommon', 'A whole month of steady training.'],
    ['month-3', 'Quarter Strong', 3, 'rare', 'Three strong months.'],
    ['month-6', 'Half-Year Strong', 6, 'epic', 'Six strong months.'],
    ['month-12', 'Year of Strength', 12, 'legendary', 'Twelve strong months.'],
  ]),
  ...ladder('early', 'Early Riser', 'progress', 'sunrise', 'earlyWorkouts', (n) => `Start ${n} workouts before 7:00 (your timezone)`, [
    ['early-riser', 'Early Riser', 5, 'uncommon', 'Five workouts that started before 7 am.'],
    ['early-25', 'Dawn Patrol', 25, 'rare', 'Twenty-five workouts before 7 am.'],
  ]),
  ...ladder('level', 'Player Level', 'progress', 'level', 'level', (n) => `Reach level ${n}`, [
    ['level-5', 'Level 5', 5, 'uncommon', 'XP from real training added up to level 5.'],
    ['level-10', 'Level 10', 10, 'rare', 'Level 10 reached.'],
    ['level-20', 'Level 20', 20, 'epic', 'Level 20 reached.'],
    ['level-35', 'Level 35', 35, 'legendary', 'Level 35 reached.'],
  ]),

  // ---- COMMUNITY ----
  single('challenge-join', 'Challenge Participant', 'You joined your first challenge.', 'Join 1 challenge', 'users', 'common', 'community', 'challengesJoined', 1),
  ...ladder('challenges', 'Challenges Completed', 'community', 'target', 'challengesCompleted', (n) => `Complete ${n} challenge${n === 1 ? '' : 's'}`, [
    ['challenge-first', 'Challenge Accepted', 1, 'common', 'You finished your first challenge.'],
    ['challenge-champion', 'Challenge Champion', 3, 'rare', 'Three challenges completed.'],
    ['challenge-10', 'Community Champion', 10, 'epic', 'Ten challenges completed.'],
    ['challenge-25', 'Challenge Legend', 25, 'legendary', 'Twenty-five challenges completed.'],
  ]),
  single('team-player', 'Team Player', 'You took part in a challenge someone else hosted.', 'Join a challenge hosted by another member', 'users', 'uncommon', 'community', 'socialChallenges', 1),
  single('team-captain', 'Team Captain', 'You hosted a challenge and three people joined you.', 'Host a challenge that 3 other members join', 'crown', 'rare', 'community', 'hostedGuests', 3),
  single('squad', 'Squad', 'You follow three friends on the leaderboard.', 'Add 3 friends', 'heart', 'common', 'community', 'friends', 3),

  // ---- SPECIAL EVENTS (limited edition) ----
  ...SEASONAL_EVENTS.map((e) =>
    make({
      id: `event-${e.id}`,
      name: e.name,
      description: `Limited edition. ${e.tag} event badge, only available between ${e.start} and ${e.end}.`,
      requirement: `Be active on ${e.target} days between ${e.start} and ${e.end}`,
      icon: e.glyph,
      rarity: e.id.startsWith('ramadan') ? 'epic' : e.id.startsWith('summer') ? 'rare' : 'rare',
      category: 'special',
      stat: `event:${e.id}`,
      target: e.target,
      limited: { start: e.start, end: e.end, label: e.tag },
    }),
  ),
];

export const BADGE_BY_ID = new Map(BADGES.map((x) => [x.id, x]));

export const BADGE_CATEGORIES: Array<{ id: BadgeCategory; label: string; blurb: string }> = [
  { id: 'consistency', label: 'Consistency', blurb: 'Showing up, week after week.' },
  { id: 'strength', label: 'Strength', blurb: 'Personal records and heavy sessions.' },
  { id: 'volume', label: 'Training volume', blurb: 'Total weight moved over time.' },
  { id: 'endurance', label: 'Endurance', blurb: 'Distance and time on your feet.' },
  { id: 'muscle', label: 'Muscle development', blurb: 'Working sets by muscle area.' },
  { id: 'nutrition', label: 'Nutrition', blurb: 'Logging and hitting your targets.' },
  { id: 'mobility', label: 'Mobility', blurb: 'Timed stretching and recovery sessions.' },
  { id: 'steps', label: 'Steps', blurb: 'Walking, verified by your phone.' },
  { id: 'progress', label: 'Progress', blurb: 'Milestones and levels.' },
  { id: 'community', label: 'Community', blurb: 'Challenges and friends.' },
  { id: 'special', label: 'Special events', blurb: 'Limited-edition seasonal badges.' },
];

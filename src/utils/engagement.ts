import { BADGES } from '../data/badges.ts';
import type { BadgeStat, Challenge, ChallengeCategory, ChallengeMetric } from '../types/engagement.ts';
import { addDays, dayDiff, inRange, localParts, monthEndYmd, monthStartYmd, weekStartYmd } from './tz.ts';

// ---------- INPUT SHAPES (what the server loads) ----------
export interface SessionLite {
  completedAt: string | Date;
  durationSec: number;
  totalSets: number;
  totalReps: number;
  totalVolumeKg: number;
  prCount: number;
  exercises: Array<{ muscleGroup?: string; sets: Array<{ completed: boolean; type?: string; reps: number }> }>;
}
export interface CardioLite {
  startedAt: string | Date;
  date: string;
  durationSec: number;
  distanceKm?: number;
  verified: boolean;
}

/** A workout only counts toward challenges, badges and leaderboards when it is a real session. */
export const MIN_WORKOUT_SEC = 300;
export const MIN_WORKOUT_SETS = 3;
export const isQualifyingWorkout = (s: Pick<SessionLite, 'durationSec' | 'totalSets'>): boolean =>
  s.durationSec >= MIN_WORKOUT_SEC && s.totalSets >= MIN_WORKOUT_SETS;

export interface ActivityIndex {
  /** Local dates (YYYY-MM-DD) with a qualifying workout or verified cardio session. */
  days: Set<string>;
  workouts: Array<{ date: string; session: SessionLite }>;
  cardio: CardioLite[];
}

export function indexActivity(sessions: SessionLite[], cardio: CardioLite[], tz: string): ActivityIndex {
  const workouts = sessions.filter(isQualifyingWorkout).map((session) => ({ date: localParts(session.completedAt, tz).date, session }));
  const verified = cardio.filter((c) => c.verified);
  const days = new Set<string>([...workouts.map((w) => w.date), ...verified.map((c) => c.date)]);
  return { days, workouts, cardio: verified };
}

export function longestStreak(days: Iterable<string>, from?: string, to?: string): number {
  const list = [...new Set(days)].filter((d) => (!from || d >= from) && (!to || d <= to)).sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of list) {
    run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export function weeksWithDays(days: Iterable<string>, min: number, from?: string, to?: string): string[] {
  const perWeek = new Map<string, number>();
  for (const d of new Set(days)) {
    if ((from && d < from) || (to && d > to)) continue;
    const w = weekStartYmd(d);
    perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
  }
  return [...perWeek.entries()].filter(([, n]) => n >= min).map(([w]) => w).sort();
}

function longestConsecutiveWeeks(weekStarts: string[]): number {
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const w of weekStarts) {
    run = prev && dayDiff(prev, w) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }
  return best;
}

// ---------- CHALLENGE PROGRESS ----------
export interface ChallengeWindow {
  metric: ChallengeMetric;
  muscleGroup?: string;
  startDate: string;
  endDate: string;
}

/** Progress from verified activity inside the challenge window, counting only activity on or after `since` (the join date). */
export function challengeProgress(c: ChallengeWindow, idx: ActivityIndex, since: string): number {
  const from = since > c.startDate ? since : c.startDate;
  const to = c.endDate;
  const ws = idx.workouts.filter((w) => inRange(w.date, from, to));
  const cs = idx.cardio.filter((x) => inRange(x.date, from, to));
  const dayList = [...idx.days].filter((d) => inRange(d, from, to));
  switch (c.metric) {
    case 'workouts':
      return ws.length;
    case 'active_days':
      return dayList.length;
    case 'streak_days':
      return longestStreak(dayList);
    case 'weeks_with_4_days':
      return weeksWithDays(dayList, 4).length;
    case 'cardio_sessions':
      return cs.length;
    case 'cardio_distance_km':
      return Math.round(cs.reduce((s, x) => s + (x.distanceKm ?? 0), 0) * 100) / 100;
    case 'cardio_minutes':
      return Math.round(cs.reduce((s, x) => s + x.durationSec / 60, 0));
    case 'total_reps':
      return ws.reduce((s, w) => s + w.session.totalReps, 0);
    case 'muscle_sets':
      return ws.reduce(
        (s, w) =>
          s +
          w.session.exercises
            .filter((e) => e.muscleGroup === c.muscleGroup)
            .reduce((n, e) => n + e.sets.filter((x) => x.completed && (x.type ?? 'normal') !== 'warmup').length, 0),
        0,
      );
    default:
      return 0;
  }
}

export function challengeStatus(c: { startDate: string; endDate: string }, today: string): 'upcoming' | 'active' | 'ended' {
  return today < c.startDate ? 'upcoming' : today > c.endDate ? 'ended' : 'active';
}

// ---------- OFFICIAL CHALLENGES ----------
export interface OfficialTemplate {
  key: string;
  period: 'week' | 'month';
  name: string;
  description: string;
  category: ChallengeCategory;
  metric: ChallengeMetric;
  unit: string;
  target: number;
  points: number;
  /** Rotates by month for muscle challenges. */
  muscleGroups?: string[];
}

export const OFFICIAL_TEMPLATES: OfficialTemplate[] = [
  { key: 'workouts-12', period: 'month', name: '12 workouts this month', description: 'Finish 12 real workouts (5 minutes and 3 working sets or more) before the month ends.', category: 'workouts', metric: 'workouts', unit: 'workouts', target: 12, points: 15 },
  { key: 'four-days-weekly', period: 'month', name: 'Four days, every week', description: 'Be active at least four days in each of four weeks this month. Workouts and tracked cardio both count.', category: 'consistency', metric: 'weeks_with_4_days', unit: 'weeks', target: 4, points: 15 },
  { key: 'streak-7', period: 'month', name: 'Seven-day streak', description: 'Be active seven days in a row at some point this month.', category: 'consistency', metric: 'streak_days', unit: 'days', target: 7, points: 15 },
  { key: 'run-20km', period: 'month', name: 'Cover 20 km', description: 'Run, walk, cycle or hike 20 km in total with the cardio tracker (timer or GPS sessions).', category: 'cardio', metric: 'cardio_distance_km', unit: 'km', target: 20, points: 15 },
  { key: 'cardio-8', period: 'month', name: 'Eight cardio sessions', description: 'Complete eight tracked cardio sessions this month.', category: 'cardio', metric: 'cardio_sessions', unit: 'sessions', target: 8, points: 15 },
  { key: 'reps-500', period: 'week', name: '500 reps this week', description: 'Complete 500 working reps across your workouts this week.', category: 'strength', metric: 'total_reps', unit: 'reps', target: 500, points: 15 },
  { key: 'week-active-4', period: 'week', name: 'Four active days', description: 'Be active on four different days this week.', category: 'consistency', metric: 'active_days', unit: 'days', target: 4, points: 15 },
  { key: 'muscle-sets', period: 'month', name: 'Muscle focus: 50 sets', description: 'Complete 50 working sets for this month\'s focus muscle group.', category: 'muscle', metric: 'muscle_sets', unit: 'sets', target: 50, points: 15, muscleGroups: ['Back', 'Chest', 'Quadriceps', 'Shoulders', 'Glutes', 'Hamstrings'] },
];

export interface OfficialInstance {
  slug: string;
  name: string;
  description: string;
  category: ChallengeCategory;
  metric: ChallengeMetric;
  unit: string;
  target: number;
  points: number;
  muscleGroup?: string;
  startDate: string;
  endDate: string;
}

export function officialInstances(today: string): OfficialInstance[] {
  const monthStart = monthStartYmd(today);
  const monthEnd = monthEndYmd(today);
  const wk = weekStartYmd(today);
  const monthIndex = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7));
  return OFFICIAL_TEMPLATES.map((t) => {
    const month = t.period === 'month';
    const muscleGroup = t.muscleGroups ? t.muscleGroups[monthIndex % t.muscleGroups.length] : undefined;
    return {
      slug: `official:${t.key}:${month ? monthStart.slice(0, 7) : wk}`,
      name: muscleGroup ? `${muscleGroup} focus: ${t.target} sets` : t.name,
      description: muscleGroup ? `Complete ${t.target} working sets for ${muscleGroup.toLowerCase()} this month.` : t.description,
      category: t.category,
      metric: t.metric,
      unit: t.unit,
      target: t.target,
      points: t.points,
      ...(muscleGroup ? { muscleGroup } : {}),
      startDate: month ? monthStart : wk,
      endDate: month ? monthEnd : addDays(wk, 6),
    };
  });
}

// ---------- BADGES ----------
export type BadgeStats = Record<BadgeStat, number>;

export function badgeStats(
  sessions: SessionLite[],
  cardio: CardioLite[],
  challengesCompleted: number,
  tz: string,
): BadgeStats {
  const idx = indexActivity(sessions, cardio, tz);
  const cardioKm = idx.cardio.reduce((s, c) => s + (c.distanceKm ?? 0), 0);
  const early = idx.workouts.filter((w) => {
    const start = new Date(new Date(w.session.completedAt).getTime() - w.session.durationSec * 1000);
    return localParts(start, tz).hour < 7;
  }).length;
  return {
    workouts: idx.workouts.length,
    streakDays: longestStreak(idx.days),
    prs: sessions.reduce((s, x) => s + x.prCount, 0),
    liftedKg: Math.round(idx.workouts.reduce((s, w) => s + w.session.totalVolumeKg, 0)),
    cardioKm: Math.round(cardioKm * 10) / 10,
    cardioSessions: idx.cardio.length,
    challengesCompleted,
    fourDayWeekStreak: longestConsecutiveWeeks(weeksWithDays(idx.days, 4)),
    earlyWorkouts: early,
  };
}

export const unlockedBadgeIds = (stats: BadgeStats): string[] => BADGES.filter((b) => stats[b.stat] >= b.target).map((b) => b.id);

// ---------- LEADERBOARD SCORING ----------
export const SCORING_RULES = [
  '10 points for every active day (a day with a qualifying workout or a verified cardio session, counted once per day).',
  '+20 bonus for every week in the period with 4 or more active days.',
  '+15 points for every challenge you complete in the period.',
  'Weight lifted, calories burned and distance are not scored, so beginners compete on equal terms and nobody is rewarded for overdoing it.',
];

export interface PeriodScore {
  points: number;
  activeDays: number;
}

export function scorePeriod(days: Iterable<string>, challengesCompleted: number, start: string, end: string, cutoff?: string): PeriodScore {
  const inPeriod = [...new Set(days)].filter((d) => inRange(d, start, end) && (!cutoff || d <= cutoff));
  const bonusWeeks = weeksWithDays(inPeriod, 4).length;
  return { points: inPeriod.length * 10 + bonusWeeks * 20 + challengesCompleted * 15, activeDays: inPeriod.length };
}

/** Competition ranking: equal points share a rank (1, 2, 2, 4). Input must be sorted by points desc. */
export function assignRanks<T extends { points: number }>(sorted: T[]): Array<T & { rank: number }> {
  let rank = 0;
  let prev = Number.NaN;
  return sorted.map((row, i) => {
    if (row.points !== prev) {
      rank = i + 1;
      prev = row.points;
    }
    return { ...row, rank };
  });
}

export function periodBounds(period: 'week' | 'month', today: string): { start: string; end: string } {
  return period === 'week' ? { start: weekStartYmd(today), end: addDays(weekStartYmd(today), 6) } : { start: monthStartYmd(today), end: monthEndYmd(today) };
}

export const challengeFraction = (progress: number, target: number): number => (target > 0 ? Math.min(1, progress / target) : 0);

export type ChallengeLike = Pick<Challenge, 'metric' | 'muscleGroup' | 'startDate' | 'endDate'>;

import { BADGES } from '../data/badges.ts';
import { CHALLENGE_TEMPLATES, dailyKeys, type ChallengeTemplate } from '../data/challengeCatalog.ts';
import { SEASONAL_EVENTS } from '../data/seasonalEvents.ts';
import type { Challenge, ChallengeCategory, ChallengeDifficulty, ChallengeMetric, ChallengePeriod } from '../types/engagement.ts';
import { addDays, dayDiff, inRange, localParts, monthEndYmd, monthStartYmd, weekStartYmd } from './tz.ts';

// ---------- INPUT SHAPES (what the server loads) ----------
export interface SessionLite {
  id?: string;
  completedAt: string | Date;
  /** When the server stored the session. Missing on rows saved before it existed. */
  savedAt?: string | Date;
  durationSec: number;
  totalSets: number;
  /** Working sets with something done in them (repetitions, time or distance). Missing means `totalSets`. */
  workSets?: number;
  totalReps: number;
  totalVolumeKg: number;
  prCount: number;
  exercises: Array<{ exerciseId?: string; muscleGroup?: string; sets: Array<{ completed: boolean; type?: string; reps: number; weightKg?: number }> }>;
}
export interface CardioLite {
  id?: string;
  startedAt: string | Date;
  date: string;
  durationSec: number;
  distanceKm?: number;
  verified: boolean;
}

/**
 * Personal records that beat an earlier lift. The first time someone logs an exercise there is nothing to beat, so that
 * baseline is not a record: otherwise one first session with five new exercises would "set five PRs". Input is sorted
 * oldest first; `seenBefore` holds exercises logged before the first entry.
 */
export function realRecordCounts(sessions: Array<{ exerciseIds: string[]; prExerciseIds: string[] }>, seenBefore: Iterable<string> = []): number[] {
  const seen = new Set(seenBefore);
  return sessions.map((s) => {
    const n = new Set(s.prExerciseIds.filter((id) => seen.has(id))).size;
    for (const id of s.exerciseIds) seen.add(id);
    return n;
  });
}

/** What counts in challenges, friend challenges and leaderboards, where people are compared with each other. XP and badges: see rewardableWorkouts. */
export const MIN_WORKOUT_SEC = 300;
export const MIN_WORKOUT_SETS = 3;
export const isQualifyingWorkout = (s: Pick<SessionLite, 'durationSec' | 'totalSets'>): boolean =>
  s.durationSec >= MIN_WORKOUT_SEC && s.totalSets >= MIN_WORKOUT_SETS;

/**
 * The workouts that earn XP and count toward badges: three working sets or more. There is no minimum time, because many people train first
 * and enter their sets afterwards, and that used to earn nothing without a word. A workout under five minutes counts once a day at most,
 * and only on a day without a longer one, so entering ten in a row is still one workout. That limit is for the number of workouts: what was
 * lifted in them (sets, weight, records) always counts, for people who log every exercise as a workout of its own.
 */
export const REWARD_MIN_SETS = 3;
/** Working sets (no warm-ups) with something done in them: repetitions, time or distance. */
export const countWorkSets = (exercises: ReadonlyArray<{ sets?: ReadonlyArray<{ completed?: boolean; type?: string; reps?: number; durationSec?: number; distanceM?: number }> }> | undefined): number =>
  (exercises ?? []).reduce((n, e) => n + (e.sets ?? []).filter((s) => s.completed && s.type !== 'warmup' && ((s.reps ?? 0) > 0 || (s.durationSec ?? 0) > 0 || (s.distanceM ?? 0) > 0)).length, 0);
export const hasRewardSets = (s: Pick<SessionLite, 'totalSets' | 'workSets'>): boolean => (s.workSets ?? s.totalSets) >= REWARD_MIN_SETS;
export function rewardableWorkouts(sessions: SessionLite[], tz: string): SessionLite[] {
  const done = sessions.filter(hasRewardSets), day = (s: SessionLite) => localParts(s.completedAt, tz).date;
  const taken = new Set(done.filter(isQualifyingWorkout).map(day));
  return done.filter((s) => {
    if (isQualifyingWorkout(s)) return true;
    const d = day(s);
    return !taken.has(d) && Boolean(taken.add(d));
  });
}

/** Days on which food logging meets each bar. Built by nutritionDays() from the person's own entries and targets. */
export interface NutritionIndex {
  /** At least two meal slots logged. */
  logged: Set<string>;
  /** Logged, and protein reached 90% of the target. Needs a nutrition goal. */
  protein: Set<string>;
  /** Three or more meal slots logged and calories, protein, carbs and fat all within 15% of target. */
  macro: Set<string>;
  /** Verified mobility days travel with this index so every caller of loadNutritionIndex gets them. */
  mobility?: MobilityDay[];
}
export const EMPTY_NUTRITION: NutritionIndex = { logged: new Set(), protein: new Set(), macro: new Set() };

/** One day of server-timed mobility work: sessions that really ran for their planned time. Manually typed entries never appear here. */
export interface MobilityDay { date: string; sessions: number; minutes: number }

export interface NutritionDayRow {
  date: string;
  /** Distinct meal slots (breakfast, lunch, dinner, snack) with at least one entry. */
  meals: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}
export interface NutritionTargets {
  calorieTarget: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/**
 * A day only counts when enough of it was logged to mean something: two meal slots for "logged" and protein days,
 * three for macro days. Two-sided bounds (never "as little as possible") so eating too little is not rewarded.
 */
export function nutritionDays(rows: NutritionDayRow[], goal?: NutritionTargets | null): NutritionIndex {
  const out: NutritionIndex = { logged: new Set(), protein: new Set(), macro: new Set() };
  const within = (v: number, t: number, tol: number) => t > 0 && v >= t * (1 - tol) && v <= t * (1 + tol);
  for (const r of rows) {
    if (r.meals < 2) continue;
    out.logged.add(r.date);
    if (!goal) continue;
    if (goal.proteinG > 0 && r.proteinG >= goal.proteinG * 0.9) out.protein.add(r.date);
    if (r.meals >= 3 && within(r.kcal, goal.calorieTarget, 0.15) && within(r.proteinG, goal.proteinG, 0.15) && within(r.carbsG, goal.carbsG, 0.15) && within(r.fatG, goal.fatG, 0.15)) out.macro.add(r.date);
  }
  return out;
}

export interface ActivityIndex {
  /** Local dates (YYYY-MM-DD) with a qualifying workout or verified cardio session. */
  days: Set<string>;
  workouts: Array<{ date: string; session: SessionLite }>;
  cardio: CardioLite[];
  nutrition: NutritionIndex;
}

/** `counted` picks the workouts that count; by default the stricter rule for challenges. */
export function indexActivity(sessions: SessionLite[], cardio: CardioLite[], tz: string, nutrition: NutritionIndex = EMPTY_NUTRITION, counted: SessionLite[] = sessions.filter(isQualifyingWorkout)): ActivityIndex {
  const workouts = counted.map((session) => ({ date: localParts(session.completedAt, tz).date, session }));
  const verified = cardio.filter((c) => c.verified);
  const days = new Set<string>([...workouts.map((w) => w.date), ...verified.map((c) => c.date)]);
  return { days, workouts, cardio: verified, nutrition };
}

const isWorkingSet = (x: { completed: boolean; type?: string }) => x.completed && (x.type ?? 'normal') !== 'warmup';
const heaviest = (sets: Array<{ completed: boolean; type?: string; reps: number; weightKg?: number }>) =>
  sets.filter((x) => isWorkingSet(x) && x.reps > 0).reduce((m, x) => Math.max(m, x.weightKg ?? 0), 0);

/** Exercises where the heaviest working weight inside [from, to] beats everything lifted before `from` (and there was history). */
export function weightIncreases(workouts: ActivityIndex['workouts'], from: string, to: string): number {
  const before = new Map<string, number>();
  const inside = new Map<string, number>();
  for (const w of workouts) {
    const target = w.date < from ? before : inRange(w.date, from, to) ? inside : null;
    if (!target) continue;
    for (const e of w.session.exercises) {
      if (!e.exerciseId) continue;
      const top = heaviest(e.sets);
      if (top > 0) target.set(e.exerciseId, Math.max(target.get(e.exerciseId) ?? 0, top));
    }
  }
  let n = 0;
  for (const [id, top] of inside) {
    const prior = before.get(id);
    if (prior && top > prior) n += 1;
  }
  return n;
}

/** A session that trained four or more areas with two or more working sets each. */
export function isFullBodySession(s: SessionLite): boolean {
  const per = new Map<string, number>();
  for (const e of s.exercises) {
    const g = e.muscleGroup ?? 'Full Body';
    per.set(g, (per.get(g) ?? 0) + e.sets.filter(isWorkingSet).length);
  }
  return [...per.entries()].filter(([g, n]) => g !== 'Full Body' && n >= 2).length >= 4;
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
    case 'weeks_with_3_days':
      return weeksWithDays(dayList, 3).length;
    case 'volume_kg':
      return Math.round(ws.reduce((n, w) => n + w.session.totalVolumeKg, 0));
    case 'pr_count':
      return ws.reduce((n, w) => n + w.session.prCount, 0);
    case 'weight_increases':
      return weightIncreases(idx.workouts, from, to);
    case 'working_sets':
      return ws.reduce((n, w) => n + w.session.exercises.reduce((m, e) => m + e.sets.filter(isWorkingSet).length, 0), 0);
    case 'distinct_exercises':
      return new Set(ws.flatMap((w) => w.session.exercises.filter((e) => e.sets.some(isWorkingSet)).map((e) => e.exerciseId ?? ''))).size;
    case 'full_body_workouts':
      return ws.filter((w) => isFullBodySession(w.session)).length;
    case 'mobility_sessions':
      return (idx.nutrition.mobility ?? []).filter((m) => inRange(m.date, from, to)).reduce((n, m) => n + m.sessions, 0);
    case 'mobility_minutes':
      return Math.round((idx.nutrition.mobility ?? []).filter((m) => inRange(m.date, from, to)).reduce((n, m) => n + m.minutes, 0));
    case 'mobility_days':
      return (idx.nutrition.mobility ?? []).filter((m) => inRange(m.date, from, to)).length;
    case 'mobility_streak_days':
      return longestStreak(new Set((idx.nutrition.mobility ?? []).map((m) => m.date).filter((d) => inRange(d, from, to))));
    case 'nutrition_days':
      return [...idx.nutrition.logged].filter((d) => inRange(d, from, to)).length;
    case 'protein_days':
      return [...idx.nutrition.protein].filter((d) => inRange(d, from, to)).length;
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
export interface OfficialInstance {
  slug: string;
  templateKey: string;
  name: string;
  description: string;
  category: ChallengeCategory;
  metric: ChallengeMetric;
  unit: string;
  target: number;
  points: number;
  xp: number;
  period: ChallengePeriod;
  difficulty: ChallengeDifficulty;
  tags: string[];
  muscleGroup?: string;
  rewardBadgeId?: string;
  startDate: string;
  endDate: string;
}

const nextMonthStart = (ymd: string) => addDays(monthEndYmd(ymd), 1);

function instanceOf(t: ChallengeTemplate, start: string, end: string, slugDate: string, rotation: number): OfficialInstance {
  const muscleGroup = t.muscleGroups ? t.muscleGroups[rotation % t.muscleGroups.length] : undefined;
  return {
    slug: `official:${t.key}:${slugDate}`,
    templateKey: t.key,
    name: muscleGroup ? `${muscleGroup} focus: ${t.target} sets` : t.name,
    description: muscleGroup ? `Complete ${t.target} working sets for ${muscleGroup.toLowerCase()} ${t.period === 'week' ? 'this week' : 'this month'}.` : t.description,
    category: t.category,
    metric: t.metric,
    unit: t.unit,
    target: t.target,
    points: t.points,
    xp: t.xp,
    period: t.period,
    difficulty: t.difficulty,
    tags: t.tags ?? [],
    ...(muscleGroup ? { muscleGroup } : {}),
    startDate: start,
    endDate: end,
  };
}

/** Seasonal windows that are running or start within the next 45 days. */
export function eventInstances(today: string): OfficialInstance[] {
  return SEASONAL_EVENTS.filter((e) => e.end >= today && e.start <= addDays(today, 45)).map((e) => ({
    slug: `official:event:${e.id}`,
    templateKey: `event-${e.id}`,
    name: e.name,
    description: e.description,
    category: 'special' as const,
    metric: 'active_days' as const,
    unit: 'days',
    target: e.target,
    points: 20,
    xp: e.id.startsWith('summer') ? 250 : 200,
    period: 'event' as const,
    difficulty: e.id.startsWith('summer') ? ('intermediate' as const) : ('beginner' as const),
    tags: ['limited'],
    rewardBadgeId: `event-${e.id}`,
    startDate: e.start,
    endDate: e.end,
  }));
}

/**
 * The challenges that should exist for `today`: today's three daily challenges, this and next week's, this and next
 * month's, and any seasonal event that is running or opening soon. Current ones come first.
 */
export function officialInstances(today: string): OfficialInstance[] {
  const monthStart = monthStartYmd(today);
  const wk = weekStartYmd(today);
  const nextWk = addDays(wk, 7);
  const nextMonth = nextMonthStart(today);
  const monthIndex = (ymd: string) => Number(ymd.slice(0, 4)) * 12 + Number(ymd.slice(5, 7));
  const weekIndex = (ymd: string) => Math.floor(Date.parse(`${ymd}T00:00:00Z`) / (7 * 86_400_000));
  const byKey = new Map(CHALLENGE_TEMPLATES.map((t) => [t.key, t]));
  const out: OfficialInstance[] = [];
  for (const key of dailyKeys(today)) out.push(instanceOf(byKey.get(key)!, today, today, today, 0));
  for (const t of CHALLENGE_TEMPLATES) {
    if (t.period === 'week') out.push(instanceOf(t, wk, addDays(wk, 6), wk, weekIndex(wk)));
    if (t.period === 'month') out.push(instanceOf(t, monthStart, monthEndYmd(today), monthStart.slice(0, 7), monthIndex(monthStart)));
  }
  out.push(...eventInstances(today));
  for (const t of CHALLENGE_TEMPLATES) {
    if (t.period === 'week') out.push(instanceOf(t, nextWk, addDays(nextWk, 6), nextWk, weekIndex(nextWk)));
    if (t.period === 'month') out.push(instanceOf(t, nextMonth, monthEndYmd(nextMonth), nextMonth.slice(0, 7), monthIndex(nextMonth)));
  }
  return out;
}

// ---------- BADGES ----------
export type BadgeStats = Record<string, number>;

/** Values the server supplies from other collections. Missing values count as zero. */
export interface ExtraBadgeInputs {
  challengesJoined?: number;
  socialChallenges?: number;
  hostedGuests?: number;
  friends?: number;
  level?: number;
  nutrition?: NutritionIndex;
}

const AREA_OF: Record<string, 'chestSets' | 'backSets' | 'legSets' | 'shoulderSets' | 'armSets' | 'coreSets'> = {
  Chest: 'chestSets',
  Back: 'backSets',
  Quadriceps: 'legSets',
  Hamstrings: 'legSets',
  Glutes: 'legSets',
  Calves: 'legSets',
  Shoulders: 'shoulderSets',
  Biceps: 'armSets',
  Triceps: 'armSets',
  Forearms: 'armSets',
  'Abs & Core': 'coreSets',
};

/** Months (YYYY-MM) with at least `min` active days. */
function monthsWithDays(days: Iterable<string>, min: number): string[] {
  const per = new Map<string, number>();
  for (const d of new Set(days)) per.set(d.slice(0, 7), (per.get(d.slice(0, 7)) ?? 0) + 1);
  return [...per.entries()].filter(([, n]) => n >= min).map(([m]) => m).sort();
}

/** Times someone was active on 3 days within a week after 14 or more days with nothing. */
export function countComebacks(daysIn: Iterable<string>): number {
  const days = [...new Set(daysIn)].sort();
  let n = 0;
  for (let i = 1; i < days.length; i++) {
    if (dayDiff(days[i - 1], days[i]) >= 15 && days[i + 2] && dayDiff(days[i], days[i + 2]) <= 6) n += 1;
  }
  return n;
}

export function badgeStats(sessions: SessionLite[], cardio: CardioLite[], challengesCompleted: number, tz: string, extra: ExtraBadgeInputs = {}): BadgeStats {
  const idx = indexActivity(sessions, cardio, tz, extra.nutrition, rewardableWorkouts(sessions, tz));
  const cardioKm = idx.cardio.reduce((s, c) => s + (c.distanceKm ?? 0), 0);
  const early = idx.workouts.filter((w) => {
    const start = new Date(new Date(w.session.completedAt).getTime() - w.session.durationSec * 1000);
    return localParts(start, tz).hour < 7;
  }).length;
  const sets: Record<string, number> = { chestSets: 0, backSets: 0, legSets: 0, shoulderSets: 0, armSets: 0, coreSets: 0 };
  const trained = sessions.filter(hasRewardSets);
  for (const session of trained) {
    for (const e of session.exercises) {
      const key = e.muscleGroup ? AREA_OF[e.muscleGroup] : undefined;
      if (key) sets[key] += e.sets.filter(isWorkingSet).length;
    }
  }
  const dayList = [...idx.days];
  const weeks3 = weeksWithDays(dayList, 3);
  const stats: BadgeStats = {
    workouts: idx.workouts.length,
    streakDays: longestStreak(idx.days),
    prs: trained.reduce((n, s) => n + s.prCount, 0),
    prSessions: trained.filter((s) => s.prCount > 0).length,
    liftedKg: Math.round(trained.reduce((n, s) => n + s.totalVolumeKg, 0)),
    bestSessionKg: Math.round(trained.reduce((m, s) => Math.max(m, s.totalVolumeKg), 0)),
    cardioKm: Math.round(cardioKm * 10) / 10,
    cardioSessions: idx.cardio.length,
    cardioMinutes: Math.round(idx.cardio.reduce((s, c) => s + c.durationSec / 60, 0)),
    challengesCompleted,
    challengesJoined: extra.challengesJoined ?? 0,
    socialChallenges: extra.socialChallenges ?? 0,
    hostedGuests: extra.hostedGuests ?? 0,
    friends: extra.friends ?? 0,
    level: extra.level ?? 1,
    fourDayWeekStreak: longestConsecutiveWeeks(weeksWithDays(idx.days, 4)),
    weekStreak3: longestConsecutiveWeeks(weeks3),
    strongWeeks: weeks3.length,
    strongMonths: monthsWithDays(idx.days, 8).length,
    comebacks: countComebacks(idx.days),
    earlyWorkouts: early,
    ...sets,
    balancedGroups: Object.values(sets).filter((n) => n >= 25).length,
    nutritionDays: idx.nutrition.logged.size,
    mobilitySessions: (idx.nutrition.mobility ?? []).reduce((n, m) => n + m.sessions, 0),
    mobilityMinutes: Math.round((idx.nutrition.mobility ?? []).reduce((n, m) => n + m.minutes, 0)),
    mobilityStreakDays: longestStreak(new Set((idx.nutrition.mobility ?? []).map((m) => m.date))),
    proteinDays: idx.nutrition.protein.size,
    macroDays: idx.nutrition.macro.size,
  };
  // Limited-edition badges are measured only inside their own window.
  for (const e of SEASONAL_EVENTS) stats[`event:${e.id}`] = dayList.filter((d) => inRange(d, e.start, e.end)).length;
  return stats;
}

export const unlockedBadgeIds = (stats: BadgeStats): string[] => BADGES.filter((b) => (stats[b.stat] ?? 0) >= b.target).map((b) => b.id);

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

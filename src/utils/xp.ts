/**
 * XP and levels. Pure functions shared by the server (source of truth) and both apps (display only).
 * XP is a progression currency; it is never mixed into workout, strength or nutrition metrics.
 */
import type { BadgeRarity, LevelInfo } from '../types/engagement.ts';

export const MAX_LEVEL = 100;

/** Total XP needed to reach `level` (level 1 starts at 0). Each level asks 100 + 50 XP more than the one before. */
export const xpToReachLevel = (level: number): number => {
  const n = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level))) - 1;
  return 100 * n + 25 * n * (n - 1);
};

export function levelForXp(xp: number): number {
  const total = Math.max(0, Math.floor(xp) || 0);
  let lo = 1;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (xpToReachLevel(mid) <= total) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const TITLES: Array<[number, string]> = [[1, 'Rookie'], [5, 'Regular'], [10, 'Contender'], [15, 'Athlete'], [20, 'Veteran'], [30, 'Elite'], [45, 'Master'], [60, 'Legend']];
/** The next level at which the title changes, or null at the top. Titles are the level rewards REPWISE gives. */
export const nextTitleMilestone = (level: number): { level: number; title: string } | null => {
  const n = TITLES.find(([from]) => from > level);
  return n ? { level: n[0], title: n[1] } : null;
};
export const levelTitle = (level: number): string => [...TITLES].reverse().find(([from]) => level >= from)![1];

export function levelInfo(xp: number): LevelInfo {
  const total = Math.max(0, Math.floor(xp) || 0);
  const level = levelForXp(total);
  const maxed = level >= MAX_LEVEL;
  const levelStartXp = xpToReachLevel(level);
  const nextLevelXp = maxed ? levelStartXp : xpToReachLevel(level + 1);
  const xpForLevel = Math.max(1, nextLevelXp - levelStartXp);
  const xpIntoLevel = maxed ? xpForLevel : total - levelStartXp;
  return { level, xp: total, levelStartXp, nextLevelXp, xpIntoLevel, xpForLevel, fraction: Math.min(1, xpIntoLevel / xpForLevel), maxed, title: levelTitle(level) };
}

// ---------- WHAT EARNS XP ----------
/** XP is only ever derived from data the server already holds, one award per key, so repeating an action earns nothing. */
export const XP = {
  /** One qualifying workout per local day. A second session the same day earns nothing more. */
  workout: 50,
  /** One verified (timer or GPS) cardio session of 10+ minutes per local day. */
  cardio: 30,
  cardioMinSec: 600,
  /** Personal records, once per local day: 20 for the first, +10 for each of the next two. */
  prFirst: 20,
  prExtra: 10,
  prMaxCounted: 3,
  /** A calendar week with 3+ active days. More than 3 earns no extra: rest days are part of training. */
  weekConsistency: 75,
  weekConsistencyDays: 3,
  /** A day with at least two meal slots logged (today or yesterday only). */
  mobilityDay: 15,
  /** One award per verified day with at least STEP_XP_MIN steps. A fixed bar, so changing a personal goal cannot farm XP. */
  stepDay: 10,
  nutritionDay: 10,
  /** How far back an activity can still earn XP (offline sync tolerance). Older activity still counts for stats. */
  windowDays: 7,
  nutritionWindowDays: 1,
} as const;

export const prXp = (count: number): number => (count > 0 ? XP.prFirst + XP.prExtra * (Math.min(count, XP.prMaxCounted) - 1) : 0);

export const BADGE_XP: Record<BadgeRarity, number> = { common: 10, uncommon: 20, rare: 40, epic: 80, legendary: 150 };

/** Source labels for the XP history. */
/** Fewest verified steps in a day that earn the daily steps XP. */
export const STEP_XP_MIN = 5000;

export const XP_SOURCE_LABEL = {
  workout: 'Workout',
  cardio: 'Cardio',
  pr: 'Personal record',
  consistency: 'Weekly consistency',
  challenge: 'Challenge',
  badge: 'Badge',
  nutrition: 'Nutrition log',
  mobility: 'Mobility session',
  steps: 'Daily steps',
  duel: 'Friend challenge',
  adjustment: 'Support adjustment',
} as const;

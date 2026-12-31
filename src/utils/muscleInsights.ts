/**
 * "Is each muscle getting enough, too much, or a sudden jump?" Built only from logged sets, using the same weighted count as the
 * muscle map (primary 1, secondary 0.5, stabiliser 0.2).
 *
 * The bands are general findings for muscle growth, not personal prescriptions:
 *  - under 5, 5 to 9 and 10+ weekly sets per muscle: the three levels compared by Schoenfeld, Ogborn & Krieger (J Sports Sci, 2016)
 *  - above 20 weekly sets: the "high volume" group in Baz-Valle et al. (J Hum Kinet, 2022), where more was not clearly better
 * A jump is measured against the person's own previous weeks, so it needs no outside number.
 */
import type { Exercise, MuscleGroup } from '../types/repwise.ts';
import { COARSE_GROUPS, computeMuscleVolume, type ResolveMuscles, type VolumeSession } from './muscleVolume.ts';
import { addDays, dayDiff, localDate } from './tz.ts';

export type VolumeBand = 'none' | 'low' | 'moderate' | 'solid' | 'high';
export type MuscleFlag = 'under' | 'over' | 'spike';

export interface MuscleInsight {
  muscle: MuscleGroup;
  /** Average weighted sets per week over the last four weeks. */
  weeklyAvg: number;
  last7: number;
  band: VolumeBand;
  flag: MuscleFlag | null;
  /** Days per week this muscle was trained as a main or assisting muscle, same four weeks. */
  daysPerWeek: number;
  daysSince: number | null;
  focus: boolean;
  /** Weighted sets per 7-day block, oldest first, last one ending today. */
  trend: number[];
  direction: 'up' | 'down' | 'flat';
  note: string;
}
export interface MuscleInsightsResult {
  status: 'ok' | 'insufficient_data';
  /** Shown instead of insights when there is not enough to say anything fair. */
  reason: string | null;
  weeks: number;
  muscles: MuscleInsight[];
  /** Muscles with a flag, most useful first. */
  attention: MuscleGroup[];
}

export const INSIGHT_WEEKS = 12;
export const BANDS = { low: 5, solid: 10, high: 20 } as const;
/** Large muscle groups worth pointing out when they are barely trained. Forearms, calves and abs often are by choice. */
const MAJOR: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Quadriceps', 'Hamstrings', 'Glutes'];
const r1 = (n: number) => Math.round(n * 10) / 10;

export const bandOf = (weekly: number): VolumeBand => (weekly < 0.5 ? 'none' : weekly < BANDS.low ? 'low' : weekly < BANDS.solid ? 'moderate' : weekly <= BANDS.high ? 'solid' : 'high');

export function buildMuscleInsights(input: { sessions: VolumeSession[]; resolveMuscles: ResolveMuscles; today: string; timezone?: string; focus?: string[] }): MuscleInsightsResult {
  const tz = input.timezone ?? 'UTC';
  const { today } = input;
  const oldest = addDays(today, -7 * INSIGHT_WEEKS + 1);
  const dated = input.sessions.map((s) => ({ s, day: localDate(s.completedAt, tz) })).filter((x) => x.day <= today);
  const first = dated.map((x) => x.day).sort()[0];
  const recent = dated.filter((x) => x.day >= addDays(today, -27));
  const age = first ? dayDiff(first, today) + 1 : 0;
  if (age < 21 || new Set(recent.map((x) => x.day)).size < 4) {
    return {
      status: 'insufficient_data', weeks: 0, muscles: [], attention: [],
      reason: !first ? 'Log workouts for about three weeks and this will show which muscles get enough work.'
        : age < 21 ? `You started logging ${age === 1 ? 'today' : `${age - 1} days ago`}. After three weeks this will show which muscles get enough work.`
          : 'You have trained on fewer than four days in the last four weeks, which is too little to judge muscle by muscle.',
    };
  }
  const weeks = Math.min(4, Math.floor(age / 7));
  const focus = new Set(input.focus ?? []);
  const within = dated.filter((x) => x.day >= oldest).map((x) => x.s);

  // One pass per 7-day block, newest first.
  const blocks = Array.from({ length: INSIGHT_WEEKS }, (_, k) =>
    computeMuscleVolume({ sessions: within, resolveMuscles: input.resolveMuscles, from: addDays(today, -7 * k - 6), to: addDays(today, -7 * k), timezone: tz }).byMuscleGroup);
  // Days each muscle was trained, one local day at a time, over the averaging window.
  const daysOf = new Map<string, string[]>();
  for (const day of new Set(within.map((s) => localDate(s.completedAt, tz)))) {
    const v = computeMuscleVolume({ sessions: within, resolveMuscles: input.resolveMuscles, from: day, to: day, timezone: tz }).byMuscleGroup;
    for (const g of COARSE_GROUPS) if ((v[g]?.directSets ?? 0) > 0 || (v[g]?.effectiveSets ?? 0) >= 1) daysOf.set(g, [...(daysOf.get(g) ?? []), day]);
  }

  const muscles = COARSE_GROUPS.map((muscle): MuscleInsight => {
    const series = blocks.map((b) => r1(b[muscle]?.effectiveSets ?? 0)); // newest first
    const last7 = series[0];
    const weeklyAvg = r1(series.slice(0, weeks).reduce((a, n) => a + n, 0) / weeks);
    const before = series.slice(1, weeks).reduce((a, n) => a + n, 0) / Math.max(1, weeks - 1);
    const older = series.slice(4, 8);
    const olderKnown = age >= 56;
    const olderAvg = older.reduce((a, n) => a + n, 0) / 4;
    const band = bandOf(weeklyAvg);
    const spike = last7 >= BANDS.solid && before > 0 && last7 >= before * 1.5 && last7 - before >= 6;
    const flag: MuscleFlag | null = spike ? 'spike' : band === 'high' ? 'over' : (band === 'none' || band === 'low') && (focus.has(muscle) || MAJOR.includes(muscle)) ? 'under' : null;
    const days = (daysOf.get(muscle) ?? []).sort();
    const lastDay = days.at(-1);
    const direction = !olderKnown || Math.abs(weeklyAvg - olderAvg) < Math.max(1, olderAvg * 0.15) ? 'flat' : weeklyAvg > olderAvg ? 'up' : 'down';
    const name = muscle.toLowerCase();
    const note = flag === 'spike' ? `${last7} sets in the last 7 days, up from about ${r1(before)} a week. A jump this size often brings extra soreness.`
      : flag === 'over' ? `About ${weeklyAvg} sets a week. More than ${BANDS.high} is not clearly better for growth, so some of this could go elsewhere.`
        : flag === 'under' ? (band === 'none' ? `Almost no work for ${name} in the last ${weeks} weeks${focus.has(muscle) ? ', although it is one of your focus muscles' : ''}.` : `About ${weeklyAvg} sets a week${focus.has(muscle) ? ' for one of your focus muscles' : ''}. Studies see more growth with at least 5 to 10.`)
          : band === 'solid' ? `About ${weeklyAvg} sets a week, a solid amount for growth.`
            : band === 'moderate' ? `About ${weeklyAvg} sets a week. Enough to progress, with room to add more.`
              : weeklyAvg > 0 ? `About ${weeklyAvg} sets a week.` : `Not trained in the last ${weeks} weeks.`;
    return {
      muscle, weeklyAvg, last7, band, flag, focus: focus.has(muscle), direction, note,
      daysPerWeek: r1(days.filter((d) => d >= addDays(today, -7 * weeks + 1)).length / weeks),
      daysSince: lastDay ? dayDiff(lastDay, today) : null,
      trend: series.slice(0, Math.min(INSIGHT_WEEKS, Math.max(1, Math.ceil(age / 7)))).reverse(),
    };
  });
  const rank = (m: MuscleInsight) => (m.flag === 'spike' ? 0 : m.flag === 'under' && m.focus ? 1 : m.flag === 'under' ? 2 : 3);
  return {
    status: 'ok', reason: null, weeks, muscles,
    attention: muscles.filter((m) => m.flag).sort((a, b) => rank(a) - rank(b) || a.weeklyAvg - b.weeklyAvg).map((m) => m.muscle),
  };
}

/** Exercises that mainly train a group and suit the person: what they own first, then favourites, then compound lifts. */
export function exercisesForGroup(group: string, exercises: Exercise[], opts: { canDo: (e: Exercise) => boolean; favorites?: string[]; isPro: boolean; limit?: number }) {
  const fav = new Set(opts.favorites ?? []);
  return exercises
    .filter((e) => e.muscleGroup === group && (opts.isPro || !e.isPro) && opts.canDo(e))
    .sort((a, b) => Number(fav.has(b.id)) - Number(fav.has(a.id)) || Number(b.exerciseType === 'Compound') - Number(a.exerciseType === 'Compound') || a.name.localeCompare(b.name))
    .slice(0, opts.limit ?? 3)
    .map((e) => ({ exerciseId: e.id, name: e.name, equipment: e.equipment }));
}

import type { XpSource } from '../types/engagement.ts';
import { isQualifyingWorkout, weeksWithDays, type CardioLite, type NutritionIndex, type SessionLite } from './engagement.ts';
import { addDays, localParts } from './tz.ts';
import { STEP_XP_MIN, XP, prXp } from './xp.ts';

export interface XpAward {
  /** Unique per person: the same key can only ever be paid once. */
  key: string;
  source: XpSource;
  amount: number;
  label: string;
  /** Local date of the activity. */
  date: string;
}

/**
 * Every XP award the verified activity currently justifies. Pure, so the same input always yields the same keys.
 * `windowDays` limits how far back activity can still earn XP (null = all history, used once when an account is backfilled).
 */
export function activityAwards(sessions: SessionLite[], cardio: CardioLite[], nutrition: NutritionIndex, tz: string, today: string, windowDays: number | null): XpAward[] {
  const from = windowDays === null ? '0000-00-00' : addDays(today, -windowDays);
  const out: XpAward[] = [];
  const workoutDays = new Set<string>();
  const prByDay = new Map<string, number>();
  for (const s of sessions) {
    if (!isQualifyingWorkout(s)) continue;
    const date = localParts(s.completedAt, tz).date;
    if (date < from || date > today) continue;
    workoutDays.add(date);
    if (s.prCount > 0) prByDay.set(date, (prByDay.get(date) ?? 0) + s.prCount);
  }
  for (const d of workoutDays) out.push({ key: `workout:${d}`, source: 'workout', amount: XP.workout, label: 'Workout completed', date: d });
  for (const [d, n] of prByDay) out.push({ key: `pr:${d}`, source: 'pr', amount: prXp(n), label: n === 1 ? 'New personal record' : `${Math.min(n, XP.prMaxCounted)}+ personal records`, date: d });
  const cardioDays = new Set<string>();
  for (const c of cardio) if (c.verified && c.durationSec >= XP.cardioMinSec && c.date >= from && c.date <= today) cardioDays.add(c.date);
  for (const d of cardioDays) out.push({ key: `cardio:${d}`, source: 'cardio', amount: XP.cardio, label: 'Cardio session', date: d });
  // Weekly consistency looks at every active day, including ones just outside the window, so a week is judged whole.
  const active = new Set<string>([...sessions.filter(isQualifyingWorkout).map((s) => localParts(s.completedAt, tz).date), ...cardio.filter((c) => c.verified).map((c) => c.date)]);
  for (const w of weeksWithDays(active, XP.weekConsistencyDays)) {
    if (addDays(w, 6) < from || w > today) continue;
    out.push({ key: `week3:${w}`, source: 'consistency', amount: XP.weekConsistency, label: 'Active 3+ days in a week', date: w });
  }
  const nFrom = windowDays === null ? '9999-99-99' : addDays(today, -XP.nutritionWindowDays);
  for (const d of nutrition.logged) if (d >= nFrom && d <= today) out.push({ key: `nutrition:${d}`, source: 'nutrition', amount: XP.nutritionDay, label: 'Food log completed', date: d });
  for (const m of nutrition.mobility ?? []) if (m.minutes >= 5 && m.date >= nFrom && m.date <= today) out.push({ key: `mobility:${m.date}`, source: 'mobility', amount: XP.mobilityDay, label: 'Mobility session', date: m.date });
  for (const s of nutrition.steps ?? []) if (s.steps >= STEP_XP_MIN && s.date >= nFrom && s.date <= today) out.push({ key: `steps:${s.date}`, source: 'steps', amount: XP.stepDay, label: `${s.steps.toLocaleString('en-US')} steps`, date: s.date });
  return out;
}


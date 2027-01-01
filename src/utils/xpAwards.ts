import type { XpSource } from '../types/engagement.ts';
import { isQualifyingWorkout, weeksWithDays, type CardioLite, type NutritionIndex, type SessionLite } from './engagement.ts';
import { addDays, localParts } from './tz.ts';
import { XP, prXp } from './xp.ts';

export interface XpAward {
  /** Unique per person: the same key can only ever be paid once. */
  key: string;
  source: XpSource;
  amount: number;
  label: string;
  /** Local date of the activity. */
  date: string;
  /** The workout or cardio session that earned it, so what a session brought can be looked up afterwards. */
  sessionId?: string;
}

/**
 * Every XP award the verified activity currently justifies. Pure, so the same input always yields the same keys.
 * `windowDays` limits how far back activity can still earn XP (null = all history, used once when an account is backfilled).
 * `paid` maps "source|session" to the key it was already paid under. A workout near midnight falls on another date when the person's time zone
 * changes; without this it would be paid again for that date.
 */
export function activityAwards(sessions: SessionLite[], cardio: CardioLite[], nutrition: NutritionIndex, tz: string, today: string, windowDays: number | null, paid: ReadonlyMap<string, string> = new Map()): XpAward[] {
  const elsewhere = (source: XpSource, id: string | undefined, key: string) => { const was = id === undefined ? undefined : paid.get(`${source}|${id}`); return was !== undefined && was !== key; };
  const from = windowDays === null ? '0000-00-00' : addDays(today, -windowDays);
  const out: XpAward[] = [];
  const counted = sessions.filter(isQualifyingWorkout).map((s) => ({ s, date: localParts(s.completedAt, tz).date }));
  // The first session of a day is the one that earned that day's award.
  const workoutDays = new Map<string, string | undefined>();
  const prByDay = new Map<string, { n: number; id?: string }>();
  for (const { s, date } of counted) {
    if (date < from || date > today) continue;
    if (!workoutDays.has(date) && !elsewhere('workout', s.id, `workout:${date}`)) workoutDays.set(date, s.id);
    if (s.prCount > 0 && !elsewhere('pr', s.id, `pr:${date}`)) { const p = prByDay.get(date); prByDay.set(date, { n: (p?.n ?? 0) + s.prCount, id: p ? p.id : s.id }); }
  }
  for (const [d, id] of workoutDays) out.push({ key: `workout:${d}`, source: 'workout', amount: XP.workout, label: 'Workout completed', date: d, sessionId: id });
  for (const [d, { n, id }] of prByDay) out.push({ key: `pr:${d}`, source: 'pr', amount: prXp(n), label: n === 1 ? 'New personal record' : `${Math.min(n, XP.prMaxCounted)}+ personal records`, date: d, sessionId: id });
  const verified = cardio.filter((c) => c.verified);
  const cardioDays = new Map<string, string | undefined>();
  for (const c of verified) if (c.durationSec >= XP.cardioMinSec && c.date >= from && c.date <= today && !cardioDays.has(c.date)) cardioDays.set(c.date, c.id);
  for (const [d, id] of cardioDays) out.push({ key: `cardio:${d}`, source: 'cardio', amount: XP.cardio, label: 'Cardio session', date: d, sessionId: id });
  // Weekly consistency looks at every active day, including ones just outside the window, so a week is judged whole.
  const active = new Map<string, string | undefined>();
  for (const { s, date } of counted) if (!active.has(date)) active.set(date, s.id);
  for (const c of verified) if (!active.has(c.date)) active.set(c.date, c.id);
  for (const w of weeksWithDays(active.keys(), XP.weekConsistencyDays)) {
    if (addDays(w, 6) < from || w > today) continue;
    const third = [...active.keys()].filter((d) => d >= w && d <= addDays(w, 6)).sort()[XP.weekConsistencyDays - 1];
    if (!elsewhere('consistency', active.get(third), `week3:${w}`)) out.push({ key: `week3:${w}`, source: 'consistency', amount: XP.weekConsistency, label: `Active ${XP.weekConsistencyDays}+ days in a week`, date: w, sessionId: active.get(third) });
  }
  const nFrom = windowDays === null ? '9999-99-99' : addDays(today, -XP.nutritionWindowDays);
  for (const d of nutrition.logged) if (d >= nFrom && d <= today) out.push({ key: `nutrition:${d}`, source: 'nutrition', amount: XP.nutritionDay, label: 'Food log completed', date: d });
  for (const m of nutrition.mobility ?? []) if (m.minutes >= 5 && m.date >= nFrom && m.date <= today) out.push({ key: `mobility:${m.date}`, source: 'mobility', amount: XP.mobilityDay, label: 'Mobility session', date: m.date });
  return out;
}

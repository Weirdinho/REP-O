import { CARDIO_ACTIVITIES } from '../types/cardio.ts';
import type {
  CardioActivity,
  CardioActivityInfo,
  CardioAnalytics,
  CardioGoals,
  CardioPeriodSummary,
  CardioSession,
  CardioSummary,
} from '../types/cardio.ts';
import { addDays, monthStartYmd, weekStartYmd } from './tz.ts';

export const ACTIVITY_BY_ID = new Map<CardioActivity, CardioActivityInfo>(CARDIO_ACTIVITIES.map((a) => [a.id, a]));
export const activityInfo = (id: CardioActivity): CardioActivityInfo => ACTIVITY_BY_ID.get(id) ?? ACTIVITY_BY_ID.get('other')!;
export const isActivity = (v: unknown): v is CardioActivity => typeof v === 'string' && ACTIVITY_BY_ID.has(v as CardioActivity);

const round = (n: number, d = 0) => {
  const k = 10 ** d;
  return Math.round(n * k) / k;
};

/** Pace (s/km) and speed (km/h) from distance and moving time. */
export function deriveMetrics(durationSec: number, distanceKm?: number): { paceSecPerKm?: number; speedKmh?: number } {
  if (!distanceKm || distanceKm <= 0 || durationSec <= 0) return {};
  return { paceSecPerKm: Math.round(durationSec / distanceKm), speedKmh: round((distanceKm / durationSec) * 3600, 2) };
}

/** Returns an error message when the numbers cannot be real, otherwise null. */
export function plausibilityError(activity: CardioActivity, durationSec: number, distanceKm?: number): string | null {
  const info = activityInfo(activity);
  if (distanceKm === undefined || distanceKm <= 0) return null;
  if (!info.usesDistance) return `${info.label} does not use distance. Leave distance empty.`;
  if (distanceKm > 500) return 'Distance looks too large. Check the value (it is in kilometres).';
  const kmh = (distanceKm / durationSec) * 3600;
  if (kmh > info.maxPlausibleKmh) {
    return `That distance in that time is faster than ${info.maxPlausibleKmh} km/h, which is not realistic for ${info.label.toLowerCase()}. Check the distance (km) and the time.`;
  }
  return null;
}

/** MET values follow the Compendium of Physical Activities (rounded). They are estimates. */
function runningMet(kmh: number): number {
  const table: Array<[number, number]> = [[8, 8.3], [9.7, 9.8], [10.8, 10.5], [11.3, 11], [12.1, 11.5], [12.9, 11.8], [13.8, 12.3], [14.5, 12.8], [16.1, 14.5], [17.7, 16]];
  let met = 6.5;
  for (const [speed, m] of table) if (kmh >= speed) met = m;
  return met;
}
function walkingMet(kmh: number): number {
  if (kmh < 3.2) return 2.0;
  if (kmh < 4.5) return 2.8;
  if (kmh < 5.3) return 3.5;
  if (kmh < 6) return 4.3;
  if (kmh < 7) return 5.0;
  return 7.0;
}
function cyclingMet(kmh: number): number {
  if (kmh < 16) return 4.0;
  if (kmh < 19.3) return 6.8;
  if (kmh < 22.5) return 8.0;
  if (kmh < 25.7) return 10.0;
  if (kmh < 32) return 12.0;
  return 15.8;
}

export function metFor(activity: CardioActivity, speedKmh?: number): number {
  const v = speedKmh ?? 0;
  switch (activity) {
    case 'running':
      return v > 0 ? runningMet(Math.max(v, 8)) : 9.8;
    case 'walking':
      return v > 0 ? walkingMet(v) : 3.5;
    case 'treadmill':
      return v > 0 ? (v < 7 ? walkingMet(v) : runningMet(Math.max(v, 8))) : 8.3;
    case 'cycling':
      return v > 0 ? cyclingMet(v) : 6.8;
    case 'stationary_cycling':
      return 7.0;
    case 'elliptical':
      return 5.0;
    case 'stair_climber':
      return 9.0;
    case 'rowing':
      return v >= 12 ? 8.5 : v >= 9 ? 7.0 : 4.8;
    case 'swimming':
      return v >= 2.5 ? 9.8 : v >= 1.5 ? 7.0 : 5.8;
    case 'jump_rope':
      return 11.8;
    case 'hiking':
      return 6.0;
    default:
      return 5.0;
  }
}

/** kcal = MET x body weight (kg) x hours. Always an estimate; never combined with entered values. */
export function estimateCalories(activity: CardioActivity, durationSec: number, weightKg: number, distanceKm?: number): number | undefined {
  if (!(weightKg >= 25) || durationSec <= 0) return undefined;
  const { speedKmh } = deriveMetrics(durationSec, distanceKm);
  return Math.round(metFor(activity, speedKmh) * weightKg * (durationSec / 3600));
}

// ---------- SUMMARIES ----------
type Slim = Pick<CardioSession, 'date' | 'durationSec' | 'distanceKm' | 'calories' | 'activity'>;
const empty = (): CardioPeriodSummary => ({ sessions: 0, minutes: 0, distanceKm: 0, calories: 0 });

function sumRange(sessions: Slim[], from: string, to: string): CardioPeriodSummary {
  const out = empty();
  for (const s of sessions) {
    if (s.date < from || s.date > to) continue;
    out.sessions += 1;
    out.minutes += s.durationSec / 60;
    out.distanceKm += s.distanceKm ?? 0;
    out.calories += s.calories ?? 0;
  }
  return { sessions: out.sessions, minutes: round(out.minutes), distanceKm: round(out.distanceKm, 2), calories: Math.round(out.calories) };
}

export function cardioSummary(sessions: Slim[], goals: CardioGoals, today: string): CardioSummary {
  const ws = weekStartYmd(today);
  const pws = addDays(ws, -7);
  const ms = monthStartYmd(today);
  const pmEnd = addDays(ms, -1);
  const pms = monthStartYmd(pmEnd);
  const week = sumRange(sessions, ws, addDays(ws, 6));
  const weekly = Array.from({ length: 12 }, (_, i) => {
    const start = addDays(ws, -7 * (11 - i));
    const p = sumRange(sessions, start, addDays(start, 6));
    return { weekStart: start, minutes: p.minutes, distanceKm: p.distanceKm, sessions: p.sessions };
  });
  const goalProgress: CardioSummary['goalProgress'] = {};
  if (goals.weeklyDistanceKm) goalProgress.distance = Math.min(1, week.distanceKm / goals.weeklyDistanceKm);
  if (goals.weeklyMinutes) goalProgress.minutes = Math.min(1, week.minutes / goals.weeklyMinutes);
  if (goals.weeklySessions) goalProgress.sessions = Math.min(1, week.sessions / goals.weeklySessions);
  return {
    week,
    previousWeek: sumRange(sessions, pws, addDays(pws, 6)),
    month: sumRange(sessions, ms, today),
    previousMonth: sumRange(sessions, pms, pmEnd),
    goals,
    goalProgress,
    weekly,
  };
}

export function cardioAnalytics(sessions: CardioSession[], today: string): CardioAnalytics {
  const byAct = new Map<CardioActivity, { sessions: number; minutes: number; distanceKm: number }>();
  for (const s of sessions) {
    const a = byAct.get(s.activity) ?? { sessions: 0, minutes: 0, distanceKm: 0 };
    a.sessions += 1;
    a.minutes += s.durationSec / 60;
    a.distanceKm += s.distanceKm ?? 0;
    byAct.set(s.activity, a);
  }
  const byActivity = [...byAct.entries()]
    .map(([activity, v]) => ({ activity, sessions: v.sessions, minutes: round(v.minutes), distanceKm: round(v.distanceKm, 1) }))
    .sort((a, b) => b.minutes - a.minutes);

  const personalBests: CardioAnalytics['personalBests'] = [];
  const paceTrend: CardioAnalytics['paceTrend'] = [];
  for (const { activity } of byActivity) {
    const info = activityInfo(activity);
    const withDist = sessions.filter((s) => s.activity === activity && (s.distanceKm ?? 0) > 0).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    if (withDist.length) {
      const longest = withDist.reduce((m, s) => ((s.distanceKm ?? 0) > (m.distanceKm ?? 0) ? s : m));
      personalBests.push({ activity, label: `Longest ${info.label.toLowerCase()}`, value: round(longest.distanceKm!, 2), unit: 'km', sessionId: longest.id, date: longest.date });
      // Pace/speed best only over efforts of at least 10 minutes, so a short sprint does not set an unrealistic best.
      const eligible = withDist.filter((s) => s.durationSec >= 600 && s.speedKmh);
      if (eligible.length) {
        const fastest = eligible.reduce((m, s) => ((s.speedKmh ?? 0) > (m.speedKmh ?? 0) ? s : m));
        if (info.paceStyle === 'pace' && fastest.paceSecPerKm) {
          personalBests.push({ activity, label: `Fastest ${info.label.toLowerCase()} pace`, value: round(fastest.paceSecPerKm / 60, 2), unit: 'min/km', sessionId: fastest.id, date: fastest.date });
        } else if (fastest.speedKmh) {
          personalBests.push({ activity, label: `Fastest ${info.label.toLowerCase()} speed`, value: round(fastest.speedKmh, 1), unit: 'km/h', sessionId: fastest.id, date: fastest.date });
        }
      }
      paceTrend.push({
        activity,
        points: withDist.slice(-30).map((s) => ({ date: s.date, paceSecPerKm: s.paceSecPerKm, speedKmh: s.speedKmh, distanceKm: s.distanceKm! })),
      });
    }
    const longestTime = sessions.filter((s) => s.activity === activity).reduce<CardioSession | null>((m, s) => (!m || s.durationSec > m.durationSec ? s : m), null);
    if (longestTime && !withDist.length) {
      personalBests.push({ activity, label: `Longest ${info.label.toLowerCase()} session`, value: round(longestTime.durationSec / 60), unit: 'min', sessionId: longestTime.id, date: longestTime.date });
    }
  }

  const ws = weekStartYmd(today);
  const avg = (fromWeeksAgo: number) => {
    let total = 0;
    for (let i = fromWeeksAgo; i < fromWeeksAgo + 4; i += 1) {
      const start = addDays(ws, -7 * i);
      total += sumRange(sessions, start, addDays(start, 6)).minutes;
    }
    return round(total / 4);
  };
  return { byActivity, personalBests, paceTrend, fourWeekChange: { currentAvgMinutes: avg(0), previousAvgMinutes: avg(4) } };
}

export function formatPace(secPerKm: number): string {
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${s === 60 ? m + 1 : m}:${String(s === 60 ? 0 : s).padStart(2, '0')}`;
}

/** Great-circle distance in km between two GPS fixes. */
export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371.0088;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface GpsFix {
  lat: number;
  lon: number;
  /** Horizontal accuracy in metres. */
  accuracy?: number;
  altitude?: number | null;
  /** ms epoch */
  at: number;
}

/**
 * Accumulates distance from raw GPS fixes. Drops fixes with poor accuracy and jumps that imply
 * an impossible speed, and ignores jitter below the accuracy radius, so stationary drift is not counted as distance.
 */
export function createGpsAccumulator(maxKmh: number) {
  let last: GpsFix | null = null;
  let distanceKm = 0;
  let elevationGainM = 0;
  let lastAlt: number | null = null;
  return {
    add(fix: GpsFix): boolean {
      if (fix.accuracy !== undefined && fix.accuracy > 30) return false;
      if (!last) {
        last = fix;
        lastAlt = fix.altitude ?? null;
        return true;
      }
      const d = haversineKm(last, fix);
      const dt = (fix.at - last.at) / 3_600_000;
      if (dt <= 0) return false;
      if (d / dt > maxKmh) return false;
      const jitter = Math.max(0.003, ((fix.accuracy ?? 10) / 1000) * 0.5);
      if (d < jitter) return false;
      distanceKm += d;
      last = fix;
      if (fix.altitude != null && lastAlt != null) {
        const rise = fix.altitude - lastAlt;
        if (rise > 3) {
          elevationGainM += rise;
          lastAlt = fix.altitude;
        } else if (rise < -3) lastAlt = fix.altitude;
      } else if (fix.altitude != null) lastAlt = fix.altitude;
      return true;
    },
    get distanceKm() {
      return distanceKm;
    },
    get elevationGainM() {
      return elevationGainM;
    },
  };
}

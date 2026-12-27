/** Pure form helpers for the native cardio screens: payload building, local date/time parsing, GPS fix mapping and copy. */
import type { CardioActivity, CardioTrackingMethod } from '../types/cardio.ts';
import { activityInfo } from './cardioMath.ts';
import type { GpsFix } from './cardioMath.ts';
import { parseDurationFields, parseOptionalNumber } from './cardioClient.ts';

export interface DetailValues {
  h: string;
  m: string;
  s: string;
  distance: string;
  incline: string;
  elevation: string;
  calories: string;
  notes: string;
}

export const emptyDetails = (): DetailValues => ({ h: '', m: '', s: '', distance: '', incline: '', elevation: '', calories: '', notes: '' });

/** Validates the form values and builds the POST /api/cardio body. The server still has the final word. */
export function buildCardioPayload(opts: {
  activity: CardioActivity;
  method: CardioTrackingMethod;
  startedAt: Date;
  values: DetailValues;
  pausedSec?: number;
  timezone?: string;
}): { payload: Record<string, unknown> } | { error: string } {
  const { activity, method, startedAt, values, pausedSec, timezone } = opts;
  const info = activityInfo(activity);
  const durationSec = parseDurationFields(values.h, values.m, values.s);
  if (durationSec === null) return { error: 'Duration must be made of positive numbers.' };
  if (durationSec < 60) return { error: 'Duration must be at least 1 minute.' };
  if (durationSec > 86_400) return { error: 'Duration cannot be more than 24 hours.' };
  const distance = info.usesDistance ? parseOptionalNumber(values.distance) : undefined;
  const incline = info.usesIncline ? parseOptionalNumber(values.incline) : undefined;
  const elevation = info.usesElevation ? parseOptionalNumber(values.elevation) : undefined;
  const calories = parseOptionalNumber(values.calories);
  if (distance === null) return { error: 'Distance must be a positive number of kilometres.' };
  if (incline === null || (incline !== undefined && incline > 40)) return { error: 'Incline must be between 0 and 40 %.' };
  if (elevation === null) return { error: 'Elevation gain must be a positive number of metres.' };
  if (calories === null) return { error: 'Calories must be a positive number.' };
  if (Number.isNaN(startedAt.getTime())) return { error: 'Choose a valid start date and time.' };
  return {
    payload: {
      activity,
      method,
      startedAt: startedAt.toISOString(),
      durationSec,
      ...(pausedSec ? { pausedSec } : {}),
      ...(distance !== undefined ? { distanceKm: distance } : {}),
      ...(incline !== undefined ? { inclinePercent: incline } : {}),
      ...(elevation !== undefined ? { elevationGainM: elevation } : {}),
      ...(calories !== undefined ? { calories } : {}),
      notes: values.notes.trim(),
      ...(timezone ? { timezone } : {}),
    },
  };
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** Local calendar date as YYYY-MM-DD. */
export const toYmd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** Local time as HH:MM (24 h). */
export const toHm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/** Parses a local "YYYY-MM-DD" + "HH:MM" pair. Rejects impossible dates (31 Feb), bad times and the future. */
export function parseLocalDateTime(dateText: string, timeText: string, now: Date = new Date()): { date: Date } | { error: string } {
  const d = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(dateText.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(timeText.trim());
  if (!d) return { error: 'Enter the date as YYYY-MM-DD, for example 2026-03-28.' };
  if (!t) return { error: 'Enter the time as HH:MM (24 hour), for example 07:30.' };
  const [y, mo, da, hh, mm] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])];
  if (hh > 23 || mm > 59) return { error: 'That time does not exist. Use 00:00 to 23:59.' };
  const date = new Date(y, mo - 1, da, hh, mm, 0, 0);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== da) return { error: 'That date does not exist.' };
  if (date.getTime() > now.getTime() + 60_000) return { error: 'The start cannot be in the future.' };
  if (now.getTime() - date.getTime() > 366 * 86_400_000) return { error: 'Sessions can be logged up to a year back.' };
  return { date };
}

/** Largest horizontal accuracy radius (m) that createGpsAccumulator still counts. */
export const GPS_MAX_ACCURACY_M = 30;

/** Maps an expo-location fix (coords + timestamp) to the accumulator's shape. Null/negative accuracy means unknown. */
export function gpsFixFromLocation(
  coords: { latitude: number; longitude: number; accuracy?: number | null; altitude?: number | null },
  timestamp?: number | null,
  nowMs: number = Date.now()
): GpsFix {
  return {
    lat: coords.latitude,
    lon: coords.longitude,
    accuracy: coords.accuracy != null && coords.accuracy >= 0 ? coords.accuracy : undefined,
    altitude: coords.altitude ?? null,
    at: timestamp && timestamp > 0 ? timestamp : nowMs,
  };
}

export type GpsProblem = 'denied' | 'blocked' | 'services_off' | 'unavailable' | 'weak' | 'no_fix';

export function gpsProblemMessage(p: GpsProblem, accuracy?: number): { text: string; fatal: boolean } {
  switch (p) {
    case 'denied':
      return { text: 'Location permission was not granted, so GPS tracking cannot run. You can continue with the timer and enter the distance at the end.', fatal: true };
    case 'blocked':
      return { text: 'Location is blocked for REPWISE. Turn it on in Settings, or continue with the timer and enter the distance at the end.', fatal: true };
    case 'services_off':
      return { text: 'Location services are switched off on this device. Turn them on in Settings, or continue with the timer.', fatal: true };
    case 'unavailable':
      return { text: 'GPS is not available right now. You can continue with the timer instead.', fatal: true };
    case 'weak':
      return { text: `Weak GPS signal (accuracy about ±${Math.round(accuracy ?? GPS_MAX_ACCURACY_M)} m). Distance is not counted until the signal improves. Move to an open area.`, fatal: false };
    default:
      return { text: 'Waiting for a GPS signal. Try moving outdoors with a clear view of the sky. Tracking keeps trying.', fatal: false };
  }
}

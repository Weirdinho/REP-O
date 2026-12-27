/** Client-side helpers for cardio sessions: timestamp-based timer, recovery storage, input parsing, formatting. Pure where possible. */
import type { CardioActivity, CardioTrackingMethod } from '../types/cardio.ts';
import { formatPace } from './cardioMath.ts';

export interface ActiveCardio {
  activity: CardioActivity;
  method: Extract<CardioTrackingMethod, 'timer' | 'gps'>;
  /** ms epoch when the person pressed Start. */
  startedAtMs: number;
  /** ms epoch when the current pause began, or null while running. */
  pausedAtMs: number | null;
  /** Total ms spent paused before the current pause. */
  pausedTotalMs: number;
  /** GPS only: distance and elevation recorded so far (km, m). */
  distanceKm: number;
  elevationGainM: number;
}

export const ACTIVE_KEY = 'repwise:cardio:active:v1';

export function startActive(activity: CardioActivity, method: ActiveCardio['method'], now: number): ActiveCardio {
  return { activity, method, startedAtMs: now, pausedAtMs: null, pausedTotalMs: 0, distanceKm: 0, elevationGainM: 0 };
}

export function pauseActive(s: ActiveCardio, now: number): ActiveCardio {
  return s.pausedAtMs === null ? { ...s, pausedAtMs: Math.max(now, s.startedAtMs) } : s;
}

export function resumeActive(s: ActiveCardio, now: number): ActiveCardio {
  if (s.pausedAtMs === null) return s;
  return { ...s, pausedAtMs: null, pausedTotalMs: s.pausedTotalMs + Math.max(0, now - s.pausedAtMs) };
}

/** Total paused ms including a pause that is still open. */
export function pausedMs(s: ActiveCardio, now: number): number {
  return s.pausedTotalMs + (s.pausedAtMs !== null ? Math.max(0, now - s.pausedAtMs) : 0);
}

/** Moving (not paused) time in whole seconds. Computed from timestamps, so it never drifts in a background tab. */
export function movingSec(s: ActiveCardio, now: number): number {
  return Math.max(0, Math.floor((Math.max(now, s.startedAtMs) - s.startedAtMs - pausedMs(s, now)) / 1000));
}

export function pausedSec(s: ActiveCardio, now: number): number {
  return Math.round(pausedMs(s, now) / 1000);
}

export function formatClock(totalSec: number): string {
  const t = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** "1 h 05 min", "42 min", "45 s". */
export function formatDurationShort(totalSec: number): string {
  const t = Math.max(0, Math.round(totalSec));
  if (t < 60) return `${t} s`;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${m} min`;
}

/** Parses h/m/s text fields (blank = 0). Returns null when any field is not a non-negative number. */
export function parseDurationFields(h: string, m: string, s: string): number | null {
  const parts = [h, m, s].map((v) => (v.trim() === '' ? 0 : Number(v)));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
}

export function splitDuration(totalSec: number): { h: string; m: string; s: string } {
  const t = Math.max(0, Math.round(totalSec));
  return { h: String(Math.floor(t / 3600)), m: String(Math.floor((t % 3600) / 60)), s: String(t % 60) };
}

/** Optional positive number from a text field: '' -> undefined, invalid -> null. */
export function parseOptionalNumber(v: string): number | undefined | null {
  const t = v.trim().replace(',', '.');
  if (t === '') return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Value for an <input type="datetime-local"> in local time. */
export function toLocalInputValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function pace(durationSec: number, distanceKm: number | undefined): string | null {
  if (!distanceKm || distanceKm <= 0 || durationSec <= 0) return null;
  return formatPace(durationSec / distanceKm);
}

export function gpsErrorMessage(code: number): { text: string; fatal: boolean } {
  switch (code) {
    case 1:
      return { text: 'Location permission was denied, so GPS tracking cannot run. You can allow location for this site in your browser settings, or continue with the timer and enter the distance at the end.', fatal: true };
    case 2:
      return { text: 'Your device could not determine its location right now. Move to an open area and try again, or continue with the timer.', fatal: false };
    case 3:
      return { text: 'Waiting for a GPS signal is taking longer than expected. Try moving outdoors with a clear view of the sky. Tracking keeps trying.', fatal: false };
    default:
      return { text: 'GPS is not available on this device. You can use the timer instead.', fatal: true };
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Validates data read back from storage so a corrupted value can never crash the page. */
export function parseStoredActive(raw: string | null, now: number): ActiveCardio | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<ActiveCardio>;
    if (!o || typeof o.activity !== 'string' || (o.method !== 'timer' && o.method !== 'gps')) return null;
    if (!isNum(o.startedAtMs) || o.startedAtMs > now + 60_000 || now - o.startedAtMs > 24 * 3_600_000) return null;
    if (!isNum(o.pausedTotalMs) || o.pausedTotalMs < 0) return null;
    if (o.pausedAtMs !== null && !isNum(o.pausedAtMs)) return null;
    return {
      activity: o.activity as CardioActivity,
      method: o.method,
      startedAtMs: o.startedAtMs,
      pausedAtMs: o.pausedAtMs ?? null,
      pausedTotalMs: o.pausedTotalMs,
      distanceKm: isNum(o.distanceKm) && o.distanceKm >= 0 ? o.distanceKm : 0,
      elevationGainM: isNum(o.elevationGainM) && o.elevationGainM >= 0 ? o.elevationGainM : 0,
    };
  } catch {
    return null;
  }
}

export function loadActive(now = Date.now()): ActiveCardio | null {
  try {
    return parseStoredActive(window.localStorage.getItem(ACTIVE_KEY), now);
  } catch {
    return null;
  }
}

export function saveActive(s: ActiveCardio): void {
  try {
    window.localStorage.setItem(ACTIVE_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: the session still works, it just is not recoverable */
  }
}

export function clearActive(): void {
  try {
    window.localStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* ignore */
  }
}

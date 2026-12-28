import { addDays, dayDiff, localDate } from './tz.ts';
import { isQualifyingWorkout, type SessionLite } from './engagement.ts';
import type { DuelFormat } from '../data/duelFormats.ts';

/** Largest gap between a workout's own time and the time the server stored it. Covers a phone that was offline for a while; stops back-filling the past. */
export const MAX_SYNC_DELAY_MS = 36 * 3_600_000;
export const VOLUME_SCORE_CAP = 150;
export const PR_SCORE_CAP = 5;
export const BASELINE_DAYS = 28;
export const MIN_BASELINE_WORKOUTS = 3;

export interface DuelBaseline {
  /** Average training volume per day over the 28 days before the start. */
  volumePerDay: number;
  baselineWorkouts: number;
  /** Planned training days per week from the profile, copied at acceptance. */
  plannedPerWeek: number;
  experience: string;
  /** Qualifying workouts in the 8 weeks before the start. */
  recentWorkouts: number;
}
export interface DuelWindow { startDate: string; endDate: string; startedAt: Date; tz: string; /** Only for tests. */ now?: number }

const toMs = (d: string | Date) => new Date(d).getTime();

/**
 * Workouts that count: finished inside the window on the person's own calendar, real (5+ minutes, 3+ sets), and stored by
 * the server no earlier than the challenge start and not long after they were finished.
 */
export function countedSessions(sessions: SessionLite[], w: DuelWindow): SessionLite[] {
  return sessions.filter((s) => {
    if (!isQualifyingWorkout(s)) return false;
    const done = toMs(s.completedAt);
    if (done > (w.now ?? Date.now()) + 60_000) return false;
    const day = localDate(s.completedAt, w.tz);
    if (day < w.startDate || day > w.endDate) return false;
    if (!s.savedAt) return false; // saved before the challenge existed
    const saved = toMs(s.savedAt);
    return saved >= w.startedAt.getTime() && saved - done <= MAX_SYNC_DELAY_MS;
  });
}

export interface DuelScore { score: number; workoutDays: number; sessions: number; detail: string }

export function scoreDuel(format: DuelFormat, sessions: SessionLite[], w: DuelWindow, base: DuelBaseline, days: number): DuelScore {
  const counted = countedSessions(sessions, w);
  const dayset = new Set(counted.map((s) => localDate(s.completedAt, w.tz)));
  const workoutDays = dayset.size;
  const out = (score: number, detail: string): DuelScore => ({ score: Math.round(score * 10) / 10, workoutDays, sessions: counted.length, detail });
  switch (format) {
    case 'workouts':
      return out(workoutDays, `${workoutDays} ${workoutDays === 1 ? 'day' : 'days'} trained`);
    case 'schedule': {
      const planned = Math.max(1, Math.round((Math.min(7, Math.max(1, base.plannedPerWeek)) * days) / 7));
      return out(Math.min(100, (100 * workoutDays) / planned), `${Math.min(workoutDays, planned)} of ${planned} planned days`);
    }
    case 'volume': {
      const vol = counted.reduce((n, s) => n + (s.totalVolumeKg || 0), 0);
      const usual = Math.max(1, base.volumePerDay) * days;
      return out(Math.min(VOLUME_SCORE_CAP, (100 * vol) / usual), `${Math.round(vol).toLocaleString('en-US')} kg vs about ${Math.round(usual).toLocaleString('en-US')} kg usual`);
    }
    case 'prs': {
      const n = Math.min(PR_SCORE_CAP, counted.reduce((a, s) => a + (s.prCount || 0), 0));
      return out(n, `${n} ${n === 1 ? 'record' : 'records'}`);
    }
  }
}

/** Who is ahead. Scores closer than half a point (or both zero) are a draw, and a winner needs at least one real workout. */
export function decideWinner(a: { id: string; score: DuelScore }, b: { id: string; score: DuelScore }): { winnerId: string | null; reason: 'win' | 'draw' | 'no-activity' } {
  if (a.score.sessions === 0 && b.score.sessions === 0) return { winnerId: null, reason: 'no-activity' };
  if (Math.abs(a.score.score - b.score.score) < 0.5) return { winnerId: null, reason: 'draw' };
  const w = a.score.score > b.score.score ? a : b;
  return w.score.sessions === 0 ? { winnerId: null, reason: 'draw' } : { winnerId: w.id, reason: 'win' };
}

/** Whether a person can take part in a format, with a message when not. Pure so both the invite and the accept use the same rules. */
export function eligibility(format: DuelFormat, mine: DuelBaseline, theirs?: DuelBaseline): { ok: true } | { ok: false; reason: string } {
  if (format === 'volume') {
    if (mine.baselineWorkouts < MIN_BASELINE_WORKOUTS) return { ok: false, reason: 'Beat your usual needs at least 3 logged workouts in the 4 weeks before the start, so there is a normal to compare with.' };
    if (theirs && theirs.baselineWorkouts < MIN_BASELINE_WORKOUTS) return { ok: false, reason: 'Your friend does not have 3 logged workouts in the last 4 weeks yet, so Beat your usual is not available. Try Most workouts.' };
  }
  if (format === 'prs') {
    if (theirs && theirs.experience !== mine.experience) return { ok: false, reason: 'Personal records is only offered between people with the same experience level, because newer lifters set records more easily. Try Most workouts or Stick to your plan.' };
    if (mine.recentWorkouts < 3) return { ok: false, reason: 'Personal records needs at least 3 logged workouts in the last 8 weeks.' };
    if (theirs && theirs.recentWorkouts < 3) return { ok: false, reason: 'Your friend has fewer than 3 logged workouts in the last 8 weeks, so Personal records is not available.' };
  }
  return { ok: true };
}

export const remainingDays = (endDate: string, today: string): number => Math.max(0, dayDiff(today, endDate) + 1);
export const windowEnd = (startDate: string, days: number): string => addDays(startDate, days - 1);

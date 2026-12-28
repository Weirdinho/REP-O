/** Friend challenge formats. Every one is scored from the two people's saved workouts, and each is built so experience and body size do not decide it. */
export type DuelFormat = 'workouts' | 'schedule' | 'volume' | 'prs';

export interface DuelFormatInfo {
  id: DuelFormat;
  name: string;
  tagline: string;
  /** How the score is worked out, in plain words, shown before anyone accepts. */
  scoring: string;
  unit: string;
  /** Why it is fair. */
  fairness: string;
  /** What each person must have for this format to be offered. */
  requires: string;
  /** Highest score possible; bars use it. */
  max?: number;
}

export const DUEL_FORMATS: DuelFormatInfo[] = [
  { id: 'workouts', name: 'Most workouts', tagline: 'Who trains on more days?', unit: 'workouts', scoring: 'Each day with a real workout (at least 5 minutes and 3 sets) counts once. Two sessions on the same day count as one.', fairness: 'Anyone can train regardless of strength or experience, and splitting a session cannot add points.', requires: 'Nothing extra.' },
  { id: 'schedule', name: 'Stick to your plan', tagline: 'Who keeps their own schedule better?', unit: '% of plan', max: 100, scoring: 'Your score is the share of your own planned training days you actually trained, using the days per week in your profile when the challenge starts. Training more than planned does not raise it above 100%.', fairness: 'Someone planning 3 days and someone planning 5 are each measured against their own plan.', requires: 'Nothing extra. Draws are common here and that is fine.' },
  { id: 'volume', name: 'Beat your usual', tagline: 'Who lifts more compared with their own normal?', unit: '% of usual', max: 150, scoring: 'Your total training volume in the challenge compared with your own average over the 4 weeks before it. 100% means you matched your usual. The score stops at 150% so nobody is rewarded for overdoing it.', fairness: 'It compares you with yourself, so a smaller or newer lifter can beat a stronger one.', requires: 'At least 3 logged workouts in the 4 weeks before the start, for both people.' },
  { id: 'prs', name: 'Personal records', tagline: 'Who sets more new personal bests?', unit: 'records', max: 5, scoring: 'A record counts when you beat a lift you logged earlier. A first-ever log of an exercise is a starting point, not a record. At most 5 count.', fairness: 'Newer lifters set records more easily, so this format is only offered between people with the same experience level in their profiles.', requires: 'Both people have the same experience level, and at least 3 logged workouts in the last 8 weeks.' },
];
export const DUEL_FORMAT_BY_ID = new Map(DUEL_FORMATS.map((f) => [f.id, f]));
export const DUEL_MIN_DAYS = 3;
export const DUEL_MAX_DAYS = 30;
export const DUEL_DEFAULT_DAYS = 7;
/** XP for finishing a friend challenge. Winning pays nothing extra, so there is nothing to gain by trading wins. */
export const DUEL_XP = 20;
export const DUEL_MAX_ACTIVE = 3;
export const DUEL_MAX_PENDING_SENT = 5;
export const DUEL_INVITE_DAYS = 3;

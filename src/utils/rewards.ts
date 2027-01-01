/**
 * What a finished session earned, in words. Shared by the server, which decides and stores it (services/rewards.ts), and both apps, which
 * only show it. The rule for earning is isQualifyingWorkout in utils/engagement.ts.
 */
import type { Celebration, RewardSummary } from '../types/engagement.ts';
import type { PersonalRecord } from '../types/repwise.ts';
import { MIN_WORKOUT_SEC, MIN_WORKOUT_SETS, isQualifyingWorkout } from './engagement.ts';
import { totalIn, unitName } from './units.ts';
import { XP } from './xp.ts';

export type NoXpReason = 'already_today' | 'too_old' | 'manual_cardio' | 'short_cardio' | 'cardio_today';

/** Why a session earned no session XP. Somebody who trained and got nothing is always told the reason. */
export function rewardNote(reason: NoXpReason): string {
  switch (reason) {
    case 'already_today': return `You already earned the ${XP.workout} XP for training on this day. This workout is in your history too, and it counts toward your badges.`;
    case 'too_old': return `This workout is from more than ${XP.windowDays} days ago. It counts toward your badges and history, but XP is only given for recent training.`;
    case 'cardio_today': return `You already earned the ${XP.cardio} XP for cardio on this day. This session is saved too, and it counts toward your distance and time.`;
    case 'manual_cardio': return 'Cardio you type in is kept in your history. XP needs the timer or GPS.';
    case 'short_cardio': return `Cardio earns XP from ${XP.cardioMinSec / 60} minutes, once a day.`;
  }
}

// ---------- the minimum for a workout ----------
const MINUTES = MIN_WORKOUT_SEC / 60;
const sets = (n: number) => `${n} completed ${n === 1 ? 'set' : 'sets'}`;
/** To the second and never rounded up: 4:59 must not read as the 5 minutes it missed. */
const lasted = (sec: number) => { const t = Math.max(0, Math.floor(sec)), m = Math.floor(t / 60), s = t % 60; return [m > 0 || s === 0 ? `${m} min` : '', s > 0 ? `${s} s` : ''].filter(Boolean).join(' '); };
type Size = { durationSec: number; totalSets: number };
const short = (w: Size) => w.durationSec < MIN_WORKOUT_SEC, few = (w: Size) => w.totalSets < MIN_WORKOUT_SETS;

/** One sentence for each minimum a finished workout did not meet. Empty exactly when isQualifyingWorkout() is true. */
export const missedMinimums = (w: Size): string[] => [
  ...(short(w) ? [`It lasted ${lasted(w.durationSec)}. A workout needs at least ${MINUTES} minutes.`] : []),
  ...(few(w) ? [`It has ${sets(w.totalSets)}, warm-ups not counted. A workout needs at least ${MIN_WORKOUT_SETS}.`] : []),
];
export const KEPT = 'Your workout is saved in your history with every exercise, set, rep and weight.';

/** Asked before finishing, while there is still time to do something about it. Null when the workout will count. */
export const minimumWarning = (w: Size): { title: string; body: string } | null =>
  isQualifyingWorkout(w) ? null : {
    title: 'Finish without XP?',
    body: `To earn XP and count toward badges, a workout needs ${[...(short(w) ? [`at least ${MINUTES} minutes (so far ${lasted(w.durationSec)})`] : []), ...(few(w) ? [`at least ${MIN_WORKOUT_SETS} completed sets (so far ${w.totalSets})`] : [])].join(' and ')}. Keep going, or finish now and keep it in your history.`,
  };

// ---------- what the finish screens show ----------
/** Heading above the records of a workout. A first lift is called that, not a record: it beat nothing and earns no record XP. */
export function recordsTitle(prs: ReadonlyArray<Pick<PersonalRecord, 'first'>>): string {
  const first = prs.filter((p) => p.first).length, beaten = prs.length - first;
  const firsts = first === 1 ? 'first number to beat' : 'first numbers to beat';
  return beaten === 0 ? `Your ${firsts}` : `${beaten === 1 ? 'New personal record!' : `${beaten} new personal records!`}${first ? ` And ${first} ${firsts}.` : ''}`;
}

/** Headline of a workout below the minimum. */
export const NOTHING = 'No XP or badge progress';

export interface RewardView {
  /** "+60 XP", or what it says when there is none. */
  headline: string;
  /** Where the level bar starts before it fills up to its new place (0-1). */
  from: number;
  levelUp: string | null;
  toNext: string;
  next: { name: string; detail: string; count: string; fraction: number } | null;
  /** The reasons there was no XP. */
  reasons: string[];
  /** What happened to the workout itself when it did not count. */
  kept: string | null;
}

/** Both apps show the same words and numbers. Everything comes from the server's answer; nothing is worked out again here. Null while it is still owed. */
export function rewardView(r: RewardSummary, opts: { number?: (n: number) => string } = {}): RewardView | null {
  if (r.status !== 'done' || !r.level) return null;
  const n = opts.number ?? ((x: number) => x.toLocaleString()), l = r.level, up = r.levelAfter > r.levelBefore;
  return {
    headline: r.xpGained > 0 ? `+${n(r.xpGained)} XP` : r.missed?.length ? NOTHING : 'No XP this time',
    from: up || l.maxed ? 0 : Math.max(0, (l.xpIntoLevel - r.xpGained) / Math.max(1, l.xpForLevel)),
    levelUp: up ? `Level up! You are now level ${r.levelAfter}, ${l.title}.` : null,
    toNext: l.maxed ? 'Top level reached' : `${n(l.nextLevelXp - l.xp)} XP to level ${l.level + 1}`,
    next: r.next ? {
      name: r.next.name, detail: r.next.detail, fraction: r.next.fraction,
      count: r.next.progress !== undefined && r.next.target !== undefined ? `${n(totalIn(r.next.progress, r.next.unit ?? ''))} of ${n(totalIn(r.next.target, r.next.unit ?? ''))}${r.next.unit ? ` ${unitName(r.next.unit)}` : ''}` : '',
    } : null,
    reasons: r.missed?.length ? r.missed : r.note ? [r.note] : [],
    kept: r.missed?.length ? KEPT : null,
  };
}

/** Asks for rewards that were still owed when the workout was saved: soon, then less often, then not at all (Home shows them later). Returns a stop function. */
export function pollRewards(get: () => Promise<{ rewards: RewardSummary | null }>, onDone: (r: RewardSummary) => void, onGiveUp: () => void, delays = [1500, 4000, 10_000, 20_000]): () => void {
  let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
  const next = (i: number) => {
    if (i >= delays.length) return onGiveUp();
    timer = setTimeout(() => {
      get().then((r) => r.rewards, () => null).then((r) => { if (!stopped) { if (r?.status === 'done') onDone(r); else next(i + 1); } });
    }, delays[i]);
  };
  next(0);
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}

/** Client ids of workouts whose finish screen is open. That screen shows the rewards, so the sync message does not repeat them. */
export const onFinishScreen = new Set<string>();

// ---------- shown once ----------
/** Rewards already celebrated on a finish screen. The celebration sheet asks here, so the same badge is not announced twice. Per visit; the server keeps the lasting record. */
const shown = new Set<string>();
export const markCelebrated = (ids: string[]): void => ids.forEach((id) => shown.add(id));
export const notYetCelebrated = (c: Celebration): boolean => !shown.has(c.id);

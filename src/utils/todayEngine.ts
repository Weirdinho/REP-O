/**
 * "What should I do today?" Pure and deterministic. It only ever recommends a plan the person already has: it never invents a
 * workout, and it never changes weights or sets (those come from the progression engine and the programme rules). Recovery
 * comes from the existing readiness assessment. The rules, in order:
 *   1. No finished profile or no plan -> set up.
 *   2. Already trained today -> done.
 *   3. A plan scheduled today -> train it (swapped for another scheduled plan if the first was trained yesterday, or if
 *      readiness asks for different muscles); readiness can soften it to "lighter" or suggest rest.
 *   4. Nothing scheduled -> rest, unless the weekly target is not met and yesterday was a rest day, then one OPTIONAL session.
 * A missed session is mentioned but never doubled up on: there is no catch-up.
 */
import { addDays, dayDiff, weekStartYmd, weekdayAbbr } from './tz.ts';

export interface TodayPlan { id: string; title: string; scheduledDays: string[]; exerciseCount: number; durationMin: number; muscles: string[]; kind?: string;
  /** Local date the plan was created. A plan cannot be "missed" on a day before it existed. */
  createdDate?: string }
export interface TodaySession { planId?: string; localDate: string; title?: string }
export interface TodayReadiness { status: 'ready' | 'caution' | 'rest_suggested' | 'insufficient_data'; guidance: string; reasons: string[]; suggestedMuscles?: string[] }
export interface TodayProgramme { planId: string; week: number; phase: 'build' | 'deload'; label: string; guidance: string }

export interface TodayInput {
  today: string;
  profileComplete: boolean;
  targetDaysPerWeek: number;
  plans: TodayPlan[];
  /** Recent sessions (about the last 14 days is enough). */
  sessions: TodaySession[];
  readiness: TodayReadiness | null;
  programme: TodayProgramme | null;
}

export type TodayAction = 'set_up' | 'done' | 'train' | 'train_lighter' | 'optional' | 'rest';

export interface TodayWorkout {
  planId: string; title: string; muscles: string[]; exerciseCount: number; durationMin: number;
  /** True when readiness or recent training says to ease off (fewer sets, stop short of failure). */
  lighter: boolean;
  programmeNote?: string;
}

export interface TodayDecision {
  action: TodayAction;
  headline: string;
  /** One to three short reasons. */
  reasons: string[];
  workout: TodayWorkout | null;
  /** Other existing plans the person could pick instead. */
  alternatives: Array<{ planId: string; title: string; muscles: string[] }>;
  weekly: { done: number; target: number; remaining: number; weekStart: string };
  missed: { date: string; weekday: string; title: string } | null;
  next: { date: string; weekday: string; title: string } | null;
}

const clampTarget = (n: number) => (Number.isFinite(n) ? Math.min(7, Math.max(1, Math.round(n))) : 3);
const overlap = (a: string[], b: string[]) => a.some((m) => b.includes(m));

export function decideToday(input: TodayInput): TodayDecision {
  const { today, plans, sessions } = input;
  const target = clampTarget(input.targetDaysPerWeek);
  const weekStart = weekStartYmd(today);
  const daysThisWeek = new Set(sessions.filter((s) => s.localDate >= weekStart && s.localDate <= today).map((s) => s.localDate));
  const done = daysThisWeek.size;
  const weekly = { done, target, remaining: Math.max(0, target - done), weekStart };
  const wd = weekdayAbbr(today);
  const yesterday = addDays(today, -1);

  const lastTrained = (planId: string): string | null => sessions.filter((s) => s.planId === planId).map((s) => s.localDate).sort().at(-1) ?? null;
  const planSort = (a: TodayPlan, b: TodayPlan) => (lastTrained(a.id) ?? '').localeCompare(lastTrained(b.id) ?? '') || a.title.localeCompare(b.title);
  const usable = plans.filter((p) => p.exerciseCount > 0);

  const nextScheduled = (): TodayDecision['next'] => {
    for (let i = 1; i <= 7; i++) {
      const d = addDays(today, i);
      const day = weekdayAbbr(d);
      const p = usable.filter((x) => x.scheduledDays.includes(day)).sort(planSort)[0];
      if (p) return { date: d, weekday: day, title: p.title };
    }
    return null;
  };

  // A scheduled day in the last three days with no session at all. Mentioned only; never made up for.
  let missed: TodayDecision['missed'] = null;
  for (let i = 1; i <= 3 && !missed; i++) {
    const d = addDays(today, -i);
    if (daysThisWeek.has(d) || sessions.some((s) => s.localDate === d)) continue;
    const p = usable.filter((x) => x.scheduledDays.includes(weekdayAbbr(d)) && (!x.createdDate || d >= x.createdDate)).sort(planSort)[0];
    if (p) missed = { date: d, weekday: weekdayAbbr(d), title: p.title };
  }

  const base = { weekly, missed, next: nextScheduled(), alternatives: [] as TodayDecision['alternatives'] };
  const alt = (except?: string) => usable.filter((p) => p.id !== except).sort(planSort).slice(0, 4).map((p) => ({ planId: p.id, title: p.title, muscles: p.muscles }));
  const toWorkout = (p: TodayPlan, lighter: boolean): TodayWorkout => {
    const prog = input.programme && input.programme.planId === p.id ? input.programme : null;
    return {
      planId: p.id, title: p.title, muscles: p.muscles, exerciseCount: p.exerciseCount, durationMin: p.durationMin,
      lighter: lighter || prog?.phase === 'deload',
      ...(prog ? { programmeNote: `${prog.label}. ${prog.guidance}` } : {}),
    };
  };

  if (!input.profileComplete || usable.length === 0) {
    return {
      ...base, action: 'set_up',
      headline: !input.profileComplete ? 'Finish setting up to get a plan for today' : 'Create your first workout plan',
      reasons: [!input.profileComplete ? 'Your goal, schedule and equipment decide what REPWISE suggests.' : 'You have no workout plan yet. Build one in a minute and today\'s suggestion will appear here.'],
      workout: null,
    };
  }

  if (daysThisWeek.has(today)) {
    return {
      ...base, action: 'done', headline: 'Done for today', workout: null, alternatives: alt(),
      reasons: [`${weekly.done} of ${weekly.target} sessions this week.`, base.next ? `Next up: ${base.next.title} on ${base.next.weekday}.` : 'Rest up and recover.'],
    };
  }

  const rd = input.readiness && input.readiness.status !== 'insufficient_data' ? input.readiness : null;
  const scheduledToday = usable.filter((p) => p.scheduledDays.includes(wd)).sort(planSort);
  const trainedYesterday = sessions.some((s) => s.localDate === yesterday);
  const lastThree = [1, 2, 3].every((i) => sessions.some((s) => s.localDate === addDays(today, -i)));
  const reasons: string[] = [];

  if (lastThree) {
    return {
      ...base, action: 'rest', headline: 'Take a rest day', workout: null, alternatives: alt(),
      reasons: ['You have trained three days in a row.', 'A day off helps your muscles recover and your next session go better.'],
    };
  }

  if (scheduledToday.length > 0) {
    let pick = scheduledToday[0];
    // The plan trained longest ago comes first, so a plan trained yesterday is only picked when it is the only one scheduled.
    let lighter = lastTrained(pick.id) === yesterday;
    if (lighter && reasons.length === 0) reasons.push('You trained this plan yesterday, so keep today lighter.');

    if (rd?.status === 'rest_suggested') {
      return {
        ...base, action: 'rest', headline: 'Your body is asking for a rest day', workout: toWorkout(pick, true), alternatives: alt(pick.id),
        reasons: [...rd.reasons.slice(0, 2), 'You can still do a lighter version if you feel good.'].slice(0, 3),
      };
    }
    if (rd?.guidance === 'train_other_muscle_group' && rd.suggestedMuscles?.length && !overlap(pick.muscles, rd.suggestedMuscles)) {
      const swap = usable.filter((p) => p.id !== pick.id && overlap(p.muscles, rd.suggestedMuscles!) && !overlap(p.muscles, pick.muscles)).sort(planSort)[0];
      if (swap) {
        reasons.unshift(`${pick.title} works muscles that are still recovering, so ${swap.title} fits better today.`);
        pick = swap;
      }
    }
    if (rd && (rd.status === 'caution' || rd.guidance === 'reduce_volume' || rd.guidance === 'lighter_session')) {
      lighter = true;
      if (rd.reasons[0]) reasons.push(rd.reasons[0]);
    }
    if (reasons.length === 0) reasons.push(`${pick.title} is scheduled for ${wd}.`);
    const w = toWorkout(pick, lighter);
    if (w.programmeNote) reasons.push(w.programmeNote);
    if (missed) reasons.push(`You missed ${missed.title} on ${missed.weekday}. No need to catch up.`);
    return {
      ...base, action: w.lighter ? 'train_lighter' : 'train', workout: w, alternatives: alt(pick.id),
      headline: w.lighter ? `Today: ${pick.title}, a lighter session` : `Today: ${pick.title}`,
      reasons: reasons.slice(0, 3),
    };
  }

  // Nothing scheduled today.
  if (weekly.remaining === 0) {
    return { ...base, action: 'rest', headline: 'Rest day', workout: null, alternatives: alt(), reasons: [`You have hit your ${target} sessions this week.`, base.next ? `Next up: ${base.next.title} on ${base.next.weekday}.` : 'Enjoy the recovery.'] };
  }
  if (trainedYesterday || rd?.status === 'rest_suggested') {
    return {
      ...base, action: 'rest', headline: 'Rest day', workout: null, alternatives: alt(),
      reasons: [rd?.status === 'rest_suggested' ? (rd.reasons[0] ?? 'Your recent training suggests resting.') : 'You trained yesterday and nothing is scheduled today.', base.next ? `Next up: ${base.next.title} on ${base.next.weekday}.` : 'Recovery is part of the plan.'],
    };
  }
  // One optional session: the programme's plan if there is one, otherwise the plan trained longest ago that fits recovery.
  let candidates = [...usable].sort(planSort);
  if (input.programme) candidates = [...candidates.filter((p) => p.id === input.programme!.planId), ...candidates.filter((p) => p.id !== input.programme!.planId)];
  if (rd?.suggestedMuscles?.length) {
    const fit = candidates.filter((p) => overlap(p.muscles, rd.suggestedMuscles!));
    if (fit.length) candidates = [...fit, ...candidates.filter((p) => !fit.includes(p))];
  }
  const pick = candidates.find((p) => (lastTrained(p.id) ?? '') < addDays(today, -1)) ?? null;
  if (!pick) {
    return { ...base, action: 'rest', headline: 'Rest day', workout: null, alternatives: alt(), reasons: ['Nothing is scheduled and you trained recently.', base.next ? `Next up: ${base.next.title} on ${base.next.weekday}.` : 'Recovery is part of the plan.'] };
  }
  const w = toWorkout(pick, rd?.status === 'caution');
  const lastDay = dayDiff(today, addDays(weekStart, 6));
  return {
    ...base, action: 'optional', workout: w, alternatives: alt(pick.id),
    headline: `Optional: ${pick.title}`,
    reasons: [
      `Nothing is scheduled today. You have done ${done} of ${target} sessions this week${lastDay > 0 ? ` with ${lastDay} day${lastDay === 1 ? '' : 's'} left` : ''}.`,
      `${pick.title} is the plan you trained longest ago. Skipping is fine too.`,
      ...(w.programmeNote ? [w.programmeNote] : []),
    ].slice(0, 3),
  };
}

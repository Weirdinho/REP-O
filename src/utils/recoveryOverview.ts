/**
 * The recovery picture: how rested each muscle probably is, whether training stress is building up, and whether to rest.
 *
 * Three kinds of facts, never mixed: 'logged' (counted from saved workouts), 'reported' (the person's own check-in) and 'estimate' (worked out here).
 * Muscle recovery uses the common advice to leave 48 to 72 hours between hard sessions for a muscle. Studies disagree on how strict that needs
 * to be, so it is a guide and the wording says so. Nothing here is a measurement of the body.
 */
import type { MuscleLoadInput, RecoveryMuscle } from './recoveryEngine.ts';
import { addDays, dayDiff } from './tz.ts';

export type FactKind = 'logged' | 'reported' | 'estimate';
export type MuscleState = 'recovering' | 'almost' | 'rested' | 'not_trained';
export interface MuscleRecovery {
  muscle: RecoveryMuscle;
  state: MuscleState;
  /** Days from today until the usual rest time has passed; 0 when it already has. */
  daysLeft: number;
  /** Share of the usual rest time still to go, 0 to 1 (for the body map). */
  remaining: number;
  daysSince: number | null;
  soreness: number | null;
  why: string;
}
export interface FatigueSign { id: 'streak' | 'load' | 'effort' | 'fatigue' | 'sleep'; kind: FactKind; label: string; value: string; note: string; watch: boolean }
export interface RestAdvice { level: 'rest' | 'ease' | 'plan' | 'none'; title: string; reasons: string[] }
export interface DayRow { date: string; sets: number; avgRpe: number | null; trained: boolean; fatigue: number | null; sleepHours: number | null; maxSoreness: number | null }
export interface WeekRow { start: string; sets: number; days: number; avgRpe: number | null; fatigue: number | null; sleepHours: number | null; checkIns: number }

const r1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: number[]) => (xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function muscleRecovery(loads: MuscleLoadInput[], soreness: Partial<Record<string, number>> | null): MuscleRecovery[] {
  return loads.map((l) => {
    const sore = typeof soreness?.[l.muscle] === 'number' ? soreness[l.muscle]! : null;
    if (l.daysSince === null) {
      const s = (sore ?? 0) >= 2;
      return { muscle: l.muscle, state: s ? 'recovering' : 'not_trained', daysLeft: s ? 1 : 0, remaining: s ? 0.5 : 0, daysSince: null, soreness: sore, why: s ? 'You reported soreness here, although no recent sets are logged.' : 'No hard sets in the last 14 days.' };
    }
    const sets = l.lastSessionHardSets;
    const need = sets < 3 ? 1 : sets >= 8 || (sets >= 4 && (l.avgRpe ?? 0) >= 9) ? 3 : 2;
    let left = Math.max(0, need - l.daysSince);
    const reasons = [`${sets} hard ${sets === 1 ? 'set' : 'sets'} ${l.daysSince === 0 ? 'today' : l.daysSince === 1 ? 'yesterday' : `${l.daysSince} days ago`}, which usually needs about ${days(need)}`];
    if ((sore ?? 0) >= 2 && left === 0) { left = 1; reasons.push('you still reported soreness'); }
    const state: MuscleState = left === 0 ? 'rested' : left === 1 ? 'almost' : 'recovering';
    return { muscle: l.muscle, state, daysLeft: left, remaining: r1(Math.min(1, left / 3)), daysSince: l.daysSince, soreness: sore, why: `${reasons.join('; ')}.` };
  });
}

/** Training days in a row, ending today or yesterday. */
export function daysInARow(trained: Set<string>, today: string): number {
  let d = trained.has(today) ? today : addDays(today, -1), n = 0;
  while (trained.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}

export function weekRows(rows: DayRow[], today: string, weeks: number): WeekRow[] {
  return Array.from({ length: weeks }, (_, k) => {
    const end = addDays(today, -7 * (weeks - 1 - k)), start = addDays(end, -6);
    const w = rows.filter((r) => r.date >= start && r.date <= end);
    const f = w.flatMap((r) => (r.fatigue === null ? [] : [r.fatigue]));
    return { start, sets: r1(w.reduce((a, r) => a + r.sets, 0)), days: w.filter((r) => r.trained).length, avgRpe: avg(w.flatMap((r) => (r.avgRpe === null ? [] : [r.avgRpe]))), fatigue: avg(f), sleepHours: avg(w.flatMap((r) => (r.sleepHours === null ? [] : [r.sleepHours]))), checkIns: f.length };
  });
}

export function fatigueSigns(rows: DayRow[], today: string): FatigueSign[] {
  const out: FatigueSign[] = [];
  const trained = new Set(rows.filter((r) => r.trained).map((r) => r.date));
  if (!trained.size && !rows.some((r) => r.fatigue !== null)) return out;
  const streak = daysInARow(trained, today);
  if (trained.size) out.push({ id: 'streak', kind: 'logged', label: 'Days in a row', value: String(streak), watch: streak >= 5, note: streak >= 5 ? 'That is a long run without a rest day.' : streak === 0 ? 'You rested yesterday.' : 'A normal run of training days.' });

  const weeks = weekRows(rows, today, 5), now = weeks[4], before = weeks.slice(0, 4).filter((w) => w.sets > 0);
  if (before.length >= 3 && now.sets > 0) {
    const usual = r1(before.reduce((a, w) => a + w.sets, 0) / before.length), pct = Math.round(((now.sets - usual) / usual) * 100);
    const up = pct >= 40 && now.sets - usual >= 10;
    out.push({ id: 'load', kind: 'logged', label: 'Sets in 7 days', value: String(now.sets), watch: up, note: up ? `${pct}% more than your usual ${usual}.` : `Your usual is about ${usual}.` });
  }
  if (now.avgRpe !== null) {
    const past = avg(before.flatMap((w) => (w.avgRpe === null ? [] : [w.avgRpe])));
    const hard = now.avgRpe >= 9 || (past !== null && now.avgRpe - past >= 1);
    out.push({ id: 'effort', kind: 'reported', label: 'Average effort (RPE)', value: String(now.avgRpe), watch: hard, note: hard ? (past !== null && now.avgRpe - past >= 1 ? `Up from ${past}. The same work is feeling harder.` : 'Most sets are close to your limit.') : past !== null ? `It was ${past} in the weeks before.` : 'From the sets where you logged it.' });
  }
  const last3 = rows.filter((r) => r.date > addDays(today, -4) && r.fatigue !== null);
  if (last3.length >= 2) {
    const f = avg(last3.map((r) => r.fatigue!))!;
    out.push({ id: 'fatigue', kind: 'reported', label: 'How tired you feel', value: `${f} of 5`, watch: f >= 3.7, note: f >= 3.7 ? 'You have felt tired for several days.' : 'From your last few check-ins.' });
  }
  const sleep = rows.filter((r) => r.date > addDays(today, -7) && r.sleepHours !== null);
  if (sleep.length >= 3) {
    const h = avg(sleep.map((r) => r.sleepHours!))!;
    out.push({ id: 'sleep', kind: 'reported', label: 'Average sleep', value: `${h} h`, watch: h < 6.5, note: h < 7 ? 'Adults are generally advised to get at least 7 hours.' : 'From the nights you entered.' });
  }
  return out;
}

/** Rest advice never argues with today's readiness: a rest suggestion there always wins. */
export function restAdvice(signs: FatigueSign[], readiness: { status: string; reasons: string[] }, scheduledToday: boolean): RestAdvice {
  const watch = signs.filter((s) => s.watch), reasons = watch.map((s) => `${s.label}: ${s.value}. ${s.note}`);
  if (readiness.status === 'rest_suggested') return { level: 'rest', title: 'Rest today', reasons: readiness.reasons.filter((r) => !/^No (check-in|hard sets)/.test(r)).slice(0, 3) };
  if (watch.length >= 3 || (watch.some((s) => s.id === 'streak') && watch.length >= 2)) return { level: 'rest', title: 'A rest day would help', reasons };
  const today = readiness.reasons.filter((r) => !/^(No (check-in|hard sets)|Nothing in your|Keep it lighter|Consider )/.test(r));
  if (watch.length === 2 || readiness.status === 'caution') return { level: 'ease', title: 'Go easier for a day or two', reasons: [...reasons, ...today].slice(0, 4) };
  if (watch.length === 1) return { level: 'plan', title: watch[0].id === 'streak' ? 'Plan a rest day soon' : 'Something to keep an eye on', reasons };
  if (!signs.length) return { level: 'none', title: 'Not enough information yet', reasons: ['Log a workout or do a check-in and this will fill in.'] };
  return { level: 'none', title: scheduledToday ? 'No sign that you need extra rest' : 'Nothing planned today, so enjoy the rest', reasons: [] };
}

/** One row per day in the range from workouts and check-ins. */
export function dayRows(input: { from: string; to: string; sets: Array<{ date: string; hard: boolean; rpe: number | null }>; trainedDays: string[]; checkIns: Array<{ date: string; fatigue: number; sleepHours?: number | null; soreness: Partial<Record<string, number>> }> }): DayRow[] {
  const n = dayDiff(input.from, input.to) + 1;
  const trained = new Set(input.trainedDays), ci = new Map(input.checkIns.map((c) => [c.date, c]));
  const by = new Map<string, { sets: number; rpe: number[] }>();
  for (const s of input.sets) {
    const b = by.get(s.date) ?? { sets: 0, rpe: [] };
    if (s.hard) b.sets += 1;
    if (s.rpe !== null) b.rpe.push(s.rpe);
    by.set(s.date, b);
  }
  return Array.from({ length: n }, (_, i) => {
    const date = addDays(input.from, i), b = by.get(date), c = ci.get(date);
    return { date, sets: b?.sets ?? 0, avgRpe: b ? avg(b.rpe) : null, trained: trained.has(date), fatigue: c?.fatigue ?? null, sleepHours: c?.sleepHours ?? null, maxSoreness: c ? Math.max(0, ...Object.values(c.soreness).map(Number)) : null };
  });
}

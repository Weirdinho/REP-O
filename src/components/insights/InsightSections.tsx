import { lUnit, toLen, toW, vol, wUnit, wt } from '../../utils/units';
import { SkeletonChart } from '../Skeleton';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Dumbbell, Flame, Minus, Plus, Target } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { changeLine, KIND_LABEL } from '../../utils/activityClient';
import type { CalendarDay, Consistency } from '../../utils/consistency';
import { mixLine, periodTotals, SUMMARY_PERIODS, type AdvancedInsights, type BasicInsights, type SummaryPeriod, type WorkoutMix } from '../../utils/insights';
import type { BodyMeasurement, WorkoutSession } from '../../types/repwise';
import { TrendLineChart } from '../Charts';
import { SegmentedControl } from '../community/common';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED } from '../nutrition/ui';
import { YearMap } from './ActivitySection';
import { MultiLineChart, SrOnly, WeeklyConsistencyChart } from './InsightCharts';

const SKEL = 'rounded-full bg-black/8 dark:bg-white/10';

export const CardHeading: React.FC<{ title: string; sub?: string; right?: React.ReactNode }> = ({ title, sub, right }) => (
  <div className="flex items-start justify-between gap-3">
    <div>
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {sub && <p className={`text-xs ${MUTED}`}>{sub}</p>}
    </div>
    {right}
  </div>
);

/* ───────────── Loading skeleton ───────────── */

export const InsightsSkeleton: React.FC = () => (
  <div className="space-y-5" role="status" aria-label="Loading your insights" aria-busy="true">
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className={`${CARD} p-5 space-y-4 animate-pulse`}>
          <div className={`${SKEL} h-4 w-32`} />
          <div className="grid grid-cols-5 gap-2">
            {[0, 1, 2, 3, 4].map((j) => (
              <div key={j} className="space-y-2">
                <div className={`${SKEL} h-3 w-full`} />
                <div className={`${SKEL} h-5 w-3/4`} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
    <div className={`${CARD} p-5 animate-pulse`}>
      <div className={`${SKEL} h-4 w-40 mb-4`} />
      <div className="h-40 rounded-xl bg-black/5 dark:bg-white/5" />
    </div>
    <span className="sr-only">Loading…</span>
  </div>
);

/* ───────────── Summary: this week vs last, this month vs last ───────────── */

const fmtN = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });
const fmtTime = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`);

const Change: React.FC<{ cur: number; prev: number; vs: string }> = ({ cur, prev, vs }) => {
  // Honest indicator: nothing to compare against → say so, never a made-up percentage.
  if (prev <= 0) return <span className={`text-[11px] ${MUTED}`}>No data {vs}</span>;
  if (cur === prev) {
    return (
      <span className={`inline-flex items-center gap-0.5 text-[11px] ${MUTED}`}>
        <Minus className="h-3 w-3" aria-hidden="true" /> Same as {vs}
      </span>
    );
  }
  const pct = Math.round(((cur - prev) / prev) * 100);
  const up = cur > prev;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${up ? 'text-[#3d7a10] dark:text-[#B7F36B]' : 'text-[#B4531F] dark:text-[#F0A070]'}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {up ? 'Up' : 'Down'} {Math.abs(pct) === 0 ? '<1' : Math.abs(pct)}% <span className="sr-only">compared with {vs}</span>
    </span>
  );
};

/** One card for how much was trained, for the period the person picks, against the one before. */
export const SummaryCard: React.FC<{ summary: BasicInsights['summary']; sessions: WorkoutSession[]; mix?: WorkoutMix }> = ({ summary, sessions, mix }) => {
  const [period, setPeriod] = useState<SummaryPeriod>('week');
  const info = SUMMARY_PERIODS.find((p) => p.id === period)!;
  const { cur, prev } = useMemo(() => periodTotals(summary, sessions, period), [summary, sessions, period]);
  const metrics: Array<{ label: string; c: number; p?: number; show: string }> = [
    { label: 'Workouts', c: cur.workouts, p: prev?.workouts, show: fmtN(cur.workouts) },
    { label: 'Volume', c: cur.volumeKg, p: prev?.volumeKg, show: vol(cur.volumeKg) },
    { label: 'Sets', c: cur.sets, p: prev?.sets, show: fmtN(cur.sets) },
    { label: 'Time', c: cur.durationMin, p: prev?.durationMin, show: fmtTime(cur.durationMin) },
    { label: 'Records', c: cur.prs, p: prev?.prs, show: fmtN(cur.prs) },
  ];
  const mixed = mixLine(mix);
  return (
    <section className={`${CARD} p-5`} aria-label={`${info.title} compared with ${info.vs}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CardHeading title={info.title} sub={`Compared with ${info.vs}`} />
        <SegmentedControl label="Period" value={period} onChange={setPeriod} options={SUMMARY_PERIODS.map((p) => ({ id: p.id, label: p.label }))} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
        {metrics.map((m) => (
          <div key={m.label} className="min-w-0">
            <dt className={`text-xs ${MUTED}`}>{m.label}</dt>
            <dd className="mt-0.5"><span className="block truncate font-mono-tabular text-xl font-bold">{m.show}</span>{m.p !== undefined && <Change cur={m.c} prev={m.p} vs={info.vs} />}</dd>
          </div>
        ))}
      </dl>
      {mixed && <p className={`mt-4 border-t border-black/8 pt-3 text-xs dark:border-white/8 ${MUTED}`}>Last 30 days: {mixed}</p>}
    </section>
  );
};

/* ───────────── Consistency ───────────── */

/** Score, this week, streak and the last 12 weeks in one place. */
export const ConsistencyCard: React.FC<{ c: BasicInsights['consistency']; score?: Consistency; planned?: string }> = ({ c, score, planned }) => {
  const change = score ? changeLine(score) : null;
  const stats = [
    { label: 'This week', value: `${c.thisWeekWorkouts} of ${c.targetPerWeek}`, icon: Target },
    { label: 'Week streak', value: `${c.weekStreak} wk${c.weekStreak === 1 ? '' : 's'}`, icon: Flame },
    {
      label: 'Since last workout',
      value: c.daysSinceLastWorkout === null ? '–' : c.daysSinceLastWorkout === 0 ? 'Today' : `${c.daysSinceLastWorkout} day${c.daysSinceLastWorkout === 1 ? '' : 's'}`,
      icon: Dumbbell,
    },
  ];
  return (
    <section className={`${CARD} p-5 space-y-4`} aria-labelledby="cs-h">
      <div>
        <h2 id="cs-h" className="font-display text-lg font-bold">Consistency</h2>
        {score && score.score !== null && <p className="mt-1 flex items-baseline gap-2"><strong className="font-display text-4xl font-extrabold">{score.score}</strong><span className={`text-sm ${MUTED}`}>of 100</span><span className="ml-auto text-sm font-semibold">{score.label}</span></p>}
        {score && <p className="mt-1 text-sm">{score.note}{change ? <span className={MUTED}> {change}</span> : null}</p>}
        {planned && <p className={`mt-1 text-sm ${MUTED}`}>{planned}</p>}
      </div>
      <dl className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-black/4 dark:bg-white/5 p-3 min-w-0">
            <dt className={`flex items-center gap-1 text-[11px] ${MUTED}`}>
              <s.icon className="h-3 w-3 shrink-0 text-[#B7F36B] max-sm:hidden" aria-hidden="true" />
              <span>{s.label}</span>
            </dt>
            <dd className="font-mono-tabular text-base sm:text-lg font-bold mt-0.5">{s.value}</dd>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="text-sm font-semibold">Workouts per week</h3>
        <p className={`text-xs ${MUTED}`}>Last 12 weeks, {c.avgPerWeek.toFixed(1)} on average</p>
        <WeeklyConsistencyChart weeks={c.weeks} target={c.targetPerWeek} />
      </div>
      <details className={`text-xs leading-relaxed ${MUTED}`}>
        <summary className="min-h-[44px] cursor-pointer content-center font-semibold underline underline-offset-2">How this is counted</summary>
        <p>The score is the share of your weekly target you trained, averaged over up to eight full weeks. Training more than your target does not raise it, so rest days never cost you. Solid bars met the target, faded bars fell short, and the dashed outline is the current week.</p>
      </details>
    </section>
  );
};

/* ───────────── Body weight & goal ───────────── */

const TAPE = [['waistCm', 'Waist'], ['chestCm', 'Chest'], ['armCm', 'Arm'], ['thighCm', 'Thigh']] as const;
const RANGES = [{ id: '30', label: '1M' }, { id: '90', label: '3M' }, { id: '365', label: '1Y' }, { id: 'all', label: 'All' }] as const;
type RangeId = (typeof RANGES)[number]['id'];

/** Body weight against the goal, its history, and the latest tape measurements. */
export const BodyWeightGoalCard: React.FC<{ bw: BasicInsights['bodyweight']; measurements: BodyMeasurement[]; targetKg?: number; onLog: () => void }> = ({ bw, measurements, targetKg, onLog }) => {
  const { setConsumerTab } = useApp();
  const [range, setRange] = useState<RangeId>('90');
  const cutoff = range === 'all' ? 0 : Date.now() - Number(range) * 86_400_000;
  const shown = measurements.filter((m) => Date.parse(m.date) >= cutoff);
  const tape = TAPE.map(([key, label]) => { const last = [...measurements].reverse().find((m) => m[key]); return last ? { label, value: `${toLen(last[key]!)} ${lUnit()}`, date: last.date.slice(0, 10) } : null; }).filter((x) => x !== null);
  if (!bw) {
    return (
      <section className={`${CARD} p-5 space-y-3`} aria-label="Body weight and goal">
        <CardHeading title="Body weight" />
        <p className={`text-sm ${MUTED}`}>No weigh-ins yet. Log your weight to start tracking progress toward a goal.</p>
        <button type="button" onClick={onLog} className={BTN_PRIMARY}>
          <Plus className="h-4 w-4" aria-hidden="true" /> Log a measurement
        </button>
      </section>
    );
  }
  const tgt = bw.targetKg ?? targetKg;
  const remaining = tgt !== undefined ? Math.abs(bw.currentKg - tgt) : null;
  const dir = bw.direction;
  const change = Number(bw.changeKg.toFixed(1));
  const reached =
    tgt !== undefined && ((dir === 'lose' && bw.currentKg <= tgt) || (dir === 'gain' && bw.currentKg >= tgt));
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const wrongWay = (dir === 'lose' && change > 0) || (dir === 'gain' && change < 0);

  let headline: string | null = null;
  if (tgt !== undefined && remaining !== null) {
    if (reached) headline = `Target reached — you're at ${wt(bw.currentKg)}.`;
    else if (dir === 'lose') headline = `${wt(r1(remaining))} to lose to reach ${wt(tgt)}`;
    else if (dir === 'gain') headline = `${wt(r1(remaining))} to gain to reach ${wt(tgt)}`;
    else headline = `Maintaining — ${wt(r1(remaining))} from your ${wt(tgt)} target`;
  }
  const since =
    change === 0 ? 'No change since your first entry.' : `${change > 0 ? 'Up' : 'Down'} ${wt(Math.abs(change))} since your first entry${wrongWay ? ' — moving away from your target.' : '.'}`;

  return (
    <section className={`${CARD} p-5 space-y-4`} aria-label="Body weight and goal">
      <CardHeading
        title="Body weight"
      />
      <div className={measurements.length > 1 ? 'grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start' : ''}>
      <div className="space-y-4">
      <div className="grid grid-cols-3 items-center gap-2 text-center">
        {[
          ['Start', wt(bw.startKg)],
          ['Current', wt(bw.currentKg)],
          ['Target', tgt !== undefined ? wt(tgt) : '–'],
        ].map(([l, v], i) => (
          <div key={l} className={`rounded-xl px-1 py-3 ${i === 1 ? 'bg-[#B7F36B]/15 border border-[#B7F36B]/40' : 'bg-black/4 dark:bg-white/5'}`}>
            <p className={`text-[11px] ${i === 1 ? 'text-[#111412] dark:text-[#F4F6F2]' : MUTED}`}>{l}</p>
            <p className="whitespace-nowrap font-mono-tabular text-base font-bold sm:text-lg">{v}</p>
          </div>
        ))}
      </div>
      {tgt !== undefined && bw.progressPct !== undefined ? (
        <div className="space-y-1.5">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={bw.progressPct} aria-label="Progress toward target weight">
            <div className="h-full rounded-full bg-[#B7F36B] transition-all" style={{ width: `${bw.progressPct}%` }} />
          </div>
          <p className="font-mono-tabular text-xs">{bw.progressPct}% of the way from start to target</p>
        </div>
      ) : null}
      {headline && <p className="text-sm font-semibold">{headline}</p>}
      <p className={`text-xs ${MUTED}`}>{since}</p>
      {tgt === undefined && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-black/15 dark:border-white/15 p-3">
          <p className={`text-xs ${MUTED}`}>Set a target body weight to see how far along you are.</p>
          <button type="button" onClick={() => setConsumerTab('profile')} className="text-xs font-semibold underline underline-offset-2 min-h-[44px]">
            Set target in Profile
          </button>
        </div>
      )}
      </div>
      {measurements.length > 1 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">History ({wUnit()})</h3><SegmentedControl label="Weight history range" value={range} onChange={setRange} options={RANGES.map((r) => ({ id: r.id, label: r.label }))} /></div>
          <TrendLineChart data={shown.map((m) => ({ label: m.date.slice(5), value: toW(m.weightKg) }))} unit={` ${wUnit()}`} />
        </div>
      )}
      </div>
      {tape.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 border-t border-black/8 pt-4 sm:grid-cols-4 dark:border-white/8">
          {tape.map((t) => <div key={t.label}><dt className={`text-xs ${MUTED}`}>{t.label}</dt><dd className="font-mono-tabular text-base font-bold">{t.value}</dd></div>)}
        </dl>
      )}
    </section>
  );
};

/* ───────────── Calendar: a month in detail, or the whole year ───────────── */

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const DOT = { workout: 'bg-[#7BB32E] dark:bg-[#B7F36B]', cardio: 'bg-[#33691E] dark:bg-[#5E8F2E]', mobility: 'bg-[#9AA59C] dark:bg-[#6E7A71]' } as const;

export const ActivityCalendar: React.FC<{ sessions: WorkoutSession[]; days?: CalendarDay[] }> = ({ sessions, days }) => {
  const [view, setView] = useState<'month' | 'year'>('month');
  return (
    <section className={`${CARD} min-w-0 p-5 space-y-4`} aria-labelledby="cal-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="cal-h" className="font-display text-lg font-bold">Calendar</h2>
        {days && <SegmentedControl label="Calendar view" value={view} onChange={setView} options={[{ id: 'month', label: 'Month' }, { id: 'year', label: 'Year' }]} />}
      </div>
      {view === 'year' && days ? <YearMap days={days} /> : <MonthView sessions={sessions} days={days} />}
      <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${MUTED}`}>
        {([['workout', 'Workout'], ['cardio', 'Cardio'], ['mobility', 'Mobility only']] as const).map(([k, l]) => <li key={k} className="flex items-center gap-1.5"><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${DOT[k]}`} />{l}</li>)}
      </ul>
    </section>
  );
};

const MonthView: React.FC<{ sessions: WorkoutSession[]; days?: CalendarDay[] }> = ({ sessions, days }) => {
  const now = new Date();
  const kinds = useMemo(() => new Map((days ?? []).map((d) => [d.date, d])), [days]);
  const [month, setMonth] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [selected, setSelected] = useState<string>(dayKey(now));

  const byDay = useMemo(() => {
    const m = new Map<string, WorkoutSession[]>();
    for (const s of sessions) {
      const d = new Date(s.completedAt);
      if (Number.isNaN(d.getTime())) continue;
      const k = dayKey(d);
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return m;
  }, [sessions]);

  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  const isCurrentMonth = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth();
  const monthLabel = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const activeDays = Array.from(byDay.keys()).filter((k) => k.startsWith(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`)).length;
  const picked = byDay.get(selected) ?? [];
  const pickedKind = kinds.get(selected)?.kind ? kinds.get(selected) : undefined;
  const pickedLabel = new Date(`${selected}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className={`text-xs ${MUTED}`}>{activeDays} day{activeDays === 1 ? '' : 's'} trained</p>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className={`${BTN_GHOST} !px-2.5`}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[110px] text-center text-xs font-semibold" aria-live="polite">{monthLabel}</span>
          <button type="button" aria-label="Next month" disabled={isCurrentMonth} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className={`${BTN_GHOST} !px-2.5`}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center" role="group" aria-label={monthLabel}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} aria-hidden="true" className={`text-[11px] font-medium ${MUTED}`}>{d}</span>
        ))}
        {cells.map((n, i) => {
          if (n === null) return <span key={`e${i}`} />;
          const k = dayKey(new Date(month.getFullYear(), month.getMonth(), n));
          const count = byDay.get(k)?.length ?? 0;
          const kind = count > 0 ? 'workout' : kinds.get(k)?.kind ?? null;
          const isSel = k === selected;
          const isToday = k === dayKey(now);
          return (
            <button
              key={k}
              type="button"
              onClick={() => setSelected(k)}
              aria-pressed={isSel}
              aria-label={`${new Date(`${k}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}, ${count > 0 ? `${count} workout${count === 1 ? '' : 's'}` : kind ? KIND_LABEL[kind].toLowerCase() : 'nothing logged'}`}
              className={`relative flex min-h-[44px] flex-col items-center justify-center rounded-lg text-xs font-mono-tabular transition focus-visible:outline-2 focus-visible:outline-[#B7F36B] ${
                isSel ? 'bg-[#B7F36B] text-[#0B0D0C] font-bold' : isToday ? 'border border-[#B7F36B]/70' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {n}
              <span
                aria-hidden="true"
                className={`mt-0.5 h-1.5 w-1.5 rounded-full ${kind ? (isSel ? 'bg-[#0B0D0C]' : DOT[kind]) : 'bg-transparent'}`}
              />
            </button>
          );
        })}
      </div>
      <div className="border-t border-black/8 dark:border-white/8 pt-3" aria-live="polite">
        <p className="text-xs font-semibold">{pickedLabel}</p>
        {picked.length === 0 ? (
          <p className={`mt-1 text-xs ${MUTED}`}>{pickedKind ? `${KIND_LABEL[pickedKind.kind!]}, ${pickedKind.minutes} min.` : 'Nothing logged this day.'}</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {picked.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-black/4 dark:bg-white/5 px-3 py-2">
                <span className="min-w-0 truncate text-sm font-semibold">{s.title}</span>
                <span className={`shrink-0 font-mono-tabular text-[11px] ${MUTED}`}>
                  {s.totalSets} sets · {vol(s.totalVolumeKg)} · {Math.round(s.durationSec / 60)}m
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
};

/* ───────────── Pro analytics, each shown in the section it belongs to ───────────── */

interface ExerciseResponse {
  exerciseId: string;
  points: Array<{ date: string; topWeightKg: number; bestE1RM: number; volumeKg: number; bestSetReps: number }>;
}

export const ExerciseProgression: React.FC<{ exercises: AdvancedInsights['trainedExercises'] }> = ({ exercises }) => {
  const sorted = useMemo(() => [...exercises].sort((a, b) => b.sessions - a.sessions || (a.lastTrained < b.lastTrained ? 1 : -1)), [exercises]);
  const [id, setId] = useState(sorted[0]?.exerciseId ?? '');
  const [points, setPoints] = useState<ExerciseResponse['points'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setPoints(null);
    setError(null);
    apiRequest<ExerciseResponse>(`/api/progress/exercise/${encodeURIComponent(id)}`)
      .then((r) => !cancelled && setPoints(r.points))
      .catch((e) => !cancelled && setError(e instanceof Error && e.message ? e.message : 'Could not load this exercise.'));
    return () => {
      cancelled = true;
    };
  }, [id, nonce]);

  return (
    <section className={`${CARD} p-5 space-y-4`} aria-label="Exercise progression">
      <CardHeading title="Exercise progression" sub="Top weight and estimated 1RM per session" />
      {exercises.length === 0 ? (
        <p className={`text-sm ${MUTED}`}>Log a weighted exercise to see its progression here.</p>
      ) : (
        <>
          <div className="space-y-1">
            <label htmlFor="prog-exercise" className={`text-xs font-medium ${MUTED}`}>Exercise</label>
            <select
              id="prog-exercise"
              value={id}
              onChange={(e) => setId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3 text-sm focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
            >
              {sorted.map((e) => (
                <option key={e.exerciseId} value={e.exerciseId} className="text-[#111412]">
                  {e.name} · {e.sessions} session{e.sessions === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </div>
          {error ? (
            <div role="alert" className="space-y-2">
              <p className="text-sm">{error}</p>
              <button type="button" onClick={() => setNonce((n) => n + 1)} className={BTN_GHOST}>Try again</button>
            </div>
          ) : points === null ? (
            <SkeletonChart label="Loading this exercise" className="!p-0" />
          ) : points.length === 0 ? (
            <p className={`text-sm ${MUTED}`}>No weighted sets recorded for this exercise yet.</p>
          ) : (
            <>
              <MultiLineChart
                unit={` ${wUnit()}`}
                yLabel={`Weight (${wUnit()})`}
                series={[
                  { name: 'Top weight', color: '#B7F36B', points: points.map((p) => ({ date: p.date, value: toW(p.topWeightKg) })) },
                  { name: 'Estimated 1RM', color: '#6BC5F3', dashed: true, points: points.map((p) => ({ date: p.date, value: toW(p.bestE1RM) })) },
                ]}
              />
              {points.length < 2 && <p className={`text-xs ${MUTED}`}>Train this lift again to see a trend line.</p>}
            </>
          )}
        </>
      )}
    </section>
  );
};

export const MuscleDistribution: React.FC<{ rows: AdvancedInsights['muscleDistribution'] }> = ({ rows }) => {
  const sorted = [...rows].sort((a, b) => b.pct - a.pct);
  const max = Math.max(1, ...sorted.map((r) => r.pct));
  return (
    <section className={`${CARD} p-5 space-y-4`} aria-label="Muscle-group distribution">
      <CardHeading title="Share of your sets" sub="By muscle group, last 30 days" />
      {sorted.length === 0 ? (
        <p className={`text-sm ${MUTED}`}>Complete a few workouts to see how your sets are distributed.</p>
      ) : (
        <ul className="space-y-2.5">
          {sorted.map((r) => (
            <li key={r.group} className="flex items-center gap-3" aria-label={`${r.group}: ${r.pct}% of sets, ${r.sets} sets`}>
              <span className="w-20 shrink-0 truncate text-xs font-medium">{r.group}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/8 dark:bg-white/10" aria-hidden="true">
                <div className="h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.max(2, (r.pct / max) * 100)}%` }} />
              </div>
              <span className="w-20 shrink-0 text-right font-mono-tabular text-[11px]" aria-hidden="true">
                {r.pct}% · {r.sets}
              </span>
            </li>
          ))}
        </ul>
      )}
      <SrOnly>Percentages are each muscle group's share of total sets.</SrOnly>
    </section>
  );
};

export const MonthlyReport: React.FC<{ report: AdvancedInsights['report'] }> = ({ report }) => {
  const empty = report.topLifts.length === 0 && !report.mostTrained && report.notes.length === 0;
  return (
    <section className={`${CARD} p-5 space-y-4`} aria-label="Monthly report">
      <CardHeading title="Monthly report" sub={`Last ${report.periodDays} days`} />
      {empty ? (
        <p className={`text-sm ${MUTED}`}>Not enough training in this period to build a report yet.</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div>
            <h3 className={`text-xs font-medium ${MUTED}`}>Top lifts</h3>
            {report.topLifts.length === 0 ? (
              <p className={`mt-1 text-sm ${MUTED}`}>None yet.</p>
            ) : (
              <ul className="mt-1.5 space-y-1.5">
                {report.topLifts.map((l) => (
                  <li key={l.name} className="text-sm">
                    <span className="font-semibold">{l.name}</span>{' '}
                    <span className={`font-mono-tabular text-xs ${MUTED}`}>{wt(l.weightKg)} × {l.reps}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className={`text-xs font-medium ${MUTED}`}>Most trained</h3>
            <p className="mt-1.5 text-sm font-semibold">{report.mostTrained ?? '–'}</p>
            <h3 className={`mt-4 text-xs font-medium ${MUTED}`}>Undertrained target muscles</h3>
            {report.undertrained.length === 0 ? (
              <p className={`mt-1.5 text-sm ${MUTED}`}>None — your targets are covered.</p>
            ) : (
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {report.undertrained.map((g) => (
                  <li key={g} className="rounded-md border border-black/12 dark:border-white/12 px-2 py-0.5 text-xs font-medium">{g}</li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className={`text-xs font-medium ${MUTED}`}>Notes</h3>
            {report.notes.length === 0 ? (
              <p className={`mt-1.5 text-sm ${MUTED}`}>No notes this period.</p>
            ) : (
              <ul className="mt-1.5 list-disc space-y-1.5 pl-4 text-sm">
                {report.notes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

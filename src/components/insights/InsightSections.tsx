import { toW, vol, wUnit, wt } from '../../utils/units';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Dumbbell, Flame, Lock, Minus, Plus, Target } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import type { AdvancedInsights, BasicInsights, PeriodTotals } from '../../utils/insights';
import type { WorkoutSession } from '../../types/repwise';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED, Spinner } from '../nutrition/ui';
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
    <div className="grid gap-4 lg:grid-cols-2">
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

const PeriodCard: React.FC<{ title: string; vs: string; cur: PeriodTotals; prev: PeriodTotals }> = ({ title, vs, cur, prev }) => {
  const metrics: Array<{ label: string; c: number; p: number; show: string }> = [
    { label: 'Workouts', c: cur.workouts, p: prev.workouts, show: fmtN(cur.workouts) },
    { label: 'Volume', c: cur.volumeKg, p: prev.volumeKg, show: vol(cur.volumeKg) },
    { label: 'Sets', c: cur.sets, p: prev.sets, show: fmtN(cur.sets) },
    { label: 'Time', c: cur.durationMin, p: prev.durationMin, show: fmtTime(cur.durationMin) },
    { label: 'PRs', c: cur.prs, p: prev.prs, show: fmtN(cur.prs) },
  ];
  return (
    <section className={`${CARD} p-5`} aria-label={`${title} compared with ${vs}`}>
      <CardHeading title={title} sub={`Compared with ${vs}`} />
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
        {metrics.map((m) => (
          <div key={m.label} className="min-w-0">
            <dt className={`text-xs ${MUTED}`}>{m.label}</dt>
            <dd className="mt-0.5"><span className="block truncate font-mono-tabular text-xl font-bold">{m.show}</span><Change cur={m.c} prev={m.p} vs={vs} /></dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

export const SummaryCards: React.FC<{ summary: BasicInsights['summary'] }> = ({ summary }) => (
  <div className="grid gap-4 lg:grid-cols-2">
    <PeriodCard title="This week" vs="last week" cur={summary.week} prev={summary.previousWeek} />
    <PeriodCard title="This month" vs="last month" cur={summary.month} prev={summary.previousMonth} />
  </div>
);

/* ───────────── Consistency ───────────── */

export const ConsistencyCard: React.FC<{ c: BasicInsights['consistency'] }> = ({ c }) => {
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
    <section className={`${CARD} p-5 space-y-4`} aria-label="Sessions per week">
      <CardHeading title="Sessions per week" sub={`Last 12 weeks · average ${c.avgPerWeek.toFixed(1)} per completed week`} />
      <dl className="grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-black/4 dark:bg-white/5 p-3 min-w-0">
            <dt className={`flex items-center gap-1 text-[11px] ${MUTED}`}>
              <s.icon className="h-3 w-3 text-[#B7F36B]" aria-hidden="true" />
              <span className="truncate">{s.label}</span>
            </dt>
            <dd className="font-mono-tabular text-base sm:text-lg font-bold mt-0.5">{s.value}</dd>
          </div>
        ))}
      </dl>
      <WeeklyConsistencyChart weeks={c.weeks} target={c.targetPerWeek} />
      <p className={`text-[11px] ${MUTED}`}>Solid bars met your weekly target; faded bars fell short. The dashed outline is the current week.</p>
    </section>
  );
};

/* ───────────── Body weight & goal ───────────── */

export const BodyWeightGoalCard: React.FC<{ bw: BasicInsights['bodyweight']; targetKg?: number; onLog: () => void }> = ({ bw, targetKg, onLog }) => {
  const { setConsumerTab } = useApp();
  if (!bw) {
    return (
      <section className={`${CARD} p-5 space-y-3`} aria-label="Body weight and goal">
        <CardHeading title="Body weight & goal" sub="Start → current → target" />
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
        title="Body weight & goal"
        sub="Start → current → target"
        right={
          <button type="button" onClick={onLog} className={`${BTN_GHOST} !min-h-[40px]`}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Log a measurement
          </button>
        }
      />
      <div className="grid grid-cols-3 items-center gap-2 text-center">
        {[
          ['Start', wt(bw.startKg)],
          ['Current', wt(bw.currentKg)],
          ['Target', tgt !== undefined ? wt(tgt) : '–'],
        ].map(([l, v], i) => (
          <div key={l} className={`rounded-xl p-3 ${i === 1 ? 'bg-[#B7F36B]/15 border border-[#B7F36B]/40' : 'bg-black/4 dark:bg-white/5'}`}>
            <p className={`text-[11px] ${i === 1 ? 'text-[#111412] dark:text-[#F4F6F2]' : MUTED}`}>{l}</p>
            <p className="font-mono-tabular text-lg font-bold">{v}</p>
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
    </section>
  );
};

/* ───────────── Month calendar ───────────── */

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const WorkoutCalendar: React.FC<{ sessions: WorkoutSession[] }> = ({ sessions }) => {
  const now = new Date();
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
  const pickedLabel = new Date(`${selected}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <section className={`${CARD} p-5 space-y-4`} aria-label="Workout calendar">
      <CardHeading
        title="Workout calendar"
        sub={`${activeDays} day${activeDays === 1 ? '' : 's'} trained in ${monthLabel}`}
        right={
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className={`${BTN_GHOST} !px-2.5`}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[110px] text-center text-xs font-semibold" aria-live="polite">{monthLabel}</span>
            <button type="button" aria-label="Next month" disabled={isCurrentMonth} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className={`${BTN_GHOST} !px-2.5`}>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        }
      />
      <div className="grid grid-cols-7 gap-1 text-center" role="group" aria-label={monthLabel}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} aria-hidden="true" className={`text-[11px] font-medium ${MUTED}`}>{d}</span>
        ))}
        {cells.map((n, i) => {
          if (n === null) return <span key={`e${i}`} />;
          const k = dayKey(new Date(month.getFullYear(), month.getMonth(), n));
          const count = byDay.get(k)?.length ?? 0;
          const isSel = k === selected;
          const isToday = k === dayKey(now);
          return (
            <button
              key={k}
              type="button"
              onClick={() => setSelected(k)}
              aria-pressed={isSel}
              aria-label={`${new Date(`${k}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}, ${count === 0 ? 'no workouts' : `${count} workout${count === 1 ? '' : 's'}`}`}
              className={`relative flex min-h-[44px] flex-col items-center justify-center rounded-lg text-xs font-mono-tabular transition focus-visible:outline-2 focus-visible:outline-[#B7F36B] ${
                isSel ? 'bg-[#B7F36B] text-[#0B0D0C] font-bold' : isToday ? 'border border-[#B7F36B]/70' : 'hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {n}
              <span
                aria-hidden="true"
                className={`mt-0.5 h-1.5 w-1.5 rounded-full ${count > 0 ? (isSel ? 'bg-[#0B0D0C]' : 'bg-[#B7F36B]') : 'bg-transparent'}`}
              />
            </button>
          );
        })}
      </div>
      <div className="border-t border-black/8 dark:border-white/8 pt-3" aria-live="polite">
        <p className="text-xs font-semibold">{pickedLabel}</p>
        {picked.length === 0 ? (
          <p className={`mt-1 text-xs ${MUTED}`}>No workouts logged this day.</p>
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
    </section>
  );
};

/* ───────────── Advanced analytics (Pro) ───────────── */

const Bars: React.FC<{ widths: string[]; h?: string }> = ({ widths, h = 'h-2.5' }) => (
  <div className="space-y-2.5" aria-hidden="true">
    {widths.map((w, i) => (
      <div key={i} className="flex items-center gap-3">
        <div className={`${SKEL} h-2.5 w-14 shrink-0`} />
        <div className={`${SKEL} ${h}`} style={{ width: w }} />
      </div>
    ))}
  </div>
);

const LockedCard: React.FC<{ title: string; desc: string; children: React.ReactNode }> = ({ title, desc, children }) => (
  <section className={`${CARD} p-5 space-y-4`} aria-label={`${title} (Pro)`}>
    <CardHeading
      title={title}
      sub={desc}
      right={
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-black/12 dark:border-white/12 px-2 py-1 text-[11px] font-semibold">
          <Lock className="h-3 w-3" aria-hidden="true" /> Pro
        </span>
      }
    />
    <div className="pointer-events-none select-none opacity-60" aria-hidden="true">{children}</div>
  </section>
);

const AdvancedLocked: React.FC = () => (
  <div className="grid gap-4 lg:grid-cols-2">
    <LockedCard title="Muscle-group distribution" desc="Your share of training sets for each muscle group.">
      <Bars widths={['80%', '62%', '48%', '35%', '22%']} />
    </LockedCard>
    <LockedCard title="Exercise progression" desc="Top weight and estimated 1RM over time for any lift you train.">
      <div className="space-y-3">
        <div className={`${SKEL} h-9 w-1/2 !rounded-xl`} />
        <div className="relative h-36 rounded-xl border border-black/8 dark:border-white/8">
          <svg viewBox="0 0 300 120" className="h-full w-full" preserveAspectRatio="none">
            <polyline points="10,100 70,85 130,88 190,55 250,40 290,28" fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-black/12 dark:stroke-white/15" />
            <polyline points="10,112 70,100 130,98 190,80 250,64 290,55" fill="none" strokeWidth="3" strokeDasharray="6 5" strokeLinecap="round" className="stroke-black/10 dark:stroke-white/10" />
          </svg>
        </div>
      </div>
    </LockedCard>
    <div className="lg:col-span-2">
      <LockedCard title="Monthly report" desc="Top lifts, most-trained muscle, undertrained target muscles and coaching notes.">
        <div className="grid gap-5 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2">
              <div className={`${SKEL} h-3 w-24`} />
              <div className="h-4 w-full rounded-md bg-black/6 dark:bg-white/8" />
              <div className="h-4 w-4/5 rounded-md bg-black/6 dark:bg-white/8" />
            </div>
          ))}
        </div>
      </LockedCard>
    </div>
  </div>
);

interface ExerciseResponse {
  exerciseId: string;
  points: Array<{ date: string; topWeightKg: number; bestE1RM: number; volumeKg: number; bestSetReps: number }>;
}

const ExerciseProgression: React.FC<{ exercises: AdvancedInsights['trainedExercises'] }> = ({ exercises }) => {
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
            <Spinner />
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

const MuscleDistribution: React.FC<{ rows: AdvancedInsights['muscleDistribution'] }> = ({ rows }) => {
  const sorted = [...rows].sort((a, b) => b.pct - a.pct);
  const max = Math.max(1, ...sorted.map((r) => r.pct));
  return (
    <section className={`${CARD} p-5 space-y-4`} aria-label="Muscle-group distribution">
      <CardHeading title="Muscle-group distribution" sub="Share of your working sets by muscle group" />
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

const MonthlyReport: React.FC<{ report: AdvancedInsights['report'] }> = ({ report }) => {
  const empty = report.topLifts.length === 0 && !report.mostTrained && report.notes.length === 0;
  return (
    <section className={`${CARD} p-5 space-y-4`} aria-label="Monthly report">
      <CardHeading title="Monthly report" sub={`Last ${report.periodDays} days`} />
      {empty ? (
        <p className={`text-sm ${MUTED}`}>Not enough training in this period to build a report yet.</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-3">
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

export const AdvancedAnalytics: React.FC<{ plan: 'free' | 'pro'; advanced: AdvancedInsights | null }> = ({ plan, advanced }) => {
  const { setConsumerTab, openPro } = useApp();
  const locked = plan === 'free' || !advanced;
  return (
    <section className="space-y-4" aria-labelledby="adv-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={`text-xs font-medium ${MUTED}`}>REPWISE Pro</p>
          <h2 id="adv-heading" className="font-display text-xl font-bold">Advanced analytics</h2>
        </div>
        {locked && (
          <button type="button" onClick={() => openPro('advanced_analytics')} className={BTN_PRIMARY}>
            See what Pro adds
          </button>
        )}
      </div>
      {locked ? (
        <AdvancedLocked />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <MuscleDistribution rows={advanced.muscleDistribution} />
          <ExerciseProgression exercises={advanced.trainedExercises} />
          <div className="lg:col-span-2">
            <MonthlyReport report={advanced.report} />
          </div>
        </div>
      )}
    </section>
  );
};

import { vol, wt, wtDelta } from '../../utils/units';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Check, Droplets, Flame, Plus, Sparkles, Trophy, Utensils } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TappedAmount } from '../../utils/amount';
import { apiRequest } from '../../utils/api';
import { setCoachAsk } from '../../utils/coachAsk';
import type { TodayResponse } from '../../types/today';
import type { PersonalRecord, WorkoutSession } from '../../types/repwise';

export const CARD = 'rounded-2xl bg-white p-5 dark:bg-[#151917] shadow-[0_1px_2px_rgba(0,0,0,0.05)] dark:shadow-none';
const MUTED = 'text-[#5A635C] dark:text-[#929B94]';
const LINK = 'inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#111412] hover:underline dark:text-[#B7F36B]';
const n = (v: number) => Math.round(v).toLocaleString();

const Head: React.FC<{ icon: typeof Flame; title: string; action?: { label: string; onClick: () => void } }> = ({ icon: I, title, action }) => (
  <div className="flex min-h-[44px] items-center justify-between gap-3">
    <h3 className="flex items-center gap-2.5 font-display text-lg font-bold"><I className="h-5 w-5 text-[#5E8F2E] dark:text-[#B7F36B]" aria-hidden="true" />{title}</h3>
    {action && <button type="button" onClick={action.onClick} className={LINK}>{action.label}</button>}
  </div>
);

/** Sessions against the weekly target, the streak, and minutes per day. */
export const WeekWidget: React.FC<{ today: TodayResponse; totals: { workouts: number; minutes: number } }> = ({ today, totals }) => {
  const { setConsumerTab } = useApp();
  const { days, streakDays, weeksOnTarget } = today.week;
  const { done, target } = today.decision.weekly;
  const total = (d: (typeof days)[number]) => d.trainingMin + d.cardioMin + d.mobilityMin;
  const max = Math.max(30, ...days.map(total));
  const other = days.some((d) => d.cardioMin + d.mobilityMin > 0);
  const now = days.find((d) => d.isToday);
  return (
    <section className={CARD} aria-label="This week">
      <Head icon={Flame} title="This week" action={{ label: 'Progress', onClick: () => setConsumerTab('progress') }} />
      <p className="mt-1 text-[15px]"><strong className="font-display text-2xl font-extrabold">{done}</strong> of {target} sessions{done >= target ? ', target reached' : ''}</p>
      <ol className="mt-4 grid grid-cols-7 gap-1.5" aria-label="Minutes per day">
        {days.map((d) => {
          const t = total(d);
          const label = `${d.weekday}: ${t > 0 ? `${t} minutes` : d.planned ? `${d.planned} planned` : 'nothing logged'}`;
          return (
            <li key={d.date} className="flex flex-col items-center gap-1.5" title={label}>
              <span className="sr-only">{label}</span>
              <span aria-hidden="true" className={`font-mono-tabular text-[11px] ${t > 0 ? '' : 'invisible'}`}>{t}</span>
              <span aria-hidden="true" className={`relative flex h-20 w-full max-w-[34px] flex-col justify-end overflow-hidden rounded-lg bg-black/5 dark:bg-white/[0.06] ${t === 0 && d.planned && d.date >= today.date ? 'shadow-[inset_0_0_0_1.5px_rgba(148,200,80,0.7)]' : ''}`}>
                <span className="w-full bg-[#5E8F2E] transition-[height] duration-500" style={{ height: `${((d.cardioMin + d.mobilityMin) / max) * 100}%` }} />
                <span className="w-full bg-[#B7F36B] transition-[height] duration-500" style={{ height: `${(d.trainingMin / max) * 100}%` }} />
              </span>
              <span aria-hidden="true" className={`text-xs ${d.isToday ? 'font-bold' : MUTED}`}>{d.weekday.slice(0, 1)}</span>
            </li>
          );
        })}
      </ol>
      {other && (
        <p className={`mt-2 flex gap-4 text-xs ${MUTED}`}>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#B7F36B]" />Workouts</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#5E8F2E]" />Cardio and mobility</span>
        </p>
      )}
      <p className={`mt-3 text-sm ${MUTED}`}>
        {weeksOnTarget > 1 ? `${weeksOnTarget} weeks in a row on target. ` : streakDays > 1 ? `${streakDays} training days without a long gap. ` : ''}
        {now && total(now) > 0 ? `${total(now)} min so far today. ` : ''}
        {totals.workouts > 0 ? `${n(totals.workouts)} workouts and ${totals.minutes >= 120 ? `${n(totals.minutes / 60)} hours` : `${n(totals.minutes)} min`} in total.` : 'Your first workout will show up here.'}
      </p>
    </section>
  );
};

export const CoachWidget: React.FC<{ today: TodayResponse }> = ({ today }) => {
  const { setConsumerTab, openExerciseDetail } = useApp();
  const c = today.coach;
  const ask = (q: string) => { setCoachAsk(q); setConsumerTab('coach'); };
  return (
    <section className={CARD} aria-label="Coach insight">
      <Head icon={Sparkles} title="Coach insight" />
      {c ? (
        <>
          <p className="mt-1 text-[15px] font-semibold">{c.title}</p>
          <p className={`mt-1 text-sm leading-relaxed ${MUTED}`}>{c.body}</p>
          <div className="mt-2 flex flex-wrap gap-x-5">
            <button type="button" className={LINK} onClick={() => ask(c.ask)}>Ask the coach <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" className={LINK} onClick={() => openExerciseDetail(c.exerciseId)}>View exercise</button>
          </div>
        </>
      ) : (
        <>
          <p className={`mt-1 text-sm leading-relaxed ${MUTED}`}>Log an exercise in at least two workouts and the coach will tell you when to add weight or reps.</p>
          <button type="button" className={LINK} onClick={() => ask('')}>Open AI Coach <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
        </>
      )}
    </section>
  );
};

export const NutritionWidget: React.FC<{ today: TodayResponse }> = ({ today }) => {
  const { setConsumerTab } = useApp();
  const f = today.nutrition;
  const bar = (label: string, v: number, t: number, unit: string) => (
    <div>
      <div className="flex justify-between text-sm"><span className="font-medium">{label}</span><span className={`font-mono-tabular ${MUTED}`}>{n(v)} / {n(t)} {unit}</span></div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={Math.round(t)} aria-valuenow={Math.min(Math.round(t), Math.round(v))}>
        <div className="h-full rounded-full bg-[#B7F36B] transition-[width] duration-500" style={{ width: `${Math.min(100, (v / Math.max(1, t)) * 100)}%` }} />
      </div>
    </div>
  );
  return (
    <section className={CARD} aria-label="Nutrition today">
      <Head icon={Utensils} title="Nutrition" action={{ label: f ? 'Log food' : 'Set a target', onClick: () => setConsumerTab('nutrition') }} />
      {f ? (
        <div className="mt-1 space-y-3">
          <p className="text-[15px]"><strong className="font-display text-2xl font-extrabold">{n(Math.abs(f.remainingKcal))}</strong> kcal {f.remainingKcal >= 0 ? 'left today' : 'over your target'}</p>
          {bar('Calories', f.consumedKcal, f.calorieTarget, 'kcal')}
          {bar('Protein', f.consumedProteinG, f.proteinG, 'g')}
          {f.entriesToday === 0 && <p className={`text-sm ${MUTED}`}>Nothing logged yet today.</p>}
        </div>
      ) : <p className={`mt-1 text-sm ${MUTED}`}>Set a calorie target and this shows what you have left each day.</p>}
    </section>
  );
};

export const WaterWidget: React.FC<{ today: TodayResponse }> = ({ today }) => {
  const { notify } = useApp();
  const [w, setW] = useState(today.water);
  const amount = useRef<TappedAmount | null>(null);
  useEffect(() => { if (today.water) { if (amount.current) amount.current.learn(today.water); else setW(today.water); } }, [today.water]);
  if (!w) return null;
  const add = (deltaMl: number) => {
    amount.current ??= new TappedAmount(w, {
      send: (d) => apiRequest<{ ml: number; goalMl: number }>('/api/nutrition/water', { method: 'PUT', body: JSON.stringify({ date: today.date, deltaMl: d }), keepalive: true }),
      show: setW,
      failed: (e, lost) => notify(e instanceof Error ? e.message : 'Could not update water.', 'error', { label: 'Try again', run: () => amount.current?.add(lost) }),
    });
    amount.current.add(deltaMl);
  };
  const pct = Math.min(100, (w.ml / Math.max(1, w.goalMl)) * 100);
  return (
    <section className={CARD} aria-label="Water today">
      <Head icon={Droplets} title="Water" />
      <p className="mt-1 text-[15px]" aria-live="polite"><strong className="font-display text-2xl font-extrabold">{(w.ml / 1000).toFixed(w.ml % 1000 ? 2 : 0)}</strong> of {(w.goalMl / 1000).toFixed(1)} L</p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10"><div className="h-full rounded-full bg-[#B7F36B] transition-[width] duration-500" style={{ width: `${pct}%` }} /></div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {[250, 500].map((ml) => (
          <button key={ml} type="button" onClick={() => add(ml)} className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-black/5 text-sm font-semibold transition hover:bg-black/10 active:scale-95 disabled:opacity-60 dark:bg-white/[0.07] dark:hover:bg-white/[0.12]"><Plus className="h-4 w-4" aria-hidden="true" />{ml} ml</button>
        ))}
        <button type="button" disabled={w.ml === 0} onClick={() => add(-250)} className={`min-h-[44px] rounded-xl text-sm font-semibold ${MUTED} hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/[0.07]`}>Undo 250</button>
      </div>
    </section>
  );
};

export const ScheduleWidget: React.FC<{ today: TodayResponse }> = ({ today }) => {
  const { setConsumerTab } = useApp();
  return (
    <section className={CARD} aria-label="Coming up">
      <Head icon={CalendarDays} title="Coming up" action={{ label: 'Workouts', onClick: () => setConsumerTab('workouts') }} />
      {today.schedule.length === 0 ? <p className={`mt-1 text-sm ${MUTED}`}>Nothing is scheduled for the next seven days. Pick training days on any workout to see them here.</p> : (
        <ul className="mt-1 divide-y divide-black/8 dark:divide-white/8">
          {today.schedule.map((s) => (
            <li key={`${s.date}-${s.planId}`} className="flex items-center gap-4 py-3">
              <span className="w-10 shrink-0 text-center"><span className={`block text-xs ${MUTED}`}>{s.weekday}</span><span className="block font-display text-lg font-bold leading-tight">{Number(s.date.slice(8))}</span></span>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">{s.title}</span><span className={`block text-[13px] ${MUTED}`}>{s.durationMin} min, {s.exerciseCount} exercises</span></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export const RecordsWidget: React.FC<{ today: TodayResponse; best: PersonalRecord[] }> = ({ today, best }) => {
  const { openExerciseDetail } = useApp();
  const fresh = today.records.length > 0;
  const rows = fresh
    ? today.records.map((r) => ({ id: r.exerciseId, name: r.exerciseName, set: `${wt(r.weightKg)} × ${r.reps}`, right: wtDelta(Math.round((r.estimated1RM - r.previousE1RM) * 10) / 10), e1: r.estimated1RM }))
    : best.slice(0, 3).map((r) => ({ id: r.exerciseId, name: r.exerciseName, set: `${wt(r.weightKg)} × ${r.reps}`, right: wt(r.estimated1RM), e1: r.estimated1RM }));
  return (
    <section className={CARD} aria-label={fresh ? 'Recent records' : 'Your best lifts'}>
      <Head icon={Trophy} title={fresh ? 'Recent records' : 'Your best lifts'} />
      {rows.length === 0 ? <p className={`mt-1 text-sm ${MUTED}`}>Finish a workout with weights to set your first best. Beat it later and it shows up here.</p> : (
        <>
          <ul className="mt-1 divide-y divide-black/8 dark:divide-white/8">
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => openExerciseDetail(r.id)} className="flex w-full items-center justify-between gap-3 py-3 text-left hover:opacity-80">
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold">{r.name}</span><span className={`block font-mono-tabular text-[13px] ${MUTED}`}>{r.set}</span></span>
                  <span className="shrink-0 font-mono-tabular text-sm font-bold text-[#3d6b0f] dark:text-[#B7F36B]">{r.right}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className={`text-xs ${MUTED}`}>{fresh ? 'Gain in estimated one-rep max over your previous best, last 30 days.' : 'Estimated one-rep max. No new records in the last 30 days.'}</p>
        </>
      )}
    </section>
  );
};

export const RecentWidget: React.FC<{ sessions: WorkoutSession[] }> = ({ sessions }) => (
  <section className={CARD} aria-label="Recent workouts">
    <Head icon={Check} title="Recent workouts" />
    {sessions.length === 0 ? <p className={`mt-1 text-sm ${MUTED}`}>Finish your first workout and it will show up here.</p> : (
      <ul className="mt-1 divide-y divide-black/8 dark:divide-white/8">
        {sessions.slice(0, 3).map((s) => (
          <li key={s.id} className="py-3">
            <p className="truncate text-sm font-semibold">{s.title}</p>
            <p className={`text-[13px] ${MUTED}`}>{new Date(s.completedAt).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}, {Math.round(s.durationSec / 60)} min, {s.totalSets} sets, {vol(s.totalVolumeKg)}</p>
          </li>
        ))}
      </ul>
    )}
  </section>
);

import React, { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus, Target } from 'lucide-react';
import type { CardioGoals, CardioPeriodSummary, CardioSummary } from '../../types/cardio';
import { apiRequest } from '../../utils/api';
import { ActivityBarChart } from '../Charts';
import { BTN_GHOST, BTN_PRIMARY, CARD, INPUT, MUTED, errMsg } from '../nutrition/ui';
import { Field, InlineError, fmtMinutes } from './shared';

const Delta: React.FC<{ cur: number; prev: number; unit?: string }> = ({ cur, prev, unit = '' }) => {
  const d = Math.round((cur - prev) * 10) / 10;
  const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
  return (
    <span className={`inline-flex items-center gap-0.5 font-mono-tabular text-[11px] ${MUTED}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {d === 0 ? 'same as last week' : `${d > 0 ? '+' : ''}${d}${unit} vs last week`}
    </span>
  );
};

const Tile: React.FC<{ label: string; value: React.ReactNode; delta?: React.ReactNode }> = ({ label, value, delta }) => (
  <div className="rounded-xl border border-black/8 dark:border-white/10 p-3 min-w-0">
    <p className={`text-xs ${MUTED}`}>{label}</p>
    <p className="font-mono-tabular text-xl font-bold mt-0.5 truncate">{value}</p>
    <div className="mt-0.5">{delta}</div>
  </div>
);

const GoalBar: React.FC<{ label: string; progress?: number; value: string; target: string }> = ({ label, progress, value, target }) => {
  const pct = Math.round((progress ?? 0) * 100);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className={`font-mono-tabular ${MUTED}`}>{value} / {target} · {pct}%</span>
      </div>
      <div role="progressbar" aria-label={`${label} goal`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2.5 overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
        <div className="h-full rounded-full bg-[#B7F36B] transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

const Totals: React.FC<{ p: CardioPeriodSummary }> = ({ p }) => (
  <span className="font-mono-tabular">
    {p.sessions} {p.sessions === 1 ? 'session' : 'sessions'} · {fmtMinutes(p.minutes)} · {p.distanceKm.toFixed(1)} km · ≈{p.calories} kcal est.
  </span>
);

const shortDate = (ymd: string) => {
  const [, m, d] = ymd.split('-');
  return `${Number(d)}/${Number(m)}`;
};

export const SummarySection: React.FC<{ summary: CardioSummary; onGoals: (g: CardioGoals) => void }> = ({ summary, onGoals }) => {
  const { week, previousWeek, month, previousMonth, goals, goalProgress } = summary;
  const [editing, setEditing] = useState(false);
  const hasGoals = goals.weeklyDistanceKm || goals.weeklyMinutes || goals.weeklySessions;
  const bars = summary.weekly.map((w, i) => ({ label: i % 2 === 1 ? shortDate(w.weekStart) : '', value: w.minutes, highlight: w.minutes > 0 }));
  const anyWeekly = summary.weekly.some((w) => w.minutes > 0);

  return (
    <div className="space-y-5">
      <section className={`${CARD} p-5 space-y-4`} aria-labelledby="week-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="week-heading" className="font-display text-lg font-bold">This week</h2>
          <p className={`text-xs ${MUTED}`}>Weeks start on Monday</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Sessions" value={week.sessions} delta={<Delta cur={week.sessions} prev={previousWeek.sessions} />} />
          <Tile label="Minutes" value={Math.round(week.minutes)} delta={<Delta cur={week.minutes} prev={previousWeek.minutes} unit=" min" />} />
          <Tile label="Distance" value={`${week.distanceKm.toFixed(1)} km`} delta={<Delta cur={week.distanceKm} prev={previousWeek.distanceKm} unit=" km" />} />
          <Tile label="Calories (est.)" value={`≈ ${week.calories}`} delta={<Delta cur={week.calories} prev={previousWeek.calories} unit=" kcal" />} />
        </div>
        <div className={`space-y-1 border-t border-black/8 dark:border-white/10 pt-3 text-xs ${MUTED}`}>
          <p><span className="font-semibold text-inherit">This month:</span> <Totals p={month} /></p>
          <p><span className="font-semibold">Last month:</span> <Totals p={previousMonth} /></p>
          <p>Calories are estimates unless you entered them.</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <section className={`${CARD} p-5 space-y-4`} aria-labelledby="goals-heading">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="goals-heading" className="font-display text-lg font-bold">Weekly goals</h2>
              <p className={`text-xs ${MUTED}`}>Progress this week</p>
            </div>
            {!editing && (
              <button type="button" onClick={() => setEditing(true)} className={BTN_GHOST}>
                <Target className="h-3.5 w-3.5" aria-hidden="true" /> {hasGoals ? 'Edit goals' : 'Set goals'}
              </button>
            )}
          </div>
          {editing ? (
            <GoalsEditor goals={goals} onCancel={() => setEditing(false)} onSaved={(g) => { onGoals(g); setEditing(false); }} />
          ) : hasGoals ? (
            <div className="space-y-4">
              {goals.weeklyDistanceKm ? <GoalBar label="Distance" progress={goalProgress.distance} value={`${week.distanceKm.toFixed(1)} km`} target={`${goals.weeklyDistanceKm} km`} /> : null}
              {goals.weeklyMinutes ? <GoalBar label="Active minutes" progress={goalProgress.minutes} value={`${Math.round(week.minutes)} min`} target={`${goals.weeklyMinutes} min`} /> : null}
              {goals.weeklySessions ? <GoalBar label="Sessions" progress={goalProgress.sessions} value={`${week.sessions}`} target={`${goals.weeklySessions}`} /> : null}
            </div>
          ) : (
            <p className={`text-sm ${MUTED}`}>No goals yet. Set a weekly distance, minutes or session target to see your progress here.</p>
          )}
        </section>

        <section className={`${CARD} p-5 space-y-3`} aria-labelledby="weekly-chart-heading">
          <div>
            <h2 id="weekly-chart-heading" className="font-display text-lg font-bold">Last 12 weeks</h2>
            <p className={`text-xs ${MUTED}`}>Active minutes per week, by week start (d/m)</p>
          </div>
          {anyWeekly ? (
            <>
              <div className="overflow-hidden"><ActivityBarChart data={bars} height={150} /></div>
              <ul className="sr-only">
                {summary.weekly.map((w) => (
                  <li key={w.weekStart}>Week of {w.weekStart}: {Math.round(w.minutes)} minutes, {w.sessions} sessions</li>
                ))}
              </ul>
            </>
          ) : (
            <p className={`flex h-36 items-center justify-center text-center text-sm ${MUTED}`}>Log a session to see your weekly minutes build up here.</p>
          )}
        </section>
      </div>
    </div>
  );
};

const GoalsEditor: React.FC<{ goals: CardioGoals; onSaved: (g: CardioGoals) => void; onCancel: () => void }> = ({ goals, onSaved, onCancel }) => {
  const [dist, setDist] = useState(goals.weeklyDistanceKm ? String(goals.weeklyDistanceKm) : '');
  const [mins, setMins] = useState(goals.weeklyMinutes ? String(goals.weeklyMinutes) : '');
  const [sess, setSess] = useState(goals.weeklySessions ? String(goals.weeklySessions) : '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const toVal = (v: string): number | null | 'bad' => {
    const t = v.trim().replace(',', '.');
    if (t === '') return null; // clears the goal
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 ? n : 'bad';
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const d = toVal(dist);
    const m = toVal(mins);
    const s = toVal(sess);
    if (d === 'bad' || m === 'bad' || s === 'bad') return setError('Goals must be positive numbers, or empty to clear a goal.');
    setSaving(true);
    try {
      const r = await apiRequest<{ goals: CardioGoals }>('/api/cardio/goals', {
        method: 'PUT',
        body: JSON.stringify({ weeklyDistanceKm: d, weeklyMinutes: m, weeklySessions: s }),
      });
      onSaved(r.goals);
    } catch (err) {
      setError(errMsg(err, 'Could not save your goals.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        <Field id="goal-dist" label="Distance (km)">
          <input id="goal-dist" type="number" inputMode="decimal" min={0} step="0.5" value={dist} onChange={(e) => setDist(e.target.value)} className={`${INPUT} font-mono-tabular`} placeholder="No goal" />
        </Field>
        <Field id="goal-mins" label="Minutes">
          <input id="goal-mins" type="number" inputMode="numeric" min={0} step="5" value={mins} onChange={(e) => setMins(e.target.value)} className={`${INPUT} font-mono-tabular`} placeholder="No goal" />
        </Field>
        <Field id="goal-sess" label="Sessions">
          <input id="goal-sess" type="number" inputMode="numeric" min={0} max={21} step="1" value={sess} onChange={(e) => setSess(e.target.value)} className={`${INPUT} font-mono-tabular`} placeholder="No goal" />
        </Field>
      </div>
      <p className={`text-xs ${MUTED}`}>Leave a field empty to clear that goal.</p>
      <InlineError message={error} />
      <div className="flex flex-wrap gap-2.5">
        <button type="submit" disabled={saving} className={BTN_PRIMARY}>{saving ? 'Saving…' : 'Save goals'}</button>
        <button type="button" onClick={onCancel} className={BTN_GHOST}>Cancel</button>
      </div>
    </form>
  );
};

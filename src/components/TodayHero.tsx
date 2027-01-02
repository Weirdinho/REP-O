import React from 'react';
import { ArrowRight, Moon, Play, RotateCw } from 'lucide-react';
import type { WorkoutPlan } from '../types/repwise';
import type { TodayResponse } from '../types/today';

interface Props {
  today: TodayResponse | null;
  error: boolean;
  onRetry: () => void;
  plans: WorkoutPlan[];
  onStart: (plan: WorkoutPlan) => void;
  onOpenPlanner: () => void;
  onOpenWorkouts: () => void;
}

const btnPrimary = 'inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#B7F36B] px-5 py-2.5 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95';
const btnGhost = 'inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-white/20 px-4 py-2.5 text-xs font-semibold text-[#F4F6F2] hover:bg-white/10 transition';

/** The top card of Home: one clear answer to "what should I do today?", with the reasons. All decisions come from the server. */
export const TodayHero: React.FC<Props> = ({ today, error, onRetry, plans, onStart, onOpenPlanner, onOpenWorkouts }) => {
  if (!today) {
    return (
      <div className="relative z-10 space-y-3" role="status" aria-live="polite">
        {error ? (
          <>
            <p className="font-display text-xl font-bold">Could not load today's suggestion</p>
            <p className="text-sm text-[#C8CFC9]">Check your connection. Your plans and history are safe.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={onRetry} className={btnPrimary}><RotateCw className="h-4 w-4" /><span>Try again</span></button>
              <button type="button" onClick={onOpenWorkouts} className={btnGhost}><span>Open my workouts</span></button>
            </div>
          </>
        ) : (
          <>
            <div className="h-3 w-32 rounded bg-white/15 animate-pulse" />
            <div className="h-8 w-64 rounded bg-white/15 animate-pulse" />
            <p className="sr-only">Loading today's suggestion</p>
          </>
        )}
      </div>
    );
  }
  const d = today.decision;
  const plan = d.workout ? plans.find((p) => p.id === d.workout!.planId) : undefined;
  const label = d.action === 'rest' ? 'Recovery' : d.action === 'optional' ? 'Optional today' : d.action === 'done' ? 'Today' : d.action === 'set_up' ? 'Get started' : d.action === 'train_lighter' ? "Today's workout · go lighter" : "Today's workout";

  return (
    <>
      <div className="relative z-10 space-y-3 max-w-xl">
        <p className="text-xs font-medium text-[#B7F36B]">{label}{today.programme ? ` · ${today.programme.label}` : ''}</p>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-balance">{d.headline}</h2>
        {d.workout && d.action !== 'rest' ? (
          <p className="text-xs sm:text-sm text-[#C8CFC9]">{d.workout.durationMin} min · {d.workout.exerciseCount} exercises · {d.workout.muscles.slice(0, 3).join(', ')}</p>
        ) : null}
        <ul className="space-y-1 text-xs sm:text-sm text-[#C8CFC9]" aria-label="Why this suggestion">
          {d.reasons.map((r) => <li key={r}>{r}</li>)}
        </ul>
      </div>

      <div className="relative z-10 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {d.action === 'set_up' ? (
            <button type="button" onClick={onOpenPlanner} className={btnPrimary}><span>{/plan/i.test(d.headline) ? 'Open Workouts' : 'Finish setup'}</span><ArrowRight className="h-4 w-4" /></button>
          ) : null}
          {plan && (d.action === 'train' || d.action === 'train_lighter' || d.action === 'optional') ? (
            <button type="button" onClick={() => onStart(plan)} className={btnPrimary}><Play className="h-4 w-4 fill-current" /><span>{d.action === 'optional' ? 'Do it anyway' : d.action === 'train_lighter' ? 'Start lighter workout' : 'Start Workout'}</span></button>
          ) : null}
          {plan && d.action === 'rest' ? (
            <button type="button" onClick={() => onStart(plan)} className={btnGhost}><Moon className="h-4 w-4" /><span>Train lighter instead</span></button>
          ) : null}
          {d.action !== 'set_up' ? (
            <button type="button" onClick={onOpenWorkouts} className={btnGhost}><span>See my plans</span><ArrowRight className="h-3.5 w-3.5" /></button>
          ) : null}
        </div>
        {d.alternatives.length > 0 && d.action !== 'set_up' && d.action !== 'done' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#C8CFC9]">
            <span>Prefer something else?</span>
            {d.alternatives.slice(0, 3).map((a) => {
              const p = plans.find((x) => x.id === a.planId);
              return p ? (
                <button key={a.planId} type="button" onClick={() => onStart(p)} className="hit relative min-h-[36px] rounded-full border border-white/20 px-3 font-semibold hover:bg-white/10">{a.title}</button>
              ) : null;
            })}
          </div>
        ) : null}
      </div>
    </>
  );
};

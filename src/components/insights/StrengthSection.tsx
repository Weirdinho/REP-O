import { amount, toW, unitName } from '../../utils/units';
import { useState } from 'react';
import { ArrowRight, Dumbbell, Lock, MessageCircle } from 'lucide-react';
import { STATUS_LABEL, askAboutLift, milestoneText, type TrainingInsightsResponse } from '../../utils/insightsClient';
import type { LiftTrend } from '../../utils/strengthTrends';
import { shortDay } from '../../utils/muscleMapClient';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, MUTED } from '../nutrition/ui';

/** Line of one lift over time, with the first, best and last value labelled in text below. */
function LiftLine({ lift }: { lift: LiftTrend }) {
  const W = 320, H = 84, pad = 8;
  const v = lift.points.map((p) => p.value), t = lift.points.map((p) => Date.parse(p.date));
  const min = Math.min(...v), span = Math.max(1, Math.max(...v) - min), t0 = t[0], ts = Math.max(1, t[t.length - 1] - t0);
  const pts = v.map((y, i) => [pad + ((t[i] - t0) / ts) * (W - 2 * pad), Math.max(...v) === min ? H / 2 : pad + (1 - (y - min) / span) * (H - 2 * pad)] as const);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${lift.name}: ${lift.points.map((p) => `${shortDay(p.date)} ${amount(p.value, lift.unit)}`).join(', ')}`}>
        <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" className="stroke-[#5b8a22] dark:stroke-[#B7F36B]" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={v[i] === lift.best ? 4 : 2.5} className="fill-[#5b8a22] dark:fill-[#B7F36B]"><title>{`${shortDay(lift.points[i].date)}: ${amount(v[i], lift.unit)}`}</title></circle>)}
      </svg>
      <figcaption className={`flex justify-between text-xs ${MUTED}`}><span>{shortDay(lift.points[0].date)}: {amount(v[0], lift.unit)}</span><span>{shortDay(lift.points[v.length - 1].date)}: {amount(v[v.length - 1], lift.unit)}</span></figcaption>
    </figure>
  );
}

const TONE: Record<LiftTrend['status'], string> = {
  progressing: 'text-[#3d6b0f] dark:text-[#B7F36B]', plateau: 'text-[#8a5a00] dark:text-[#F5C451]', slipping: 'text-[#8a5a00] dark:text-[#F5C451]', steady: MUTED, new: MUTED,
};

function Lift({ lift, onAsk, onOpenExercise }: { lift: LiftTrend; onAsk: (q: string) => void; onOpenExercise: (id: string) => void }) {
  const next = milestoneText(lift);
  return (
    <li className={`${CARD} space-y-3 p-4 sm:p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <button type="button" onClick={() => onOpenExercise(lift.exerciseId)} className="text-left font-display text-base font-bold underline-offset-2 hover:underline">{lift.name}</button>
          <p className={`text-sm font-semibold ${TONE[lift.status]}`}>{STATUS_LABEL[lift.status]}</p>
        </div>
        <p className="shrink-0 text-right"><span className="font-mono-tabular text-xl font-bold">{lift.unit === 'kg' ? toW(lift.best) : lift.best}</span> <span className={`text-xs ${MUTED}`}>{unitName(lift.unit)}</span><span className={`block text-xs ${MUTED}`}>{lift.unit === 'kg' ? 'best est. 1RM' : 'best set'}</span></p>
      </div>
      <p className="text-sm leading-relaxed">{lift.note}</p>
      {lift.points.length > 1 && <LiftLine lift={lift} />}
      {next && <p className={`text-sm ${MUTED}`}>{next}</p>}
      {lift.options.length > 0 && (
        <div className="rounded-xl bg-black/4 p-4 dark:bg-white/5">
          <h4 className="text-sm font-bold">Ways to get moving again</h4>
          <ol className="mt-2 space-y-3">
            {lift.options.map((o) => (
              <li key={o.kind} className="text-sm">
                {o.exerciseId ? <button type="button" onClick={() => onOpenExercise(o.exerciseId!)} className="text-left font-semibold underline underline-offset-2">{o.title}</button> : <p className="font-semibold">{o.title}</p>}
                <p className={`mt-0.5 text-xs leading-relaxed ${MUTED}`}>{o.why}</p>
              </li>
            ))}
          </ol>
          <p className={`mt-3 text-xs ${MUTED}`}>Pick one and give it a few weeks before trying another.</p>
        </div>
      )}
      {lift.status !== 'new' && <button type="button" onClick={() => onAsk(askAboutLift(lift))} className={BTN_GHOST}><MessageCircle className="h-4 w-4" aria-hidden="true" />Ask the coach</button>}
    </li>
  );
}

/** Where each lift is heading over the last 12 weeks, and what to do about the ones that stopped. */
export function StrengthSection({ data, error, loading, retry, onUpgrade, onAsk, onOpenExercise, onStart }: {
  data: TrainingInsightsResponse | null; error: string | null; loading: boolean; retry: () => void; onUpgrade: () => void; onAsk: (q: string) => void; onOpenExercise: (id: string) => void; onStart: () => void;
}) {
  const [all, setAll] = useState(false);
  if (!data) return loading ? <div className={`${CARD} h-56 animate-pulse`} role="status" aria-label="Loading strength" /> : <ErrorState message={error ?? 'Could not load your training insights.'} onRetry={retry} />;
  const { lifts, total } = data.strength, isPro = data.plan === 'pro', shown = all ? lifts : lifts.slice(0, 6);
  return (
    <section className="space-y-4" aria-labelledby="st-h" aria-busy={loading}>
      <div><h2 id="st-h" className="font-display text-xl font-bold">Strength</h2><p className={`text-sm ${MUTED}`}>The last 12 weeks. Estimated one-rep max is worked out from your best set.</p></div>
      {!lifts.length ? (
        <div className={`${CARD} space-y-3 p-8 text-center`}>
          <Dumbbell className="mx-auto h-7 w-7 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />
          <h3 className="font-display text-lg font-bold">No lifts to follow yet</h3>
          <p className={`text-sm ${MUTED}`}>Finish a workout with weights or reps and each exercise will show up here.</p>
          <button type="button" onClick={onStart} className={BTN_PRIMARY}>Find a workout</button>
        </div>
      ) : (
        <>
          <ul className="grid gap-4 lg:grid-cols-2 lg:items-start">{shown.map((l) => <Lift key={l.exerciseId} lift={l} onAsk={onAsk} onOpenExercise={onOpenExercise} />)}</ul>
          {lifts.length > shown.length && <button type="button" onClick={() => setAll(true)} className={BTN_GHOST}>Show {lifts.length - shown.length} more</button>}
          {!isPro && (
            <div className={`${CARD} space-y-3 p-5`}>
              <p className="flex items-start gap-2 text-sm font-semibold"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />See every lift, and catch a plateau early</p>
              <p className={`text-sm ${MUTED}`}>{total > lifts.length ? `You have ${total} lifts with history. ` : ''}Pro adds the full history of each lift, your next milestone, and what to change when progress stops.</p>
              <button type="button" onClick={onUpgrade} className={BTN_PRIMARY}>See what Pro adds <ArrowRight className="h-4 w-4" aria-hidden="true" /></button>
            </div>
          )}
        </>
      )}
      {error && <p role="status" className={`text-xs ${MUTED}`}>Could not refresh. Showing the last numbers. <button type="button" onClick={retry} className="font-semibold underline">Retry</button></p>}
    </section>
  );
}

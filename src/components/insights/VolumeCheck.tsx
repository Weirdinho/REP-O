import { useState } from 'react';
import { ChevronDown, Lock } from 'lucide-react';
import { BAND_LABEL, DIRECTION_LABEL, FLAG_LABEL, LOAD_LABEL, VOLUME_SCALE, sortMuscles, volumeWidth, type InsightMuscle, type TrainingInsightsResponse } from '../../utils/insightsClient';
import { BTN_GHOST, CARD, ErrorState, MUTED } from '../nutrition/ui';

/** Tiny bars, one per week, oldest first. The numbers are read out as text. */
export function WeekBars({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values);
  return (
    <div role="img" aria-label={`${label}, weighted sets per week, oldest first: ${values.join(', ')}`} className="flex h-10 items-end gap-1">
      {values.map((v, i) => <span key={i} className={`w-full max-w-4 rounded-sm ${v > 0 ? 'bg-[#6f9f34] dark:bg-[#B7F36B]' : 'bg-black/15 dark:bg-white/15'}`} style={{ height: `${Math.max(6, (v / max) * 100)}%` }} />)}
    </div>
  );
}

const Row = ({ m, onOpenExercise }: { m: InsightMuscle; onOpenExercise: (id: string) => void }) => {
  const [open, setOpen] = useState(false);
  const detail = m.note !== undefined;
  const head = (
    <span className="block w-full">
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-sm font-semibold">{m.muscle}{m.focus && <span className={`ml-2 text-xs font-medium ${MUTED}`}>Focus</span>}</span>
        <span className="flex shrink-0 items-center gap-2 text-xs">
          <span className={m.flag ? 'font-semibold text-[#8a5a00] dark:text-[#F5C451]' : MUTED}>{m.flag ? FLAG_LABEL[m.flag] : BAND_LABEL[m.band]}</span>
          <span className="w-8 text-right font-mono-tabular text-sm font-bold">{m.weeklyAvg}</span>
          {detail && <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />}
        </span>
      </span>
      <span aria-hidden="true" className="relative mt-2 block h-1.5 rounded-full bg-black/8 dark:bg-white/10">
        <span className={`absolute inset-y-0 left-0 rounded-full ${m.flag ? 'bg-[#E0A526]' : 'bg-[#6f9f34] dark:bg-[#B7F36B]'}`} style={{ width: `${volumeWidth(m.weeklyAvg) * 100}%` }} />
        {[10, 20].map((n) => <span key={n} className="absolute -inset-y-0.5 w-px bg-black/35 dark:bg-white/40" style={{ left: `${(n / VOLUME_SCALE) * 100}%` }} />)}
      </span>
    </span>
  );
  if (!detail) return <li className="py-3">{head}</li>;
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="min-h-[52px] w-full py-3 text-left focus-visible:outline-2 focus-visible:outline-[#B7F36B]">{head}</button>
      {open && (
        <div className="space-y-3 pb-4 text-sm">
          <p className="leading-relaxed">{m.note}</p>
          <p className={`text-xs ${MUTED}`}>
            {m.daysPerWeek} {m.daysPerWeek === 1 ? 'day' : 'days'} a week · {m.daysSince === null || m.daysSince === undefined ? 'not trained recently' : m.daysSince === 0 ? 'trained today' : `${m.daysSince} ${m.daysSince === 1 ? 'day' : 'days'} since last trained`}
            {m.load ? ` · ${LOAD_LABEL[m.load].toLowerCase()} load in the last 7 days` : ''}{m.direction ? ` · ${DIRECTION_LABEL[m.direction].toLowerCase()} against the month before` : ''}
          </p>
          {m.trend && m.trend.length > 1 && <WeekBars values={m.trend} label={m.muscle} />}
          {!!m.ideas?.length && (
            <div>
              <p className="text-xs font-semibold">Exercises you can add</p>
              <div className="mt-2 flex flex-wrap gap-2">{m.ideas.map((x) => <button key={x.exerciseId} type="button" onClick={() => onOpenExercise(x.exerciseId)} className={BTN_GHOST}>{x.name}</button>)}</div>
            </div>
          )}
        </div>
      )}
    </li>
  );
};

/** Weekly sets for every muscle group against the levels used in research. Pro adds what needs attention, trend and exercise ideas. */
export function VolumeCheck({ data, error, loading, retry, onUpgrade, onOpenExercise }: {
  data: TrainingInsightsResponse | null; error: string | null; loading: boolean; retry: () => void; onUpgrade: () => void; onOpenExercise: (id: string) => void;
}) {
  const [method, setMethod] = useState(false);
  if (!data) return loading ? <div className={`${CARD} h-56 animate-pulse`} role="status" aria-label="Loading weekly sets by muscle" /> : <ErrorState message={error ?? 'Could not load your training insights.'} onRetry={retry} />;
  const m = data.muscles, isPro = data.plan === 'pro';
  return (
    <section className={`${CARD} p-4 sm:p-5`} aria-labelledby="vc-h" aria-busy={loading}>
      <h3 id="vc-h" className="font-display text-base font-bold">Weekly sets by muscle</h3>
      {m.status !== 'ok' ? <p className={`mt-1 text-sm ${MUTED}`}>{m.reason}</p> : (
        <>
          <p className={`mt-1 text-xs ${MUTED}`}>Average over the last {m.weeks} weeks. The marks show 10 and 20 sets.</p>
          {isPro && <p className="mt-3 text-sm">{m.attention.length ? `Worth a look: ${m.attention.slice(0, 3).join(', ')}.` : 'Nothing stands out. Your training is spread well.'}</p>}
          <ul className="mt-2 divide-y divide-black/8 dark:divide-white/8">{sortMuscles(data).map((x) => <Row key={x.muscle} m={x} onOpenExercise={onOpenExercise} />)}</ul>
          {!isPro && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 p-3 dark:border-white/10">
              <p className="flex min-w-0 flex-1 basis-56 items-start gap-2 text-xs leading-relaxed"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />Pro shows which muscles need more or less, how each one has changed over 12 weeks, and exercises to add.</p>
              <button type="button" onClick={onUpgrade} className={BTN_GHOST}>See what Pro adds</button>
            </div>
          )}
          <button type="button" aria-expanded={method} onClick={() => setMethod((v) => !v)} className={`mt-2 min-h-[44px] text-xs font-semibold underline underline-offset-2 ${MUTED}`}>Where these levels come from</button>
          {method && <p className={`text-xs leading-relaxed ${MUTED}`}>{data.method}</p>}
        </>
      )}
      {error && <p role="status" className={`mt-2 text-xs ${MUTED}`}>Could not refresh. Showing the last numbers. <button type="button" onClick={retry} className="font-semibold underline">Retry</button></p>}
    </section>
  );
}

/** One line of context for the muscle group of the muscle tapped on the map. */
export function GroupContext({ m, weeks }: { m: InsightMuscle; weeks: number }) {
  return (
    <div className="rounded-xl bg-black/4 p-3 text-sm dark:bg-white/5">
      <p className="font-semibold">{m.muscle} overall</p>
      <p className={`mt-0.5 text-xs leading-relaxed ${MUTED}`}>{m.note ?? `About ${m.weeklyAvg} sets a week over ${weeks} weeks, a ${BAND_LABEL[m.band].toLowerCase()} level.`}{m.load ? ` Recovery estimate: ${LOAD_LABEL[m.load].toLowerCase()} load from the last 7 days${typeof m.daysSince === 'number' ? `, ${m.daysSince === 0 ? 'trained today' : `${m.daysSince} ${m.daysSince === 1 ? 'day' : 'days'} of rest so far`}` : ''}.` : ''}</p>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../utils/api';
import { changeLine, dayLine, dayText, milestoneFraction, milestoneText, monthLabels, yearLine, type ActivityResponse } from '../../utils/activityClient';
import type { CalendarDay, Consistency } from '../../utils/consistency';
import { CARD, ErrorState, MUTED } from '../nutrition/ui';

const CELL = 13, GAP = 3, STEP = CELL + GAP, TOP = 18;
const FILL = { workout: 'fill-[#7BB32E] dark:fill-[#B7F36B]', cardio: 'fill-[#33691E] dark:fill-[#5E8F2E]', mobility: 'fill-[#9AA59C] dark:fill-[#6E7A71]' } as const;

function Score({ c }: { c: Consistency }) {
  const change = changeLine(c);
  return (
    <section className={`${CARD} p-5`} aria-labelledby="cs-h">
      <h2 id="cs-h" className="font-display text-lg font-bold">Consistency score</h2>
      {c.score === null ? <p className={`mt-1 text-sm ${MUTED}`}>{c.note}</p> : (
        <>
          <p className="mt-2 flex items-baseline gap-2"><strong className="font-display text-4xl font-extrabold">{c.score}</strong><span className={`text-sm ${MUTED}`}>of 100</span><span className="ml-auto text-sm font-semibold">{c.label}</span></p>
          <ol className="mt-4 flex h-16 items-end gap-1.5" aria-label={`Share of your ${c.target}-day target per week`}>
            {c.weeks.map((w) => (
              <li key={w.start} className="relative h-full flex-1 overflow-hidden rounded-md bg-black/5 dark:bg-white/[0.06]" title={`Week of ${dayText(w.start)}: ${w.days} of ${c.target} days`}>
                <span className="absolute inset-x-0 bottom-0 bg-[#7BB32E] dark:bg-[#B7F36B]" style={{ height: `${w.pct}%` }} aria-hidden="true" />
                <span className="sr-only">Week of {dayText(w.start)}: {w.days} of {c.target} days</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm">{c.note}</p>
          {change && <p className={`text-sm ${MUTED}`}>{change}</p>}
        </>
      )}
      <p className={`mt-3 text-xs leading-relaxed ${MUTED}`}>The share of your weekly target you trained, averaged over up to eight full weeks. Training more than your target does not raise it, so rest days never cost you.</p>
    </section>
  );
}

function Year({ days }: { days: CalendarDay[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<CalendarDay | null>(null);
  useEffect(() => { if (box.current) box.current.scrollLeft = box.current.scrollWidth; }, []);
  const weeks = days.length / 7;
  return (
    <section className={`${CARD} min-w-0 p-5`} aria-labelledby="yr-h">
      <h2 id="yr-h" className="font-display text-lg font-bold">Your year</h2>
      <p className={`text-sm ${MUTED}`}>{yearLine(days)}</p>
      <div ref={box} tabIndex={0} role="group" aria-label="Calendar, scrolls sideways" className="mt-4 overflow-x-auto pb-1">
        <svg width={weeks * STEP} height={TOP + 7 * STEP} role="img" aria-label={`Activity calendar. ${yearLine(days)}`} className="block">
          {monthLabels(days).map((m) => <text key={m.week} x={m.week * STEP} y={11} fontSize="11" className="fill-[#5A635C] dark:fill-[#929B94]">{m.label}</text>)}
          {days.map((d, i) => d.future ? null : (
            <rect
              key={d.date} x={Math.floor(i / 7) * STEP} y={TOP + (i % 7) * STEP} width={CELL} height={CELL} rx={3} onClick={() => setPicked(d)}
              className={`cursor-pointer ${d.kind ? FILL[d.kind] : 'fill-black/[0.07] dark:fill-white/[0.08]'} ${picked?.date === d.date ? 'stroke-[#111412] dark:stroke-white' : ''}`} strokeWidth={1.5}
            ><title>{dayLine(d)}</title></rect>
          ))}
        </svg>
      </div>
      <ul className={`mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs ${MUTED}`}>
        {([['workout', 'Workout'], ['cardio', 'Cardio'], ['mobility', 'Mobility only']] as const).map(([k, l]) => <li key={k} className="flex items-center gap-1.5"><svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="2" className={FILL[k]} /></svg>{l}</li>)}
      </ul>
      <p className="mt-2 min-h-5 text-sm" aria-live="polite">{picked ? dayLine(picked) : <span className={MUTED}>Tap a day to see what you did.</span>}</p>
    </section>
  );
}

/** Consistency score, a year of active days and the next milestones, all counted from saved sessions. */
export function ActivitySection({ refreshKey }: { refreshKey: string | number }) {
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    let live = true;
    setError(null);
    apiRequest<ActivityResponse>('/api/progress/activity').then((r) => { if (live) setData(r); }).catch((e) => { if (live) setError(e instanceof Error && e.message ? e.message : 'Could not load your activity.'); });
    return () => { live = false; };
  }, []);
  useEffect(load, [load, refreshKey]);
  if (!data) return error ? <ErrorState message={error} onRetry={load} /> : <div className={`${CARD} h-56 animate-pulse`} role="status" aria-label="Loading your activity" />;
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"><Score c={data.consistency} /><Year days={data.calendar} /></div>
      <section className={`${CARD} p-5`} aria-labelledby="ms-h">
        <h2 id="ms-h" className="font-display text-lg font-bold">Milestones</h2>
        <ul className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {data.milestones.map((m) => (
            <li key={m.id}>
              <p className="flex items-baseline justify-between gap-3 text-sm"><span className="font-semibold">{m.label}</span><span className="font-mono-tabular font-bold">{milestoneText(m.value, m.unit)}</span></p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10" aria-hidden="true"><div className="h-full rounded-full bg-[#7BB32E] dark:bg-[#B7F36B]" style={{ width: `${milestoneFraction(m) * 100}%` }} /></div>
              <p className={`mt-1.5 text-xs ${MUTED}`}>{m.value >= m.next ? '' : `Next: ${milestoneText(m.next, m.unit)}. `}{m.reached !== null && m.reachedOn ? `Reached ${milestoneText(m.reached, m.unit)} on ${dayText(m.reachedOn)}.` : ''}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

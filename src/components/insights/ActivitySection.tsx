import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../utils/api';
import { lastAnswer } from '../../utils/answers';
import { dayLine, dayText, milestoneFraction, milestoneText, monthLabels, yearLine, type ActivityResponse } from '../../utils/activityClient';
import type { CalendarDay } from '../../utils/consistency';
import { CARD, MUTED } from '../nutrition/ui';

const CELL = 13, GAP = 3, STEP = CELL + GAP, TOP = 18;
const FILL = { workout: 'fill-[#7BB32E] dark:fill-[#B7F36B]', cardio: 'fill-[#33691E] dark:fill-[#5E8F2E]', mobility: 'fill-[#9AA59C] dark:fill-[#6E7A71]' } as const;

/** GET /api/progress/activity: the consistency score, a year of active days and the next milestones. */
export function useActivity(refreshKey: string | number) {
  const [data, setData] = useState<ActivityResponse | null>(() => lastAnswer('/api/progress/activity'));
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    let live = true;
    setError(null);
    apiRequest<ActivityResponse>('/api/progress/activity').then((r) => { if (live) setData(r); }).catch((e) => { if (live) setError(e instanceof Error && e.message ? e.message : 'Could not load your activity.'); });
    return () => { live = false; };
  }, []);
  useEffect(load, [load, refreshKey]);
  return { data, error, load };
}

/** A year of active days, one square each. */
export function YearMap({ days }: { days: CalendarDay[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<CalendarDay | null>(null);
  useEffect(() => { if (box.current) box.current.scrollLeft = box.current.scrollWidth; }, []);
  const weeks = days.length / 7;
  return (
    <div className="min-w-0">
      <p className={`text-sm ${MUTED}`}>{yearLine(days)}</p>
      <div ref={box} tabIndex={0} role="group" aria-label="Year, scrolls sideways" className="mt-3 overflow-x-auto pb-1">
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
      <p className="mt-2 min-h-5 text-sm" aria-live="polite">{picked ? dayLine(picked) : <span className={MUTED}>Tap a day to see what you did.</span>}</p>
    </div>
  );
}

/** The next round numbers, counted from saved sessions. Closed until asked for. */
export function Milestones({ items }: { items: ActivityResponse['milestones'] }) {
  return (
    <details className={`${CARD} group p-5`}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="font-display text-lg font-bold">Milestones</span><span className="text-xs font-semibold"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span></span>
      </summary>
      <ul className="mt-3 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
        {items.map((m) => (
          <li key={m.id}>
            <p className="flex items-baseline justify-between gap-3 text-sm"><span className="font-semibold">{m.label}</span><span className="font-mono-tabular font-bold">{milestoneText(m.value, m.unit)}</span></p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/8 dark:bg-white/10" aria-hidden="true"><div className="h-full rounded-full bg-[#7BB32E] dark:bg-[#B7F36B]" style={{ width: `${milestoneFraction(m) * 100}%` }} /></div>
            <p className={`mt-1.5 text-xs ${MUTED}`}>{m.value >= m.next ? '' : `Next: ${milestoneText(m.next, m.unit)}. `}{m.reached !== null && m.reachedOn ? `Reached ${milestoneText(m.reached, m.unit)} on ${dayText(m.reachedOn)}.` : ''}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}

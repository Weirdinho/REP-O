import { formatSets, shortDay } from '../../utils/muscleMapClient';

const AXIS_TEXT = 'fill-[#5A635C] dark:fill-[#929B94]';
const GRID = 'stroke-black/10 dark:stroke-white/10';

/** Weekly effective sets as bars (same look as the consistency chart). First and last week can be partial. */
export function MuscleTrendChart({ weeks, label }: { weeks: { weekStart: string; effectiveSets: number }[]; label: string }) {
  const W = 360;
  const H = 170;
  const left = 30;
  const right = 8;
  const top = 12;
  const bottom = 30;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const maxVal = Math.max(1, ...weeks.map((w) => w.effectiveSets));
  const yMax = Math.ceil(maxVal);
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const slot = plotW / Math.max(1, weeks.length);
  const barW = Math.min(24, slot * 0.62);
  const ticks = Array.from(new Set([0, Math.ceil(yMax / 2), yMax]));
  const summary = `${label}, effective sets per week: ${weeks.map((w) => `week of ${shortDay(w.weekStart)} ${formatSets(w.effectiveSets)}`).join('; ')}.`;
  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-label={summary}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} className={GRID} strokeWidth="1" />
            <text x={left - 6} y={y(t) + 3.5} textAnchor="end" className={`${AXIS_TEXT} font-mono-tabular`} fontSize="10">
              {t}
            </text>
          </g>
        ))}
        {weeks.map((w, i) => {
          const cx = left + slot * i + slot / 2;
          const h = (w.effectiveSets / yMax) * plotH;
          return (
            <g key={w.weekStart}>
              {w.effectiveSets > 0 ? (
                <rect x={cx - barW / 2} y={y(w.effectiveSets)} width={barW} height={Math.max(2, h)} rx="3" fill="#B7F36B" stroke="#3b6f00" strokeWidth="1">
                  <title>{`Week of ${shortDay(w.weekStart)}: ${formatSets(w.effectiveSets)} effective sets`}</title>
                </rect>
              ) : (
                <rect x={cx - barW / 2} y={top + plotH - 2} width={barW} height="2" rx="1" className="fill-black/20 dark:fill-white/20" />
              )}
            </g>
          );
        })}
        {weeks.length > 0 && (
          <>
            <text x={left + slot / 2} y={H - 10} textAnchor="middle" className={`${AXIS_TEXT} font-mono-tabular`} fontSize="10">
              {shortDay(weeks[0].weekStart)}
            </text>
            {weeks.length > 1 && (
              <text x={left + slot * (weeks.length - 1) + slot / 2} y={H - 10} textAnchor="middle" className={`${AXIS_TEXT} font-mono-tabular`} fontSize="10">
                {shortDay(weeks[weeks.length - 1].weekStart)}
              </text>
            )}
          </>
        )}
      </svg>
      <figcaption className="mt-1 text-[11px] text-[#5A635C] dark:text-[#929B94]">Weeks start on Monday; the first and last week may be partial.</figcaption>
    </figure>
  );
}

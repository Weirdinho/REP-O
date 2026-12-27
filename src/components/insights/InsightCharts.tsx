import React from 'react';

const AXIS_TEXT = 'fill-[#5A635C] dark:fill-[#929B94]';
const GRID = 'stroke-black/10 dark:stroke-white/10';

/** Visually hidden text alternative for charts. */
export const SrOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="sr-only">{children}</p>
);

const shortDate = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
};

/* ───────────── Weekly workouts vs target ───────────── */

export const WeeklyConsistencyChart: React.FC<{
  weeks: Array<{ weekStart: string; workouts: number }>;
  target: number;
}> = ({ weeks, target }) => {
  const W = 360;
  const H = 190;
  const left = 30;
  const right = 8;
  const top = 12;
  const bottom = 38;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const maxVal = Math.max(target, ...weeks.map((w) => w.workouts), 1);
  const yMax = Math.max(maxVal, 2);
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const slot = plotW / Math.max(1, weeks.length);
  const barW = Math.min(20, slot * 0.62);
  const ticks = Array.from(new Set([0, Math.ceil(yMax / 2), yMax]));
  const metCount = weeks.filter((w) => w.workouts >= target).length;

  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-label="Workouts per week for the last 12 weeks compared with your weekly target">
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
          const h = (w.workouts / yMax) * plotH;
          const met = w.workouts >= target;
          const current = i === weeks.length - 1;
          return (
            <g key={w.weekStart}>
              {w.workouts > 0 ? (
                <rect
                  x={cx - barW / 2}
                  y={y(w.workouts)}
                  width={barW}
                  height={h}
                  rx="3"
                  fill="#B7F36B"
                  fillOpacity={met ? 1 : 0.45}
                  stroke={current ? '#B7F36B' : 'none'}
                  strokeDasharray={current ? '3 2' : undefined}
                >
                  <title>{`Week of ${shortDate(w.weekStart)}: ${w.workouts} workout${w.workouts === 1 ? '' : 's'}`}</title>
                </rect>
              ) : (
                <rect x={cx - barW / 2} y={top + plotH - 2} width={barW} height="2" rx="1" className="fill-black/15 dark:fill-white/20">
                  <title>{`Week of ${shortDate(w.weekStart)}: 0 workouts`}</title>
                </rect>
              )}
              {(i % 2 === weeks.length % 2 || current) && (
                <text x={cx} y={H - bottom + 14} textAnchor="middle" className={`${AXIS_TEXT} font-mono-tabular`} fontSize="9">
                  {shortDate(w.weekStart)}
                </text>
              )}
            </g>
          );
        })}
        <line x1={left} x2={W - right} y1={y(target)} y2={y(target)} stroke="#B7F36B" strokeWidth="1.5" strokeDasharray="5 4" />
        <text x={W - right} y={y(target) - 4} textAnchor="end" className="fill-[#3d7a10] dark:fill-[#B7F36B] font-mono-tabular" fontSize="10" fontWeight="600">
          Target {target}
        </text>
        <text x={left + plotW / 2} y={H - 4} textAnchor="middle" className={AXIS_TEXT} fontSize="10">
          Week starting (Monday)
        </text>
        <text transform={`translate(8 ${top + plotH / 2}) rotate(-90)`} textAnchor="middle" className={AXIS_TEXT} fontSize="10">
          Workouts
        </text>
      </svg>
      <figcaption className="sr-only">
        Workouts per week, oldest to newest:{' '}
        {weeks.map((w) => `week of ${shortDate(w.weekStart)} ${w.workouts}`).join('; ')}. Weekly target is {target}; met in {metCount} of {weeks.length} weeks.
      </figcaption>
    </figure>
  );
};

/* ───────────── Multi-series time line chart ───────────── */

export interface LineSeries {
  name: string;
  color: string;
  dashed?: boolean;
  points: Array<{ date: string; value: number }>;
}

export const MultiLineChart: React.FC<{ series: LineSeries[]; unit: string; yLabel: string }> = ({ series, unit, yLabel }) => {
  const W = 360;
  const H = 210;
  const left = 38;
  const right = 12;
  const top = 12;
  const bottom = 36;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const all = series.flatMap((s) => s.points.map((p) => ({ t: Date.parse(p.date), v: p.value })));
  if (all.length === 0) return null;
  const minT = Math.min(...all.map((p) => p.t));
  const maxT = Math.max(...all.map((p) => p.t));
  const minV = Math.min(...all.map((p) => p.v));
  const maxV = Math.max(...all.map((p) => p.v));
  const pad = Math.max(1, (maxV - minV) * 0.12);
  const lo = Math.max(0, Math.floor(minV - pad));
  const hi = Math.ceil(maxV + pad);
  const span = Math.max(1, hi - lo);
  const x = (t: number) => (maxT === minT ? left + plotW / 2 : left + ((t - minT) / (maxT - minT)) * plotW);
  const y = (v: number) => top + plotH - ((v - lo) / span) * plotH;
  const ticks = [lo, lo + span / 2, hi].map((t) => Math.round(t));
  const dates = [minT, minT + (maxT - minT) / 2, maxT];

  return (
    <figure className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" role="img" aria-label={`${series.map((s) => s.name).join(' and ')} over time`}>
        {ticks.map((t, i) => (
          <g key={`${t}-${i}`}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} className={GRID} strokeWidth="1" />
            <text x={left - 6} y={y(t) + 3.5} textAnchor="end" className={`${AXIS_TEXT} font-mono-tabular`} fontSize="10">
              {t}
            </text>
          </g>
        ))}
        {series.map((s) => {
          const pts = s.points.map((p) => ({ x: x(Date.parse(p.date)), y: y(p.value), ...p }));
          return (
            <g key={s.name}>
              {pts.length > 1 && (
                <polyline
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={s.dashed ? '6 4' : undefined}
                  points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
                />
              )}
              {pts.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r="3.5" fill="#0B0D0C" stroke={s.color} strokeWidth="2">
                  <title>{`${s.name}, ${shortDate(p.date)}: ${p.value}${unit}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        {dates.map((t, i) => (
          <text
            key={i}
            x={Math.max(left, Math.min(W - right, x(t)))}
            y={H - bottom + 14}
            textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
            className={`${AXIS_TEXT} font-mono-tabular`}
            fontSize="9"
          >
            {shortDate(new Date(t).toISOString())}
          </text>
        ))}
        <text x={left + plotW / 2} y={H - 4} textAnchor="middle" className={AXIS_TEXT} fontSize="10">
          Date
        </text>
        <text transform={`translate(9 ${top + plotH / 2}) rotate(-90)`} textAnchor="middle" className={AXIS_TEXT} fontSize="10">
          {yLabel}
        </text>
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
        {series.map((s) => (
          <span key={s.name} className="inline-flex items-center gap-1.5 text-[#5A635C] dark:text-[#929B94]">
            <svg width="18" height="6" aria-hidden="true">
              <line x1="0" x2="18" y1="3" y2="3" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dashed ? '5 3' : undefined} />
            </svg>
            {s.name}
          </span>
        ))}
      </div>
      <figcaption className="sr-only">
        {series.map((s) => `${s.name}: ${s.points.map((p) => `${shortDate(p.date)} ${p.value}${unit}`).join(', ')}.`).join(' ')}
      </figcaption>
    </figure>
  );
};

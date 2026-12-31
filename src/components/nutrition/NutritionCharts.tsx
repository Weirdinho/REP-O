import { toW, wt } from '../../utils/units';
import React from 'react';
import type { NutritionSummaryDay } from '../../types/nutrition';

const ACCENT = '#B7F36B';
const WARN = '#F2A33A';

/** Big calorie ring: consumed against target, turns amber when over. */
export const CalorieRing: React.FC<{ consumed: number; target: number | null; size?: number }> = ({ consumed, target, size = 168 }) => {
  const stroke = 12;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const ratio = target && target > 0 ? consumed / target : 0;
  const over = ratio > 1;
  const offset = circ - Math.min(1, ratio) * circ;
  const remaining = target ? Math.round(target - consumed) : null;
  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={
        target
          ? `${Math.round(consumed)} of ${target} calories, ${Math.abs(remaining ?? 0)} ${over ? 'over' : 'remaining'}`
          : `${Math.round(consumed)} calories consumed`
      }
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-black/10 dark:stroke-white/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={over ? WARN : ACCENT}
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.4s ease' }}
        />
      </svg>
      <div className="absolute text-center">
        <p className="font-mono-tabular text-3xl font-bold leading-none">
          {target ? Math.abs(remaining ?? 0).toLocaleString() : Math.round(consumed).toLocaleString()}
        </p>
        <p className="mt-1 text-[11px] font-medium text-[#5A635C] dark:text-[#929B94]">
          {target ? (over ? 'kcal over' : 'kcal left') : 'kcal eaten'}
        </p>
      </div>
    </div>
  );
};

export const MacroBar: React.FC<{ label: string; value: number; target?: number | null; color?: string }> = ({
  label,
  value,
  target,
  color = ACCENT,
}) => {
  const pct = target && target > 0 ? Math.min(100, (value / target) * 100) : 0;
  const over = !!target && value > target * 1.05;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold">{label}</span>
        <span className="font-mono-tabular text-[#5A635C] dark:text-[#929B94]">
          {Math.round(value)}
          {target ? ` / ${Math.round(target)}` : ''} g
        </span>
      </div>
      <div
        className="mt-1.5 h-2 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden"
        role="progressbar"
        aria-label={`${label} progress`}
        aria-valuemin={0}
        aria-valuemax={target ?? 100}
        aria-valuenow={Math.round(value)}
      >
        <div className="h-full rounded-full transition-all duration-300" style={{ width: `${pct}%`, background: over ? WARN : color }} />
      </div>
    </div>
  );
};

const shortDate = (d: string) => d.slice(5).replace('-', '/');

/** Daily calories as bars with a dashed target line. */
export const CaloriesTrendChart: React.FC<{ days: NutritionSummaryDay[]; target?: number | null; height?: number }> = ({
  days,
  target,
  height = 190,
}) => {
  const width = 600;
  const padL = 34;
  const padB = 22;
  const padT = 10;
  const maxV = Math.max(1, target ?? 0, ...days.map((d) => d.kcal));
  const top = Math.ceil((maxV * 1.1) / 500) * 500;
  const plotH = height - padB - padT;
  const slot = (width - padL) / Math.max(1, days.length);
  const bw = Math.max(2, Math.min(26, slot * 0.7));
  const y = (v: number) => padT + (1 - v / top) * plotH;
  const ticks = [0, top / 2, top];
  const every = Math.max(1, Math.ceil(days.length / 6));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Daily calories compared with your target">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={padL} x2={width} y1={y(t)} y2={y(t)} className="stroke-black/8 dark:stroke-white/8" strokeWidth="1" />
          <text x={padL - 6} y={y(t) + 3} textAnchor="end" className="fill-[#5A635C] dark:fill-[#929B94]" fontSize="10">
            {Math.round(t)}
          </text>
        </g>
      ))}
      {days.map((d, i) => {
        const x = padL + i * slot + (slot - bw) / 2;
        const has = d.entryCount > 0;
        const h = has ? Math.max(2, plotH - (y(d.kcal) - padT)) : 0;
        const over = !!target && d.kcal > target * 1.1;
        return (
          <g key={d.date}>
            {has && (
              <rect x={x} y={padT + plotH - h} width={bw} height={h} rx={Math.min(4, bw / 2)} fill={over ? WARN : ACCENT}>
                <title>{`${d.date}: ${Math.round(d.kcal)} kcal`}</title>
              </rect>
            )}
            {i % every === 0 && (
              <text x={x + bw / 2} y={height - 6} textAnchor="middle" className="fill-[#5A635C] dark:fill-[#929B94]" fontSize="10">
                {shortDate(d.date)}
              </text>
            )}
          </g>
        );
      })}
      {target ? (
        <g>
          <line x1={padL} x2={width} y1={y(target)} y2={y(target)} stroke="#929B94" strokeDasharray="5 4" strokeWidth="1.5" />
          <text x={width} y={y(target) - 4} textAnchor="end" className="fill-[#5A635C] dark:fill-[#929B94]" fontSize="10">
            Target {Math.round(target)}
          </text>
        </g>
      ) : null}
    </svg>
  );
};

/** Body weight line over faint calorie bars. */
export const WeightCaloriesChart: React.FC<{ days: NutritionSummaryDay[]; height?: number }> = ({ days, height = 200 }) => {
  const width = 600;
  const padL = 36;
  const padR = 40;
  const padB = 22;
  const padT = 12;
  const plotH = height - padB - padT;
  const slot = (width - padL - padR) / Math.max(1, days.length);
  const bw = Math.max(2, Math.min(22, slot * 0.7));
  const maxK = Math.max(1000, ...days.map((d) => d.kcal));
  const topK = Math.ceil(maxK / 500) * 500;
  const ws = days.map((d) => d.weightKg).filter((w): w is number => typeof w === 'number');
  const minW = Math.min(...ws) - 0.5;
  const maxW = Math.max(...ws) + 0.5;
  const yW = (w: number) => padT + (1 - (w - minW) / Math.max(0.5, maxW - minW)) * plotH;
  const cx = (i: number) => padL + i * slot + slot / 2;
  const pts = days.map((d, i) => (typeof d.weightKg === 'number' ? { x: cx(i), y: yW(d.weightKg), w: d.weightKg, date: d.date } : null)).filter(Boolean) as {
    x: number;
    y: number;
    w: number;
    date: string;
  }[];
  const every = Math.max(1, Math.ceil(days.length / 6));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Body weight over daily calories">
      <line x1={padL} x2={width - padR} y1={padT + plotH} y2={padT + plotH} className="stroke-black/10 dark:stroke-white/10" />
      {days.map((d, i) =>
        d.entryCount > 0 ? (
          <rect
            key={d.date}
            x={cx(i) - bw / 2}
            y={padT + plotH - (d.kcal / topK) * plotH}
            width={bw}
            height={(d.kcal / topK) * plotH}
            rx={Math.min(3, bw / 2)}
            className="fill-black/12 dark:fill-white/14"
          >
            <title>{`${d.date}: ${Math.round(d.kcal)} kcal`}</title>
          </rect>
        ) : null
      )}
      {days.map((d, i) =>
        i % every === 0 ? (
          <text key={d.date} x={cx(i)} y={height - 6} textAnchor="middle" className="fill-[#5A635C] dark:fill-[#929B94]" fontSize="10">
            {shortDate(d.date)}
          </text>
        ) : null
      )}
      {pts.length > 1 && <polyline fill="none" stroke={ACCENT} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={pts.map((p) => `${p.x},${p.y}`).join(' ')} />}
      {pts.map((p) => (
        <circle key={p.date} cx={p.x} cy={p.y} r="4" fill="#0B0D0C" stroke={ACCENT} strokeWidth="2.5">
          <title>{`${p.date}: ${wt(p.w)}`}</title>
        </circle>
      ))}
      <text x={padL - 6} y={padT + 8} textAnchor="end" className="fill-[#5A635C] dark:fill-[#929B94]" fontSize="10">
        {toW(maxW)}
      </text>
      <text x={padL - 6} y={padT + plotH} textAnchor="end" className="fill-[#5A635C] dark:fill-[#929B94]" fontSize="10">
        {minW.toFixed(1)}
      </text>
      <text x={width - padR + 6} y={padT + 8} className="fill-[#5A635C] dark:fill-[#929B94]" fontSize="10">
        {topK}
      </text>
    </svg>
  );
};

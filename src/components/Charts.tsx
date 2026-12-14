import React from 'react';

interface BarPoint {
  label: string;
  value: number;
  highlight?: boolean;
}

export const ActivityBarChart: React.FC<{
  data: BarPoint[];
  unit?: string;
  height?: number;
}> = ({ data, unit = '', height = 140 }) => {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className="w-full">
      <div className="flex items-end justify-between gap-2" style={{ height }}>
        {data.map((d, i) => {
          const pct = Math.max(6, Math.round((d.value / maxVal) * 100));
          return (
            <div key={`${d.label}-${i}`} className="group flex flex-1 flex-col items-center gap-2 h-full justify-end">
              <span className="font-mono-tabular text-[11px] text-[#5A635C] dark:text-[#929B94] opacity-0 group-hover:opacity-100 transition-opacity">
                {d.value}
                {unit}
              </span>
              <div className="relative flex w-full max-w-[34px] flex-1 items-end rounded-lg bg-black/5 dark:bg-white/5 overflow-hidden">
                <div
                  className={`w-full rounded-lg transition-all duration-300 ${
                    d.highlight || d.value > 0
                      ? 'bg-[#B7F36B]'
                      : 'bg-black/10 dark:bg-white/10'
                  }`}
                  style={{ height: `${d.value === 0 ? 6 : pct}%` }}
                  title={`${d.label}: ${d.value}${unit}`}
                />
              </div>
              <span className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">{d.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface TrendPoint {
  label: string;
  value: number;
}

export const TrendLineChart: React.FC<{
  data: TrendPoint[];
  unit?: string;
  height?: number;
}> = ({ data, unit = '', height = 160 }) => {
  if (data.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center text-sm text-[#5A635C] dark:text-[#929B94]">
        No data recorded in this period yet.
      </div>
    );
  }

  const width = 460;
  const padX = 24;
  const padY = 20;
  const vals = data.map((d) => d.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(1, max - min);

  const points = data.map((d, idx) => {
    const x =
      data.length === 1
        ? width / 2
        : padX + (idx / (data.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (d.value - min) / span) * (height - padY * 2);
    return { x, y, ...d };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    points.length > 1
      ? `M ${points[0].x} ${height - padY} L ${points.map((p) => `${p.x} ${p.y}`).join(' L ')} L ${
          points[points.length - 1].x
        } ${height - padY} Z`
      : '';

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
        <defs>
          <linearGradient id="rw-trend-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B7F36B" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#B7F36B" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          className="stroke-black/10 dark:stroke-white/10"
          strokeWidth="1"
        />
        {areaPath && <path d={areaPath} fill="url(#rw-trend-grad)" />}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#B7F36B"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {points.map((p, i) => (
          <g key={`${p.label}-${i}`}>
            <circle cx={p.x} cy={p.y} r="4.5" fill="#0B0D0C" stroke="#B7F36B" strokeWidth="2.5" />
            <title>
              {p.label}: {p.value}
              {unit}
            </title>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex items-center justify-between px-2 font-mono-tabular text-[11px] text-[#5A635C] dark:text-[#929B94]">
        <span>{data[0]?.label}</span>
        {data.length > 2 && <span>{data[Math.floor(data.length / 2)]?.label}</span>}
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
};

export const CompletionRing: React.FC<{
  percent: number;
  size?: number;
  label?: string;
}> = ({ percent, size = 76, label }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const stroke = 7;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-black/10 dark:stroke-white/10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#B7F36B"
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute font-mono-tabular text-sm font-semibold text-[#111412] dark:text-[#F4F6F2]">
        {label ?? `${clamped}%`}
      </span>
    </div>
  );
};

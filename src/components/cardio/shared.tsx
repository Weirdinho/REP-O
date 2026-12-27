import React from 'react';
import { CARDIO_ACTIVITIES } from '../../types/cardio';
import type { CardioActivity, CardioSession, ValueSource } from '../../types/cardio';
import { activityInfo, formatPace } from '../../utils/cardioMath';
import { formatDurationShort } from '../../utils/cardioClient';
import { MUTED } from '../nutrition/ui';

export { CARDIO_ACTIVITIES };

export const SOURCE_LABEL: Record<ValueSource, string> = { entered: 'Entered', recorded: 'Recorded', estimated: 'Estimated' };
export const METHOD_LABEL: Record<CardioSession['method'], string> = { manual: 'Manual', timer: 'Timer', gps: 'GPS', device: 'Device' };

/** Small label that says where a value came from. */
export const SourceTag: React.FC<{ source?: ValueSource }> = ({ source }) =>
  source ? (
    <span className="inline-flex items-center rounded-md border border-black/10 dark:border-white/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#5A635C] dark:text-[#929B94]">
      {SOURCE_LABEL[source]}
    </span>
  ) : null;

export const paceOrSpeed = (s: Pick<CardioSession, 'activity' | 'paceSecPerKm' | 'speedKmh'>): { label: string; value: string } | null => {
  const style = activityInfo(s.activity).paceStyle;
  if (style === 'speed' && s.speedKmh) return { label: 'Speed', value: `${s.speedKmh.toFixed(1)} km/h` };
  if (s.paceSecPerKm) return { label: 'Pace', value: `${formatPace(s.paceSecPerKm)} /km` };
  if (s.speedKmh) return { label: 'Speed', value: `${s.speedKmh.toFixed(1)} km/h` };
  return null;
};

export const fmtKm = (km: number) => `${km >= 100 ? km.toFixed(0) : km.toFixed(2).replace(/0$/, '')} km`;

export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export const fmtMinutes = (m: number) => formatDurationShort(Math.round(m * 60));

export const Field: React.FC<{ id: string; label: string; hint?: string; children: React.ReactNode }> = ({ id, label, hint, children }) => (
  <div className="space-y-1">
    <label htmlFor={id} className="text-xs font-medium">
      {label}
    </label>
    {children}
    {hint && <p className={`text-[11px] ${MUTED}`}>{hint}</p>}
  </div>
);

export const ActivityLabel = (a: CardioActivity) => activityInfo(a).label;

export const InlineError: React.FC<{ message: string | null; id?: string }> = ({ message, id }) =>
  message ? (
    <p id={id} role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
      {message}
    </p>
  ) : null;

export const Stat: React.FC<{ label: string; value: React.ReactNode; sub?: React.ReactNode }> = ({ label, value, sub }) => (
  <div className="min-w-0">
    <p className={`text-xs ${MUTED}`}>{label}</p>
    <p className="font-mono-tabular text-xl font-bold mt-0.5 truncate">{value}</p>
    {sub && <div className={`font-mono-tabular text-xs mt-0.5 ${MUTED}`}>{sub}</div>}
  </div>
);

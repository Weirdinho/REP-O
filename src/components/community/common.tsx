import { AvatarBadge } from '../AvatarBadge';
import React from 'react';
import type { Challenge, ChallengeDifficulty, ChallengeMetric } from '../../types/engagement.ts';

/** YYYY-MM-DD → local Date (no timezone shift). */
export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export const fmtDay = (s: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => parseDay(s).toLocaleDateString(undefined, opts);
export const fmtRange = (a: string, b: string) => `${fmtDay(a)} – ${fmtDay(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
export const todayLocal = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const num = (n: number, digits = 1) => (Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : '0');

export const METRICS: Array<{ id: ChallengeMetric; label: string; unit: string; max: number }> = [
  { id: 'workouts', label: 'Qualifying workouts', unit: 'workouts', max: 200 },
  { id: 'active_days', label: 'Active days', unit: 'days', max: 92 },
  { id: 'streak_days', label: 'Longest active streak', unit: 'days', max: 92 },
  { id: 'weeks_with_4_days', label: 'Weeks with 4+ active days', unit: 'weeks', max: 13 },
  { id: 'cardio_sessions', label: 'Verified cardio sessions', unit: 'sessions', max: 200 },
  { id: 'cardio_distance_km', label: 'Cardio distance', unit: 'km', max: 2000 },
  { id: 'cardio_minutes', label: 'Cardio minutes', unit: 'min', max: 20000 },
  { id: 'total_reps', label: 'Total reps', unit: 'reps', max: 50000 },
  { id: 'muscle_sets', label: 'Sets for one muscle group', unit: 'sets', max: 1000 },
];

export const DIFFICULTY: Record<ChallengeDifficulty, { label: string; tone: 'emerald' | 'sky' | 'violet' }> = {
  beginner: { label: 'Beginner', tone: 'emerald' },
  intermediate: { label: 'Intermediate', tone: 'sky' },
  advanced: { label: 'Advanced', tone: 'violet' },
};

/** "3 days left", "Last day", "Starts in 5 days", "Ended". */
export function timeLeftLabel(c: Pick<Challenge, 'status' | 'daysLeft' | 'startDate'>): string {
  if (c.status === 'ended') return 'Ended';
  if (c.status === 'upcoming') {
    const n = Math.max(1, Math.round((parseDay(c.startDate).getTime() - parseDay(todayLocal()).getTime()) / 86_400_000));
    return n === 1 ? 'Starts tomorrow' : `Starts in ${n} days`;
  }
  const d = c.daysLeft ?? 0;
  return d <= 1 ? 'Last day' : `${d} days left`;
}
export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Full Body'];

export const Chip: React.FC<{ children: React.ReactNode; tone?: 'neutral' | 'lime' | 'amber' | 'sky' | 'violet' | 'emerald' }> = ({ children, tone = 'neutral' }) => {
  const tones = {
    neutral: 'border-black/12 text-[#5A635C] dark:border-white/12 dark:text-[#929B94]',
    lime: 'border-[#B7F36B]/50 bg-[#B7F36B]/15 text-[#2F5A00] dark:text-[#B7F36B]',
    amber: 'border-amber-500/40 text-amber-700 dark:text-amber-300',
    sky: 'border-sky-500/40 text-sky-700 dark:text-sky-300',
    violet: 'border-violet-500/40 text-violet-700 dark:text-violet-300',
    emerald: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
};

export const ProgressBar: React.FC<{ fraction: number; label: string }> = ({ fraction, label }) => {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
      <div className="h-full rounded-full bg-[#B7F36B] transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
};

export const Avatar: React.FC<{ name: string; url?: string; avatarId?: string; size?: number }> = ({ name, url, avatarId, size = 36 }) => {
  const [broken, setBroken] = React.useState(false);
  const style = { width: size, height: size };
  if (avatarId) return <AvatarBadge avatarId={avatarId} seed={name} name={name} size={size} />;
  if (url && !broken) return <img src={url} alt="" style={style} onError={() => setBroken(true)} className="shrink-0 rounded-full object-cover" />;
  return (
    <span style={style} aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-full bg-black/8 text-xs font-bold uppercase text-[#5A635C] dark:bg-white/10 dark:text-[#B7F36B]">
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
};

export const SegmentedControl = <T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Array<{ id: T; label: string }>; label: string }) => (
  <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1">
    {options.map((o) => (
      <button
        key={o.id}
        type="button"
        aria-pressed={value === o.id}
        onClick={() => onChange(o.id)}
        className={`min-h-[44px] shrink-0 rounded-lg px-3.5 text-xs font-semibold transition sm:min-h-[36px] ${value === o.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#5A635C] dark:text-[#929B94]'}`}
      >
        {o.label}
      </button>
    ))}
  </div>
);

export const InlineError: React.FC<{ message: string | null }> = ({ message }) =>
  message ? (
    <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-300">
      {message}
    </p>
  ) : null;

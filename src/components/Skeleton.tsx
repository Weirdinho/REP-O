import React from 'react';

/** Grey placeholder block. Give it the size of what it stands in for so nothing jumps when the content arrives. */
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span aria-hidden="true" className={`block animate-pulse rounded-lg bg-black/8 dark:bg-white/8 ${className}`} />
);

/** A page whose code is still on its way: a title, a wide card and two smaller ones, which is what most pages start with. */
export const PageSkeleton: React.FC = () => (
  <div role="status" aria-label="Loading page" className="space-y-5">
    <Skeleton className="h-8 w-44" />
    <div className="space-y-4 rounded-2xl bg-white p-5 dark:bg-[#151917]"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-36 w-full" /><Skeleton className="h-11 w-full sm:w-40" /></div>
    <div className="grid gap-5 sm:grid-cols-2"><SkeletonCard lines={3} /><SkeletonCard lines={3} /></div>
  </div>
);

/** Rows of a list: a picture or icon, two lines, and a value at the end. */
export const SkeletonRows: React.FC<{ rows?: number; label: string; picture?: boolean; className?: string }> = ({ rows = 4, label, picture = true, className = '' }) => (
  <div role="status" aria-label={label} className={`divide-y divide-black/6 dark:divide-white/6 ${className}`}>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex items-center gap-3 px-4 py-3.5">
        {picture && <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />}
        <div className="min-w-0 flex-1 space-y-2"><Skeleton className={`h-4 ${['w-1/2', 'w-2/3', 'w-2/5'][i % 3]}`} /><Skeleton className="h-3 w-1/3" /></div>
        <Skeleton className="h-4 w-12 shrink-0" />
      </div>
    ))}
  </div>
);

/** A chart: a title, bars of different heights. */
export const SkeletonChart: React.FC<{ label: string; className?: string }> = ({ label, className = '' }) => (
  <div role="status" aria-label={label} className={`space-y-4 rounded-2xl bg-white p-5 dark:bg-[#151917] ${className}`}>
    <Skeleton className="h-5 w-2/5" />
    <div className="flex h-32 items-end gap-2">{[45, 70, 38, 86, 60, 74, 52, 92].map((h, i) => <span key={i} aria-hidden="true" style={{ height: `${h}%` }} className="block flex-1 animate-pulse rounded-t-md bg-black/8 dark:bg-white/8" />)}</div>
  </div>
);

/** Cards in a grid: challenges, badges, meals. */
export const SkeletonGrid: React.FC<{ cards?: number; label: string; className?: string }> = ({ cards = 4, label, className = 'sm:grid-cols-2' }) => (
  <div role="status" aria-label={label} className={`grid gap-4 ${className}`}>
    {Array.from({ length: cards }, (_, i) => (
      <div key={i} className="space-y-3 rounded-2xl bg-white p-5 dark:bg-[#151917]"><div className="flex items-center gap-3"><Skeleton className="h-11 w-11 shrink-0 rounded-xl" /><Skeleton className="h-5 w-1/2" /></div><Skeleton className="h-4 w-full" /><Skeleton className="h-2 w-full rounded-full" /></div>
    ))}
  </div>
);

/** Card-shaped placeholder: a title and a few lines. */
export const SkeletonCard: React.FC<{ lines?: number; /** Left out inside something that already says what is loading. */ label?: string; className?: string }> = ({ lines = 2, label, className = '' }) => (
  <div {...(label ? { role: 'status', 'aria-label': label } : { 'aria-hidden': true })} className={`space-y-3 rounded-2xl bg-white p-5 dark:bg-[#151917] ${className}`}>
    <Skeleton className="h-5 w-2/5" />
    {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={`h-4 ${i === lines - 1 ? 'w-3/5' : 'w-full'}`} />)}
  </div>
);

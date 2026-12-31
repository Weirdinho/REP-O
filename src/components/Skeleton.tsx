import React from 'react';

/** Grey placeholder block. Give it the size of what it stands in for so nothing jumps when the content arrives. */
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span aria-hidden="true" className={`block animate-pulse rounded-lg bg-black/8 dark:bg-white/8 ${className}`} />
);

/** Card-shaped placeholder: a title and a few lines. */
export const SkeletonCard: React.FC<{ lines?: number; label: string; className?: string }> = ({ lines = 2, label, className = '' }) => (
  <div role="status" aria-label={label} className={`space-y-3 rounded-2xl bg-white p-5 dark:bg-[#151917] ${className}`}>
    <Skeleton className="h-5 w-2/5" />
    {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={`h-4 ${i === lines - 1 ? 'w-3/5' : 'w-full'}`} />)}
  </div>
);

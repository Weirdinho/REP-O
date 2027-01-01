import React, { useMemo, useState } from 'react';
import type { Exercise } from '../../types/repwise';
import { StickFigurePlayer } from '../StickFigurePlayer';
import { MUSCLES, resolveMuscles } from '../../utils/anatomy';
import { fmtCount, type PublicStats } from './usePublicStats';

const DEMO_IDS = ['barbell-bench-press', 'barbell-back-squat', 'conventional-deadlift', 'pull-up', 'romanian-deadlift'];

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface Props {
  exercises: Exercise[];
  stats: PublicStats | null;
  onStart: () => void;
}

export const DemoSection: React.FC<Props> = ({ exercises, stats, onStart }) => {
  const picks = useMemo(
    () => DEMO_IDS.map((id) => exercises.find((e) => e.id === id)).filter((e): e is Exercise => !!e),
    [exercises]
  );
  const [selected, setSelected] = useState(DEMO_IDS[0]);
  const current = picks.find((e) => e.id === selected) ?? picks[0];
  const muscles = useMemo(() => (current ? resolveMuscles(current) : null), [current]);
  const names = (ids: string[]) => ids.map((m) => MUSCLES[m as keyof typeof MUSCLES]?.name ?? m);

  return (
    <section id="demo" aria-labelledby="demo-title" className="scroll-mt-16 border-t border-black/8 py-16 dark:border-white/8 lg:py-20">
      <div className="mx-auto grid grid-cols-1 max-w-6xl gap-10 px-5 lg:grid-cols-12 lg:items-start">
        <div className="space-y-6 lg:col-span-5">
          <div className="space-y-3">
            <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#5A635C] dark:text-[#929B94]">
              {stats ? `${fmtCount(stats.exercises)} exercises in the library` : 'Exercise library'}
            </p>
            <h2 id="demo-title" className="font-display text-3xl font-bold leading-tight text-balance">
              See the movement from the front and from the side.
            </h2>
            <p className="text-base leading-relaxed text-[#5A635C] dark:text-[#929B94]">
              Every exercise is an animated stick figure with the working muscles highlighted. Switch camera angle to check depth, bar path and
              spine position, slow it down, and tap a muscle to see its role. This is the real player from the app, loaded with the real library.
            </p>
          </div>

          {picks.length > 0 && (
            <div role="group" aria-label="Choose an exercise to preview" className="flex flex-wrap gap-2">
              {picks.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={current?.id === e.id}
                  onClick={() => setSelected(e.id)}
                  className={`min-h-[44px] rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:focus-visible:outline-[#B7F36B] ${
                    current?.id === e.id
                      ? 'bg-[#111412] text-white dark:bg-[#B7F36B] dark:text-[#0B0D0C]'
                      : 'border border-black/15 text-[#3C443E] hover:bg-black/5 dark:border-white/15 dark:text-[#C9D0CA] dark:hover:bg-white/5'
                  }`}
                >
                  {e.name}
                </button>
              ))}
            </div>
          )}

          {current && muscles && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 border-t border-black/8 pt-5 text-sm dark:border-white/8">
              <dt className="text-[#5A635C] dark:text-[#929B94]">Primary</dt>
              <dd className="font-medium">{names(muscles.primary).join(', ') || current.muscleGroup}</dd>
              {muscles.secondary.length > 0 && (
                <>
                  <dt className="text-[#5A635C] dark:text-[#929B94]">Supporting</dt>
                  <dd className="font-medium">{names(muscles.secondary).join(', ')}</dd>
                </>
              )}
              <dt className="text-[#5A635C] dark:text-[#929B94]">Suggested</dt>
              <dd className="font-mono-tabular font-medium">
                {current.recommendedSets} × {current.recommendedReps} · rest {current.recommendedRestSec}s
              </dd>
            </dl>
          )}

          <button
            type="button"
            onClick={onStart}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-black/15 px-5 text-sm font-semibold transition hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4C8A12] dark:border-white/15 dark:hover:bg-white/5 dark:focus-visible:outline-[#B7F36B]"
          >
            Browse the full library free
          </button>
        </div>

        <div className="lg:col-span-7">
          {current ? (
            <div className="mx-auto max-w-[460px]">
              <StickFigurePlayer exercise={current} autoPlay={!prefersReducedMotion()} />
            </div>
          ) : (
            <div
              className="mx-auto flex aspect-square max-w-[460px] items-center justify-center rounded-2xl border border-black/10 bg-[#101311] p-6 text-center text-sm text-[#929B94] dark:border-white/10"
              role="status"
            >
              {exercises.length === 0 ? 'Loading the exercise library…' : 'The demo exercises are unavailable right now. Sign up to browse the full library.'}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

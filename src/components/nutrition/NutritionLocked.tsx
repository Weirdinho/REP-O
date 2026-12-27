import React from 'react';
import { Check, Lock, UtensilsCrossed } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED } from './ui';

const BENEFITS = [
  'Calorie and macro goals built from your own stats',
  'Nigerian and international food database',
  'Log meals and track protein, carbs and fat',
  'Weekly trends and progress',
  'Insights tied to your workouts',
];

const Bar: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`rounded-full bg-black/8 dark:bg-white/10 ${className}`} />
);

/** Shown instead of the Nutrition page for free users. Makes no API calls. */
export const NutritionLocked: React.FC<{ onBrowseIdeas?: () => void }> = ({ onBrowseIdeas }) => {
  const { setConsumerTab } = useApp();
  return (
    <div className="space-y-5">
      <div>
        <p className={`text-xs font-medium ${MUTED}`}>Food log & calories</p>
        <h1 className="font-display text-2xl font-bold tracking-tight">Nutrition</h1>
      </div>

      <div className={`${CARD} p-6 sm:p-8`}>
        <div className="grid gap-8 md:grid-cols-2 md:items-center">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-black/12 dark:border-white/12 px-2 py-1 text-[11px] font-semibold">
              <Lock className="h-3 w-3" aria-hidden="true" /> REPWISE Pro
            </span>
            <h2 className="font-display text-xl font-bold">Nutrition tracking is part of Pro</h2>
            <p className={`text-sm ${MUTED}`}>Log what you eat and see how it fits your training.</p>
            <ul className="space-y-2">
              {BENEFITS.map((b) => (
                <li key={b} className="flex items-start gap-2 text-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#B7F36B]" aria-hidden="true" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setConsumerTab('pricing')} className={BTN_PRIMARY}>
              Upgrade to Pro
            </button>
            {onBrowseIdeas && (
              <div className="border-t border-black/8 dark:border-white/8 pt-4">
                <p className={`mb-2 text-xs ${MUTED}`}>Not ready to upgrade? Meal ideas are free to browse.</p>
                <button type="button" onClick={onBrowseIdeas} className={BTN_GHOST}>
                  <UtensilsCrossed className="h-4 w-4 text-[#B7F36B]" /> Browse meal ideas
                </button>
              </div>
            )}
          </div>

          {/* Muted skeleton preview of the dashboard */}
          <div aria-hidden="true" className="pointer-events-none select-none opacity-60">
            <div className="rounded-xl border border-black/8 dark:border-white/8 p-4 space-y-4">
              <div className="flex items-center gap-4">
                <div className="h-20 w-20 shrink-0 rounded-full border-[8px] border-black/8 dark:border-white/10" />
                <div className="flex-1 space-y-2">
                  <Bar className="h-3 w-2/3" />
                  <Bar className="h-3 w-1/2" />
                </div>
              </div>
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-1.5">
                  <Bar className="h-2.5 w-16" />
                  <Bar className="h-2 w-full" />
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-10 rounded-lg bg-black/5 dark:bg-white/5" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

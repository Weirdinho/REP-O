import React from 'react';
import { Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { PlanFeatureId } from '../../data/planFeatures';
import { BTN_GHOST, CARD, MUTED } from '../nutrition/ui';

/** What Pro adds to the section above it. One per section, at the end, in words: no greyed-out charts. */
export const ProNote: React.FC<{ title: string; text: string; feature: PlanFeatureId }> = ({ title, text, feature }) => {
  const { openPro } = useApp();
  return (
    <section className={`${CARD} flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5`} aria-label={`${title} (Pro)`}>
      <div className="min-w-0 flex-1 basis-64">
        <p className="flex items-start gap-2 text-sm font-semibold"><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{title}</p>
        <p className={`mt-1 text-sm ${MUTED}`}>{text}</p>
      </div>
      <button type="button" onClick={() => openPro(feature)} className={BTN_GHOST}>See what Pro adds</button>
    </section>
  );
};

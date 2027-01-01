import { wt } from '../../utils/units';
import React from 'react';
import { ArrowDownRight, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RichResponse } from '../RichResponse';
import { BTN_GHOST, CARD, MUTED } from '../nutrition/ui';
import type { RecommendationsPayload } from '../../utils/trainingClient';

export const DeloadBanner: React.FC<{ advice: NonNullable<RecommendationsPayload['deloadAdvice']> }> = ({ advice }) => {
  if (!advice.length) return null;
  return (
    <div className="rounded-2xl border border-amber-500/40 bg-amber-400/10 p-5 space-y-2" role="note">
      <div className="flex items-center gap-2">
        <ArrowDownRight className="h-4 w-4" aria-hidden="true" />
        <h3 className="font-display text-base font-bold">Deload advice</h3>
      </div>
      <p className="text-sm">A lighter week can help stalled lifts. These suggestions come from your logged weights, reps and effort only.</p>
      <ul className="space-y-2">
        {advice.map((d) => (
          <li key={d.exerciseId} className="text-sm">
            <span className="font-semibold">{d.exerciseName ?? 'Exercise'}</span>
            {d.nextWeightKg !== null && <span className="font-mono-tabular"> · {wt(d.nextWeightKg)}</span>}
            {d.targetSets !== null && <span className="font-mono-tabular"> × {d.targetSets} sets</span>}
            {d.reasons.length > 0 && <span className={`block text-xs ${MUTED}`}>{d.reasons.join(' ')}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
};

export const StalledLifts: React.FC<{ lifts: NonNullable<RecommendationsPayload['stalledLifts']> }> = ({ lifts }) => {
  const { openExerciseDetail } = useApp();
  if (!lifts.length) return null;
  return (
    <div className={`${CARD} p-5 space-y-3`}>
      <h3 className="font-display text-base font-bold">Stalled lifts</h3>
      <ul className="divide-y divide-black/8 dark:divide-white/8">
        {lifts.map((l) => (
          <li key={l.exerciseId} className="py-3 space-y-2">
            <p className="text-sm font-semibold">{l.exerciseName ?? 'Exercise'} <span className={`text-xs font-normal ${MUTED}`}>· {l.sessionsAnalysed} sessions</span></p>
            {l.reasons.length > 0 && <p className={`text-xs ${MUTED}`}>{l.reasons.join(' ')}</p>}
            {l.substitutions.length > 0 && (
              <div>
                <p className={`text-xs ${MUTED}`}>Alternatives to try (open for details):</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {l.substitutions.map((s) => (
                    <button key={s.exerciseId} type="button" onClick={() => openExerciseDetail(s.exerciseId)} className={BTN_GHOST} title={s.reason}>
                      {s.name}{s.equipment ? ` · ${s.equipment}` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export const ExplanationPanel: React.FC<{ source?: 'ai' | 'deterministic'; text?: string | null; onRequest: () => void; loading: boolean; requested: boolean }> = ({ source, text, onRequest, loading, requested }) => (
  <div className={`${CARD} p-5 space-y-2`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 font-display text-base font-bold"><Sparkles className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" />Plain-language summary</h3>
      {source !== 'ai' && (
        <button type="button" disabled={loading} onClick={onRequest} className={BTN_GHOST}>{loading ? 'Asking…' : 'Explain with AI'}</button>
      )}
    </div>
    {source === 'ai' && text ? (
      <>
        <p className="inline-block rounded-full bg-[#B7F36B]/30 px-2 py-0.5 text-[11px] font-semibold">AI explanation</p>
        <RichResponse content={text} idPrefix="exp-" outline={false} />
        <p className={`text-xs ${MUTED}`}>AI only rewords the calculated targets above; it cannot change any weight or rep number and is not medical advice.</p>
      </>
    ) : (
      <p className={`text-sm ${MUTED}`}>
        {requested ? 'AI explanation is not available right now, so the calculated reasons under "Why?" are shown instead.' : 'The targets above come from fixed rules applied to your logged sets. Each "Why?" lists the numbers behind it. You can also ask for an AI-reworded summary.'}
      </p>
    )}
  </div>
);

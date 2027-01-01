import { toW, wUnit, wt } from '../../utils/units';
import React, { useId, useState } from 'react';
import { Check, ChevronDown, Minus, Pencil, Plus, X } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { useApp } from '../../context/AppContext';
import { BTN_GHOST, BTN_PRIMARY, INPUT, MUTED, errMsg } from '../nutrition/ui';
import {
  ACTION_LABEL, ACTION_TONE, CONFIDENCE_LABEL, RATING_LABEL, STATUS_LABEL,
  canRespond, effectiveWeight, formatTarget, nudgeWeight, parseWeightInput, weightStep,
  type FeedbackRating, type RecItem,
} from '../../utils/trainingClient';

const sectionLabel = `text-[11px] font-semibold uppercase tracking-wide ${MUTED}`;

export const ActionBadge: React.FC<{ action: RecItem['action'] }> = ({ action }) => (
  <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${ACTION_TONE[action]}`}>{ACTION_LABEL[action]}</span>
);

export const StatusPill: React.FC<{ status: RecItem['status'] }> = ({ status }) =>
  STATUS_LABEL[status] ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-black/12 dark:border-white/15 px-2 py-0.5 text-[11px] font-medium">
      {(status === 'accepted' || status === 'modified') && <Check className="h-3 w-3" aria-hidden="true" />}
      {STATUS_LABEL[status]}
    </span>
  ) : null;

/** Full per-exercise row: numbers, confidence, Why?, Accept / Modify / Dismiss and feedback. */
export const RecommendationRow: React.FC<{ item: RecItem; onChanged: (next: RecItem) => void; onStale: () => void }> = ({ item, onChanged, onStale }) => {
  const { notify, openExerciseDetail } = useApp();
  const uid = useId();
  const [why, setWhy] = useState(false);
  const [modifying, setModifying] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [weight, setWeight] = useState(effectiveWeight(item) === null ? '' : String(toW(effectiveWeight(item)!)));
  const [weightError, setWeightError] = useState<string | null>(null);
  const [rating, setRating] = useState<FeedbackRating | null>(item.feedback?.rating ?? null);
  const [note, setNote] = useState(item.feedback?.note ?? '');
  const [busy, setBusy] = useState(false);

  const answerable = canRespond(item);
  const hasWeight = item.nextWeightKg !== null;
  const shown = effectiveWeight(item);
  const step = weightStep(item);

  const send = async (action: 'accept' | 'modify' | 'dismiss', nextWeightKg?: number) => {
    if (!item.recommendationId) return;
    setBusy(true);
    try {
      const feedback: { rating?: FeedbackRating; note?: string } = {};
      if (rating) feedback.rating = rating;
      if (note.trim()) feedback.note = note.trim();
      const res = await apiRequest<{ recommendation: RecItem }>(`/api/training/recommendations/${encodeURIComponent(item.recommendationId)}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action, ...(nextWeightKg !== undefined ? { nextWeightKg } : {}), ...(Object.keys(feedback).length ? { feedback } : {}) }),
      });
      onChanged({ ...item, ...res.recommendation, substitutions: item.substitutions, stalled: item.stalled });
      setModifying(false);
      notify(action === 'accept' ? 'Target accepted.' : action === 'modify' ? 'Your weight is saved.' : 'Suggestion dismissed.', 'success');
    } catch (e) {
      const status = (e as { status?: number }).status;
      notify(errMsg(e), 'error');
      if (status === 409) onStale();
    } finally {
      setBusy(false);
    }
  };

  const submitModify = () => {
    const p = parseWeightInput(weight);
    if (!p.ok) {
      setWeightError(p.error);
      return;
    }
    setWeightError(null);
    void send('modify', p.value);
  };

  const saveFeedback = () => {
    if (item.status === 'accepted') void send('accept');
    else if (item.status === 'dismissed') void send('dismiss');
    else if (item.status === 'modified' && typeof item.userNextWeightKg === 'number') void send('modify', item.userNextWeightKg);
  };

  const dim = item.status === 'dismissed' || item.status === 'superseded';

  return (
    <li className={`py-4 space-y-3 ${dim ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <button type="button" onClick={() => openExerciseDetail(item.exerciseId)} className="block max-w-full truncate text-left text-sm font-semibold hover:underline">
            {item.exerciseName ?? 'Exercise'}
          </button>
          {item.muscleGroup && <p className={`text-xs ${MUTED}`}>{item.muscleGroup}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ActionBadge action={item.action} />
          <StatusPill status={item.status} />
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-mono-tabular text-base font-bold">
          {formatTarget(item, shown)}
          {item.status === 'modified' && hasWeight && <span className={`ml-2 text-xs font-medium ${MUTED}`}>(suggested {wt(item.nextWeightKg!)})</span>}
        </p>
        {item.action !== 'insufficient_data' && (
          <p className={`text-xs ${MUTED}`}>
            {CONFIDENCE_LABEL[item.confidence]}
            {item.targetRepRange ? ` · range ${item.targetRepRange.min}-${item.targetRepRange.max}` : ''}
            {item.sessionsAnalysed ? ` · ${item.sessionsAnalysed} session${item.sessionsAnalysed === 1 ? '' : 's'}` : ''}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 max-sm:gap-1.5">
        <button
          type="button"
          aria-expanded={why}
          aria-controls={`${uid}-why`}
          onClick={() => setWhy((v) => !v)}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2 max-sm:px-1 text-xs font-semibold underline-offset-2 hover:underline"
        >
          Why? <ChevronDown className={`h-3.5 w-3.5 transition-transform ${why ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {answerable && (
          <>
            <button type="button" disabled={busy || item.status === 'accepted'} onClick={() => send('accept')} className={`${BTN_PRIMARY} max-sm:!px-3.5 max-sm:!text-xs`}>
              <Check className="h-4 w-4 max-sm:hidden" aria-hidden="true" /> {item.status === 'accepted' ? 'Accepted' : 'Accept'}
            </button>
            {hasWeight && (
              <button type="button" disabled={busy} aria-expanded={modifying} onClick={() => { setModifying((v) => !v); setWeight(String(shown ?? '')); setWeightError(null); }} className={`${BTN_GHOST} max-sm:!px-3`}>
                <Pencil className="h-3.5 w-3.5 max-sm:hidden" aria-hidden="true" /> Modify
              </button>
            )}
            <button type="button" disabled={busy || item.status === 'dismissed'} onClick={() => send('dismiss')} className={`${BTN_GHOST} max-sm:!px-3`}>
              <X className="h-3.5 w-3.5 max-sm:hidden" aria-hidden="true" /> {item.status === 'dismissed' ? 'Dismissed' : 'Dismiss'}
            </button>
          </>
        )}
      </div>

      {modifying && (
        <div className="rounded-xl border border-black/10 dark:border-white/10 p-3 space-y-2">
          <label htmlFor={`${uid}-w`} className="text-xs font-medium">Your weight ({wUnit()})</label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label={`Decrease by ${step} ${wUnit()}`} onClick={() => setWeight((w) => nudgeWeight(w, step, -1))} className={`${BTN_GHOST} !px-3`}>
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
            <input
              id={`${uid}-w`}
              data-autofocus
              inputMode="decimal"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') { e.preventDefault(); setWeight((w) => nudgeWeight(w, step, 1)); }
                if (e.key === 'ArrowDown') { e.preventDefault(); setWeight((w) => nudgeWeight(w, step, -1)); }
                if (e.key === 'Enter') { e.preventDefault(); submitModify(); }
              }}
              aria-invalid={!!weightError}
              aria-describedby={weightError ? `${uid}-werr` : undefined}
              className={`${INPUT} font-mono-tabular w-28`}
            />
            <button type="button" aria-label={`Increase by ${step} ${wUnit()}`} onClick={() => setWeight((w) => nudgeWeight(w, step, 1))} className={`${BTN_GHOST} !px-3`}>
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" disabled={busy} onClick={submitModify} className={BTN_PRIMARY}>Save weight</button>
          </div>
          <p className={`text-xs ${MUTED}`}>Steps of {step} {wUnit()}. Suggested: {item.nextWeightKg === null ? 'none' : wt(item.nextWeightKg)}.</p>
          {weightError && <p id={`${uid}-werr`} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{weightError}</p>}
        </div>
      )}

      {why && (
        <div id={`${uid}-why`} className="rounded-xl bg-black/4 dark:bg-white/5 p-3 space-y-3">
          <div>
            <p className={sectionLabel}>Reasons</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-sm">
              {item.reasons.length ? item.reasons.map((t, i) => <li key={i}>{t}</li>) : <li>No extra detail for this exercise.</li>}
            </ul>
          </div>
          {item.evidence.length > 0 && (
            <div>
              <p className={sectionLabel}>Sessions used (oldest first)</p>
              <div className="mt-1 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <caption className="sr-only">Sessions this recommendation is based on</caption>
                  <thead><tr className={MUTED}><th scope="col" className="py-1 font-medium">Date</th><th scope="col" className="py-1 font-medium">Top set</th><th scope="col" className="py-1 font-medium">RPE</th><th scope="col" className="py-1 text-right font-medium">Sets</th></tr></thead>
                  <tbody className="font-mono-tabular">
                    {item.evidence.map((e, i) => (
                      <tr key={`${e.date}-${i}`}>
                        <td className="py-1 pr-2">{e.date.slice(0, 10)}</td>
                        <td className="py-1 pr-2">{wt(e.topSetWeight)} × {e.reps}</td>
                        <td className="py-1 pr-2">{e.rpe ?? '–'}</td>
                        <td className="py-1 text-right">{e.sets}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {item.stalled && <p className="text-xs font-medium">This lift looks stalled; see the stalled lifts panel for options.</p>}
        </div>
      )}

      {item.recommendationId && item.action !== 'insufficient_data' && item.status !== 'superseded' && (
        <div>
          <button type="button" aria-expanded={feedbackOpen} onClick={() => setFeedbackOpen((v) => !v)} className="inline-flex min-h-[44px] items-center gap-1 px-2 text-xs font-semibold hover:underline">
            {item.feedback?.rating ? `Feedback: ${RATING_LABEL[item.feedback.rating]}` : 'How did this feel?'}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${feedbackOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {feedbackOpen && (
            <div className="mt-1 space-y-2">
              <div role="radiogroup" aria-label="Was this suggestion right for you?" className="flex flex-wrap gap-2">
                {(Object.keys(RATING_LABEL) as FeedbackRating[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={rating === k}
                    onClick={() => setRating(rating === k ? null : k)}
                    className={`min-h-[44px] rounded-xl border px-3 text-xs font-semibold ${rating === k ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12'}`}
                  >
                    {RATING_LABEL[k]}
                  </button>
                ))}
              </div>
              <label htmlFor={`${uid}-note`} className="sr-only">Short note (optional)</label>
              <input id={`${uid}-note`} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Short note (optional)" className={INPUT} />
              {item.status !== 'pending' ? (
                <button type="button" disabled={busy || (!rating && !note.trim())} onClick={saveFeedback} className={BTN_GHOST}>Save feedback</button>
              ) : (
                <p className={`text-xs ${MUTED}`}>Sent with your next choice (Accept, Modify or Dismiss).</p>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
};

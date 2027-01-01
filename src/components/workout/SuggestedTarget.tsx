import { fromW, maxW, toW, wUnit } from '../../utils/units';
import React, { useState } from 'react';
import { Check, Lightbulb, Pencil, X } from 'lucide-react';
import { NumField } from './NumField';
import { actionLabel, formatTarget, type Suggestion } from '../../utils/workoutSuggest';
import { MAX_REPS, MAX_WEIGHT_KG } from '../../utils/workoutLogic';

/**
 * "Suggested: 62.5 kg × 8" for the current exercise, from the member's own logs. The parent applies the numbers to the
 * open sets and answers the recommendation; this component only renders and collects the choice.
 */
export const SuggestedTarget: React.FC<{
  suggestion: Suggestion;
  busy?: boolean;
  onAccept: () => void;
  onModify: (weightKg: number, reps: number) => void;
  onDismiss: () => void;
}> = ({ suggestion, busy, onAccept, onModify, onDismiss }) => {
  const [why, setWhy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [w, setW] = useState<number | undefined>(suggestion.weightKg === null ? 0 : toW(suggestion.weightKg));
  const [r, setR] = useState<number | undefined>(suggestion.reps);
  const answered = suggestion.status !== 'pending';
  const [first, ...rest] = suggestion.reasons;

  return (
    <div className="rounded-xl border border-[#B7F36B]/50 bg-[#B7F36B]/8 px-3 py-2.5 space-y-2" data-testid="suggested-target">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Lightbulb className="h-4 w-4 shrink-0 text-[#3d6b0f] dark:text-[#B7F36B]" aria-hidden="true" />
        <p className="text-sm">
          <span className="text-[#5A635C] dark:text-[#929B94]">{answered ? 'Your target: ' : 'Suggested: '}</span>
          <span className="font-mono-tabular font-bold">{formatTarget(suggestion.weightKg, suggestion.reps)}</span>
        </p>
        <span className="rounded-md bg-black/6 dark:bg-white/8 px-1.5 py-0.5 text-[10px] font-semibold">{actionLabel(suggestion.action)}</span>
        {suggestion.reasons.length > 0 && (
          <button
            type="button"
            onClick={() => setWhy((v) => !v)}
            aria-expanded={why}
            className="min-h-[32px] text-xs font-semibold underline underline-offset-2 text-[#111412] dark:text-[#B7F36B]"
          >
            why?
          </button>
        )}
      </div>

      {first && <p className="text-xs text-[#5A635C] dark:text-[#929B94]">{first}</p>}
      {why && (
        <div className="text-xs text-[#5A635C] dark:text-[#929B94] space-y-1">
          {rest.map((x) => (
            <p key={x}>{x}</p>
          ))}
          {suggestion.confidence && <p>Confidence: {suggestion.confidence}. Based only on your own logged sets.</p>}
        </div>
      )}

      {editing ? (
        <div className="flex flex-wrap items-end gap-2">
          {suggestion.weightKg !== null && (
            <label className="w-24 text-[11px] font-semibold">
              Weight ({wUnit()})
              <NumField value={w} max={maxW(MAX_WEIGHT_KG)} label={`Your target weight in ${wUnit()}`} onCommit={setW} />
            </label>
          )}
          <label className="w-20 text-[11px] font-semibold">
            Reps
            <NumField value={r} max={MAX_REPS} integer label="Your target reps" onCommit={setR} />
          </label>
          <button
            type="button"
            disabled={busy || w === undefined || !r}
            onClick={() => {
              if (w === undefined || !r) return;
              onModify(suggestion.weightKg === null ? 0 : fromW(w), r);
              setEditing(false);
            }}
            className="min-h-[44px] rounded-lg bg-[#B7F36B] px-3.5 text-xs font-semibold text-[#0B0D0C] disabled:opacity-60"
          >
            Apply
          </button>
          <button type="button" onClick={() => setEditing(false)} className="min-h-[44px] rounded-lg border border-black/15 dark:border-white/15 px-3 text-xs font-semibold">
            Cancel
          </button>
        </div>
      ) : (
        !answered && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={onAccept} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#B7F36B] px-3.5 text-xs font-semibold text-[#0B0D0C] disabled:opacity-60">
              <Check className="h-3.5 w-3.5" /> Accept
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(true)} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-black/15 dark:border-white/15 px-3.5 text-xs font-semibold disabled:opacity-60">
              <Pencil className="h-3.5 w-3.5" /> Modify
            </button>
            <button type="button" disabled={busy} onClick={onDismiss} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-black/15 dark:border-white/15 px-3.5 text-xs font-semibold disabled:opacity-60">
              <X className="h-3.5 w-3.5" /> Dismiss
            </button>
          </div>
        )
      )}
    </div>
  );
};

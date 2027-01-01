import { readEntry } from '../../utils/numberEntry';
import { ModalSheet } from '../ModalSheet';
import React, { useEffect } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { findPlanFeature, type PlanFeatureId } from '../../data/planFeatures';

export const CARD = 'rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917]';
export const MUTED = 'text-[#5A635C] dark:text-[#929B94]';
export const INPUT =
  'w-full min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-[#B7F36B]';
export const BTN_PRIMARY =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#B7F36B] px-5 py-2.5 text-sm font-semibold text-[#0B0D0C] transition hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B7F36B]';
export const BTN_GHOST =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-4 py-2 text-xs font-semibold hover:border-[#B7F36B] transition disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#B7F36B]';

export const errMsg = (e: unknown, fallback = 'Something went wrong. Please try again.') =>
  e instanceof Error && e.message ? e.message : fallback;

export const fmt = (n: number, digits = 0) =>
  Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : '0';

export const Spinner: React.FC<{ label?: string }> = ({ label = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-2 py-10 text-sm text-[#5A635C] dark:text-[#929B94]" role="status">
    <Loader2 className="h-4 w-4 animate-spin" />
    <span>{label}</span>
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <div className={`${CARD} p-6 text-center space-y-3`} role="alert">
    <p className="text-sm font-semibold">{message}</p>
    <button type="button" onClick={onRetry} className={BTN_GHOST}>
      Try again
    </button>
  </div>
);

export const Sheet: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = (props) => <ModalSheet closeLabel="Close" {...props} />;

export const Field: React.FC<{ label: string; htmlFor: string; hint?: string; error?: string; children: React.ReactNode }> = ({
  label,
  htmlFor,
  hint,
  error,
  children,
}) => (
  <div className="space-y-1.5">
    <label htmlFor={htmlFor} className={`block text-xs font-medium ${MUTED}`}>
      {label}
    </label>
    {children}
    {error ? (
      <p className="text-xs text-red-500" role="alert">
        {error}
      </p>
    ) : hint ? (
      <p className={`text-[11px] ${MUTED}`}>{hint}</p>
    ) : null}
  </div>
);

/** − / number / + stepper with half-step support. */
export const QuantityStepper: React.FC<{
  value: number;
  onChange: (n: number) => void;
  id?: string;
  step?: number;
  min?: number;
  max?: number;
  label?: string;
}> = ({ value, onChange, id, step = 0.5, min = 0.25, max = 100, label = 'Quantity in servings' }) => {
  const noun = label === 'Quantity in servings' ? 'quantity' : label.toLowerCase();
  const [text, setText] = React.useState(String(value));
  // Text that was typed here stays as typed. A value that came from a button or another serving replaces it.
  const own = React.useRef(value), before = React.useRef(value);
  useEffect(() => {
    if (own.current === value) return;
    own.current = value;
    setText(String(value));
  }, [value]);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 100) / 100));
  const stepBtn =
    'inline-flex h-11 w-11 items-center justify-center rounded-xl border border-black/12 dark:border-white/12 text-lg font-semibold hover:border-[#B7F36B] focus-visible:outline-2 focus-visible:outline-[#B7F36B]';
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label={`Decrease ${noun}`} className={stepBtn} onClick={() => onChange(clamp(value - step))}>
        −
      </button>
      <input
        id={id}
        inputMode="decimal"
        aria-label={label}
        value={text}
        onChange={(e) => {
          const next = readEntry(e.target.value, { max });
          if (!next) return;
          setText(next.text);
          if (next.value) { own.current = clamp(next.value); onChange(own.current); }
        }}
        onFocus={(e) => { before.current = value; e.currentTarget.select(); }}
        onBlur={() => {
          // Food always has an amount. Left empty, it is the amount from before the edit, not the last digit that was erased.
          const kept = readEntry(text, { max })?.value ? value : before.current;
          if (kept !== value) { own.current = kept; onChange(kept); }
          setText(String(kept));
        }}
        className={`${INPUT} w-20 text-center font-mono-tabular`}
      />
      <button type="button" aria-label={`Increase ${noun}`} className={stepBtn} onClick={() => onChange(clamp(value + step))}>
        +
      </button>
    </div>
  );
};

export const MacroLine: React.FC<{ proteinG: number; carbsG: number; fatG: number; className?: string }> = ({
  proteinG,
  carbsG,
  fatG,
  className = '',
}) => (
  <span className={`font-mono-tabular text-[11px] ${MUTED} ${className}`}>
    P {fmt(proteinG, 1)} · C {fmt(carbsG, 1)} · F {fmt(fatG, 1)}
  </span>
);

/** Small "Pro" marker for the few nutrition features that stay Pro-only. */
export const ProBadge: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 rounded-md border border-black/12 dark:border-white/12 px-1.5 py-0.5 text-[10px] font-semibold leading-none ${className}`}
    title="Pro feature"
  >
    <Lock className="h-2.5 w-2.5" aria-hidden="true" />
    Pro
  </span>
);

/** Inline note for a Pro-only feature. The button explains it in a sheet, so nothing on this screen is lost. */
export const ProPrompt: React.FC<{ feature: PlanFeatureId }> = ({ feature }) => {
  const { openPro, planLimits } = useApp();
  const f = findPlanFeature(feature, planLimits)?.feature;
  if (!f) return null;
  return (
    <div className={`${CARD} space-y-3 p-5 text-center`} role="note">
      <ProBadge />
      <p className="font-display text-base font-bold">{f.name}</p>
      <p className={`text-sm ${MUTED}`}>{f.why}</p>
      <button type="button" onClick={() => openPro(feature)} className={BTN_PRIMARY}>See what Pro adds</button>
    </div>
  );
};

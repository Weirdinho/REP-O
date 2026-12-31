import React, { useEffect, useRef } from 'react';
import { Loader2, Lock, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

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
}> = ({ title, onClose, children, footer }) => {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const first = node?.querySelector<HTMLElement>('[data-autofocus]') ?? node?.querySelector<HTMLElement>('button, input, select');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !node) return;
      const f = Array.from(
        node.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), [href]')
      ).filter((el) => el.offsetParent !== null);
      if (f.length === 0) return;
      const a = f[0];
      const z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[min(92dvh,calc(100dvh-var(--sat)-0.5rem))] w-full max-w-lg flex-col rounded-t-2xl sm:rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] text-[#111412] dark:text-[#F4F6F2]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/8 dark:border-white/8 px-5 py-3">
          <h2 className="font-display text-lg font-bold truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5A635C] dark:text-[#929B94] hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className={`flex-1 overflow-y-auto px-5 pt-4 ${footer ? 'pb-4' : 'pb-[max(1rem,var(--sab))] sm:pb-4'}`}>{children}</div>
        {footer && <div className="border-t border-black/8 dark:border-white/8 px-5 py-3 pb-safe">{footer}</div>}
      </div>
    </div>
  );
};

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
  useEffect(() => {
    setText((t) => (Number(t) === value ? t : String(value)));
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
          setText(e.target.value);
          const n = Number(e.target.value.replace(',', '.'));
          if (Number.isFinite(n) && n > 0) onChange(clamp(n));
        }}
        onBlur={() => setText(String(value))}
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

/** Inline upgrade prompt for a Pro-only feature. Basic tracking stays free. */
export const ProPrompt: React.FC<{ feature: string; text: string }> = ({ feature, text }) => {
  const { setConsumerTab } = useApp();
  return (
    <div className={`${CARD} space-y-3 p-5 text-center`} role="note">
      <ProBadge />
      <p className="font-display text-base font-bold">{feature}</p>
      <p className={`text-sm ${MUTED}`}>{text}</p>
      <button type="button" onClick={() => setConsumerTab('pricing')} className={BTN_PRIMARY}>
        Upgrade to Pro
      </button>
    </div>
  );
};

/** Sheet shown when a Free user taps a Pro-only action. */
export const ProUpgradeSheet: React.FC<{ feature: string; text: string; onClose: () => void }> = ({ feature, text, onClose }) => (
  <Sheet title={feature} onClose={onClose}>
    <ProPrompt feature={feature} text={text} />
    <p className={`mt-3 text-center text-xs ${MUTED}`}>Food, calorie, macro and water tracking stay free.</p>
  </Sheet>
);

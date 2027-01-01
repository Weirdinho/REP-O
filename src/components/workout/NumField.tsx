import React, { useState } from 'react';
import { readEntry, showEntry } from '../../utils/numberEntry';

const BOX = 'rounded-lg border border-black/12 dark:border-white/12 px-1.5 text-sm min-[360px]:px-2.5 focus:border-[#B7F36B] focus-visible:ring-2 focus-visible:ring-[#B7F36B]/60';
const same = (n: number) => n;

/**
 * The one number box of the training screens. `undefined` is an empty box and is saved as such: clearing it never brings a number back,
 * and 0 is a number like any other. `show` and `store` translate between what is kept (kilograms) and what the person reads and types.
 */
export const NumField: React.FC<{
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  label: string;
  /** In the unit the person types. */
  max: number;
  min?: 0 | 1;
  integer?: boolean;
  placeholder?: string;
  onFocusField?: () => void;
  invalid?: boolean;
  id?: string;
  /** Replaces the box of its own, for a field that sits inside something with a border. */
  className?: string;
  show?: (kept: number) => number;
  store?: (typed: number) => number;
}> = ({ value, onCommit, label, max, min, integer, placeholder, onFocusField, invalid, id, className = BOX, show = same, store = same }) => {
  const shown = (v: number | undefined) => showEntry(v === undefined ? undefined : show(v));
  const [text, setText] = useState(() => shown(value));
  /** What this box itself last saved. Any other value came from outside (a button, "Use last time") and replaces the text, focused or not. */
  const [own, setOwn] = useState(value);
  if (!Object.is(value, own)) {
    setOwn(value);
    setText(shown(value));
  }

  return (
    <input
      id={id}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      enterKeyHint="done"
      autoComplete="off"
      value={text}
      placeholder={placeholder}
      aria-label={label}
      aria-invalid={invalid || undefined}
      onFocus={(e) => { onFocusField?.(); e.currentTarget.select(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
      onChange={(e) => {
        const next = readEntry(e.target.value, { max, min, integer });
        if (!next) return; // letters, a minus sign, or more than this box can hold
        setText(next.text);
        const kept = next.value === undefined ? undefined : store(next.value);
        setOwn(kept);
        onCommit(kept);
      }}
      // Only tidies what was typed: "12." becomes 12 and "07" becomes 7. An empty box stays empty.
      onBlur={() => setText((t) => showEntry(readEntry(t, { max, min, integer })?.value))}
      className={`min-h-[44px] w-full min-w-0 bg-transparent font-mono-tabular placeholder:text-[#7B847D] focus:outline-none dark:placeholder:text-[#8A938C] ${invalid ? '!border-red-500' : ''} ${className}`}
    />
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { clampNumber } from '../../utils/workoutLogic';

/** Numeric text field that lets the user clear/retype freely, rejects negatives and clamps to a sensible range. */
export const NumField: React.FC<{
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  label: string;
  max: number;
  min?: number;
  integer?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
  onFocusField?: () => void;
}> = ({ value, onCommit, label, max, min = 0, integer, allowEmpty, placeholder, onFocusField }) => {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value === undefined ? '' : String(value));
  }, [value]);

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      placeholder={placeholder}
      aria-label={label}
      onFocus={(e) => {
        focused.current = true;
        onFocusField?.();
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.');
        if (!(integer ? /^\d*$/ : /^\d*\.?\d{0,2}$/).test(raw)) return; // no negatives, letters or exponents
        setText(raw);
        if (raw === '' || raw === '.') {
          if (allowEmpty) onCommit(undefined);
          return;
        }
        onCommit(clampNumber(Number(raw), min, max, integer));
      }}
      onBlur={() => {
        focused.current = false;
        setText(value === undefined ? '' : String(value));
      }}
      className="w-full min-h-[44px] rounded-lg border border-black/12 dark:border-white/12 bg-transparent px-2.5 font-mono-tabular text-sm focus:border-[#B7F36B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F36B]/60"
    />
  );
};


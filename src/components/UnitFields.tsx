import { useEffect, useRef, useState } from 'react';
import { fromLen, fromW, heightHint, heightInput, lUnit, parseHeight, toLen, toW, wUnit } from '../utils/units';

type Kind = 'weight' | 'height' | 'length';
const show = (kind: Kind, v: number) => (!Number.isFinite(v) || v <= 0 ? '' : kind === 'weight' ? String(toW(v)) : kind === 'height' ? heightInput(v) : String(toLen(v)));
const read = (kind: Kind, raw: string): number => {
  if (kind === 'height') return parseHeight(raw);
  const s = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$/.test(s)) return NaN;
  return kind === 'weight' ? fromW(Number(s)) : fromLen(Number(s));
};
export const fieldUnit = (kind: Kind): string => (kind === 'weight' ? wUnit() : kind === 'height' && lUnit() === 'in' ? 'ft, in' : lUnit());

/** Text input for body values. Shows and reads the person's unit; `value` and `onChange` are always kilograms or centimetres (NaN while it cannot be read). */
export function UnitInput({ kind, value, onChange, ...rest }: { kind: Kind; value: number; onChange: (metric: number) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [raw, setRaw] = useState(() => show(kind, value));
  const focused = useRef(false);
  const unit = fieldUnit(kind);
  useEffect(() => { if (!focused.current && Number.isFinite(value)) setRaw(show(kind, value)); }, [kind, value, unit]);
  return (
    <input
      {...rest} type="text" inputMode={kind === 'height' && lUnit() === 'in' ? 'text' : 'decimal'} value={raw} placeholder={kind === 'height' ? heightHint() || undefined : rest.placeholder}
      onFocus={() => { focused.current = true; }}
      onBlur={(e) => { focused.current = false; rest.onBlur?.(e); }}
      onChange={(e) => { setRaw(e.target.value); onChange(read(kind, e.target.value)); }}
    />
  );
}

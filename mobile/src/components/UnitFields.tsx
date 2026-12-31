import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { User } from '@shared/types/repwise';
import { fromW, heightHint, heightInput, lUnit, parseHeight, toW, units, wUnit, type UnitPrefs } from '@shared/utils/units';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Field, Segmented, Text } from '@/components/ui';

/** Height or weight in the person's unit; `value` and `onChange` are always centimetres or kilograms. */
export function UnitField({ kind, value, onChange }: { kind: 'height' | 'weight'; value: number; onChange: (metric: number) => void }) {
  const unit = kind === 'height' ? lUnit() : wUnit(), imperial = unit === 'in';
  const show = (v: number) => (kind === 'height' ? heightInput(v) : String(toW(v)));
  const [raw, setRaw] = useState(() => show(value));
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (Number.isFinite(value)) setRaw(show(value)); }, [unit]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = (s: string) => (kind === 'height' ? parseHeight(s) : s.trim() ? fromW(Number(s.replace(',', '.'))) : NaN);
  const n = read(raw), min = kind === 'height' ? 100 : 30, max = kind === 'height' ? 240 : 300;
  const label = kind === 'height' ? `Height (${imperial ? 'ft, in' : 'cm'})` : `Weight (${unit})`;
  return (
    <View style={{ flex: 1 }}>
      <Field
        label={label} accessibilityLabel={label} value={raw} keyboardType={imperial ? 'default' : 'decimal-pad'} placeholder={kind === 'height' ? heightHint() || undefined : undefined}
        onChangeText={(s) => { setRaw(s); const v = read(s); if (v >= min && v <= max) onChange(v); }}
        error={n >= min && n <= max ? null : kind === 'height' ? (imperial ? "Like 5'10" : `${min}–${max}`) : `${Math.ceil(toW(min))}–${Math.floor(toW(max))}`}
      />
    </View>
  );
}

/** Kilograms or pounds, centimetres or feet and inches. Saved to the account at once. */
export function UnitChoice() {
  const { setUser, notify } = useApp();
  const u = units();
  const pick = async (next: Partial<UnitPrefs>) => {
    try { setUser((await api<{ user: User }>('/api/profile', { method: 'PUT', body: { units: next } })).user); } catch (e) { notify(errorMessage(e, 'Could not change the units.'), 'error'); }
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}><Text v="caption" tone="soft">Weights in</Text><Segmented options={[{ value: 'kg', label: 'Kilograms' }, { value: 'lb', label: 'Pounds' }]} value={u.weight} onChange={(v) => v !== u.weight && void pick({ weight: v as UnitPrefs['weight'] })} /></View>
      <View style={{ gap: 6 }}><Text v="caption" tone="soft">Height and measurements in</Text><Segmented options={[{ value: 'cm', label: 'Centimetres' }, { value: 'in', label: 'Feet, inches' }]} value={u.length} onChange={(v) => v !== u.length && void pick({ length: v as UnitPrefs['length'] })} /></View>
    </View>
  );
}

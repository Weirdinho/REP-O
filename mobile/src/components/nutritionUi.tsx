/** Small shared pieces for the nutrition screens. */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { IconButton, Text, tap } from './ui';
import { fonts, radius, useTheme } from '@/theme';
import { shiftDate, todayLocal } from '@shared/utils/nutritionMath';
import { readEntry } from '@shared/utils/numberEntry';
import type { Macros } from '@shared/types/nutrition';

export function parseLocalDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function dayLabel(date: string): string {
  const today = todayLocal();
  if (date === today) return 'Today';
  if (date === shiftDate(today, -1)) return 'Yesterday';
  return parseLocalDate(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function shortDay(date: string): string {
  return parseLocalDate(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export const fmtNum = (n: number) => Math.round(n).toLocaleString();
export const fmtG = (n: number) => `${Math.round(n * 10) / 10} g`;

/** "P 32 · C 45 · F 12" */
export function macroLine(m: Pick<Macros, 'proteinG' | 'carbsG' | 'fatG'>): string {
  return `P ${Math.round(m.proteinG)} · C ${Math.round(m.carbsG)} · F ${Math.round(m.fatG)}`;
}

/** Previous / next day selector; future days are blocked. */
export const DateNav: React.FC<{ date: string; onChange: (d: string) => void }> = ({ date, onChange }) => {
  const t = useTheme();
  const today = todayLocal();
  const atToday = date >= today;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: t.surface, borderCurve: 'continuous', borderRadius: radius.lg, borderWidth: 1, borderColor: t.border, paddingHorizontal: 4 }}>
      <IconButton name="chevron-back" label="Previous day" onPress={() => onChange(shiftDate(date, -1))} />
      <Pressable
        onPress={() => { if (!atToday) { tap(); onChange(today); } }}
        accessibilityRole="button"
        accessibilityLabel="Jump to today"
        style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
      >
        <Text v="bodyStrong">{dayLabel(date)}</Text>
        {date === today ? null : <Text v="caption" tone="accent">Tap for today</Text>}
      </Pressable>
      <IconButton name="chevron-forward" label="Next day" onPress={() => { if (!atToday) onChange(shiftDate(date, 1)); }} color={atToday ? t.border : undefined} />
    </View>
  );
};

/** Quantity stepper with a typeable value. */
export const QuantityStepper: React.FC<{ value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number }> = ({
  value, onChange, step = 0.5, min = 0.25, max = 50,
}) => {
  const t = useTheme();
  const [text, setText] = useState(String(value));
  // Text that was typed here stays as typed ("1." on the way to 1.5). A value from a button replaces it.
  const own = useRef(value), before = useRef(value);
  useEffect(() => { if (own.current !== value) { own.current = value; setText(String(value)); } }, [value]);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 100) / 100));
  const btn = (name: 'remove' | 'add', delta: number, label: string) => (
    <Pressable
      onPress={() => { tap(); onChange(clamp(value + delta)); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.6 : 1 })}
    >
      <Ionicons name={name} size={22} color={t.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      {btn('remove', value <= 1 ? -0.25 : -step, 'Decrease quantity')}
      <TextInput
        value={text}
        onChangeText={(s) => {
          const next = readEntry(s, { max });
          if (!next) return;
          setText(next.text);
          if (next.value) { own.current = clamp(next.value); onChange(own.current); }
        }}
        onFocus={() => { before.current = value; }}
        onBlur={() => {
          // Food always has an amount. Left empty, it is the amount from before the edit, not the last digit that was erased.
          const kept = readEntry(text, { max })?.value ? value : before.current;
          if (kept !== value) { own.current = kept; onChange(kept); }
          setText(String(kept));
        }}
        keyboardType="decimal-pad"
        selectTextOnFocus
        accessibilityLabel="Quantity"
        style={{ minWidth: 80, textAlign: 'center', color: t.text, fontFamily: fonts.mono, fontSize: 28, paddingVertical: 4 }}
      />
      {btn('add', value < 1 ? 0.25 : step, 'Increase quantity')}
    </View>
  );
};

/** Compact macro summary for a preview (kcal big, macros under). */
export const PortionPreview: React.FC<{ macros: Macros }> = ({ macros }) => {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: radius.md, borderWidth: 1, borderColor: t.border, paddingVertical: 12 }}>
      {([
        ['Calories', fmtNum(macros.kcal), ''],
        ['Protein', String(Math.round(macros.proteinG * 10) / 10), ' g'],
        ['Carbs', String(Math.round(macros.carbsG * 10) / 10), ' g'],
        ['Fat', String(Math.round(macros.fatG * 10) / 10), ' g'],
      ] as const).map(([l, v, u]) => (
        <View key={l} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
          <Text style={{ fontFamily: fonts.mono, fontSize: 17 }}>{v}{u}</Text>
          <Text v="caption" tone="muted">{l}</Text>
        </View>
      ))}
    </View>
  );
};

/** Plain +/- stepper with fixed steps and bounds (no typed input), for servings. */
export const StepStepper: React.FC<{
  value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; label: string; unit?: string;
}> = ({ value, onChange, step = 0.5, min = 0.5, max = 4, label, unit }) => {
  const t = useTheme();
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 100) / 100));
  const btn = (name: 'remove' | 'add', delta: number, text: string, off: boolean) => (
    <Pressable
      onPress={() => { if (off) return; tap(); onChange(clamp(value + delta)); }}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ disabled: off }}
      hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border, opacity: off ? 0.4 : pressed ? 0.6 : 1 })}
    >
      <Ionicons name={name} size={20} color={t.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessible={false}>
      {btn('remove', -step, `Decrease ${label}`, value <= min)}
      <Text
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: `${value}${unit ? ` ${unit}` : ''}` }}
        style={{ minWidth: 44, textAlign: 'center', fontFamily: fonts.mono, fontSize: 18, color: t.text }}
      >
        {value}
      </Text>
      {btn('add', step, `Increase ${label}`, value >= max)}
    </View>
  );
};

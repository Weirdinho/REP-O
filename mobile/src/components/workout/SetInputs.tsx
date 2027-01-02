/** Number of sets, and repetitions and weight for each of them. The app's version of src/components/workout/SetInputs.tsx: same rules, same words. */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, useWindowDimensions, View, type StyleProp, type TextStyle } from 'react-native';
import { Icon, Text, tap } from '@/components/ui';
import { fonts, useTheme } from '@/theme';
import type { SetTarget } from '@shared/types/repwise';
import { readEntry, showEntry, stepEntry } from '@shared/utils/numberEntry';
import { MAX_PLAN_SETS, MAX_TARGET_KG, MAX_TARGET_REPS, QUICK_SETS, REP_PRESETS, SECOND_PRESETS, guideText, isTimed, resizeRows, weightSteps } from '@shared/utils/setPlan';
import { fromW, maxW, startWeightKg, stepW, toW, wUnit } from '@shared/utils/units';

const same = (n: number) => n;

export interface NumEntryProps {
  value: number | undefined;
  onCommit: (v: number | undefined) => void;
  label: string;
  /** In the unit the person types. */
  max: number;
  min?: 0 | 1;
  integer?: boolean;
  placeholder?: string;
  invalid?: boolean;
  show?: (kept: number) => number;
  store?: (typed: number) => number;
  style?: StyleProp<TextStyle>;
}

/**
 * The one number box of the training screens. `undefined` is an empty box and is saved as such: clearing it never brings a number back,
 * and 0 is a number like any other. `show` and `store` translate between what is kept (kilograms) and what the person reads and types.
 */
export const NumEntry: React.FC<NumEntryProps> = ({ value, onCommit, label, max, min, integer, placeholder, invalid, show = same, store = same, style }) => {
  const t = useTheme();
  const shown = (v: number | undefined) => showEntry(v === undefined ? undefined : show(v));
  const [text, setText] = useState(() => shown(value));
  // What this box itself last saved. Any other value came from outside (a button, "Use last time") and replaces the text.
  const [own, setOwn] = useState(value);
  if (!Object.is(value, own)) { setOwn(value); setText(shown(value)); }
  return (
    <TextInput
      value={text}
      onChangeText={(raw) => {
        const next = readEntry(raw, { max, min, integer });
        if (!next) return; // letters, a minus sign, or more than this box can hold
        const kept = next.value === undefined ? undefined : store(next.value);
        setText(next.text); setOwn(kept); onCommit(kept);
      }}
      // Only tidies what was typed: "12." becomes 12. An empty box stays empty.
      onBlur={() => setText((x) => showEntry(readEntry(x, { max, min, integer })?.value))}
      keyboardType={integer ? 'number-pad' : 'decimal-pad'}
      returnKeyType="done"
      selectTextOnFocus
      placeholder={placeholder}
      placeholderTextColor={t.muted}
      selectionColor={t.accentText}
      accessibilityLabel={label}
      style={[{ minHeight: 44, minWidth: 0, borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: invalid ? t.danger : t.border, backgroundColor: t.surfaceAlt, color: t.text, paddingHorizontal: 12, paddingVertical: 0, fontFamily: fonts.mono, fontSize: 15 }, style]}
    />
  );
};

/** One tap is one step; keeping it pressed repeats. */
const StepButton: React.FC<{ dir: 1 | -1; label: string; onStep: () => void }> = ({ dir, label, onStep }) => {
  const t = useTheme(), step = useRef(onStep), timer = useRef<ReturnType<typeof setInterval> | null>(null);
  step.current = onStep;
  const stop = () => { if (timer.current) clearInterval(timer.current); timer.current = null; };
  useEffect(() => stop, []);
  return (
    <Pressable
      onPress={() => { tap(); onStep(); }}
      onLongPress={() => { stop(); step.current(); timer.current = setInterval(() => step.current(), 90); }}
      delayLongPress={450}
      onPressOut={stop}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 42, minHeight: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? 'rgba(183,243,107,0.25)' : 'transparent' })}
    >
      <Icon name={dir < 0 ? 'remove' : 'add'} size={18} color={t.text} />
    </Pressable>
  );
};

/** − number +, as one control. The number can be typed; the buttons never open the keyboard. */
export const NumStepper: React.FC<Omit<NumEntryProps, 'onCommit' | 'min' | 'style'> & {
  onChange: (v: number | undefined) => void;
  /** What one press changes, in words: "1 rep", "2.5 kg". */
  unit: string;
  step: number;
  /** Where + starts when the box is empty. */
  from?: number;
  /** What − gives when the box is empty. */
  floor?: number;
  /** Shown next to the number when there is no heading above it. */
  suffix?: string;
}> = ({ value, onChange, label, unit, step, max, integer, from, floor, placeholder, suffix, invalid, show = same, store = same }) => {
  const t = useTheme();
  const move = (dir: 1 | -1) => {
    const now = value === undefined ? undefined : show(value);
    const next = stepEntry(now, dir, { step, max, from: from === undefined ? undefined : show(from), floor });
    if (next !== now) onChange(next === undefined ? undefined : store(next));
  };
  return (
    <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: invalid ? t.danger : t.border, backgroundColor: t.surfaceAlt, overflow: 'hidden' }}>
      <StepButton dir={-1} label={`${label}: ${unit} less`} onStep={() => move(-1)} />
      <NumEntry value={value} onCommit={onChange} label={label} max={max} integer={integer} placeholder={placeholder} show={show} store={store} style={{ flex: 1, borderWidth: 0, borderRadius: 0, paddingHorizontal: 0, textAlign: 'center', backgroundColor: 'transparent' }} />
      {suffix ? <Text v="caption" tone="muted" style={{ width: 36 }}>{suffix}</Text> : null}
      <StepButton dir={1} label={`${label}: ${unit} more`} onStep={() => move(1)} />
    </View>
  );
};

const Cell: React.FC<{ text?: string; icon?: React.ComponentProps<typeof Icon>['name']; on?: boolean; disabled?: boolean; label: string; radio?: boolean; small?: boolean; onPress: () => void }> = ({ text, icon, on, disabled, label, radio, small, onPress }) => {
  const t = useTheme();
  return (
    <Pressable
      disabled={disabled}
      onPress={() => { tap(); onPress(); }}
      accessibilityRole={radio ? 'radio' : 'button'}
      accessibilityLabel={label}
      accessibilityState={radio ? { checked: !!on, disabled: !!disabled } : { selected: !!on, disabled: !!disabled }}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, height: 44, borderCurve: 'continuous', borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.accent : t.surfaceAlt, borderWidth: 1, borderColor: on ? t.accent : t.border, opacity: disabled ? 0.35 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] })}
    >
      {icon ? <Icon name={icon} size={18} color={t.text} /> : <Text v={small ? 'small' : 'bodyStrong'} numberOfLines={1} style={{ fontFamily: fonts.mono, color: on ? t.onAccent : t.text }}>{text}</Text>}
    </Pressable>
  );
};

/** 1 to 5 in one tap; + goes on from there. */
export const SetCount: React.FC<{ value: number; onChange: (n: number) => void; name: string; /** Sets that are already done cannot be taken away. */ min?: number }> = ({ value, onChange, name, min = 1 }) => (
  <View accessibilityRole="radiogroup" accessibilityLabel={`Number of sets for ${name}`} style={{ flexDirection: 'row', gap: 6 }}>
    {[...QUICK_SETS, ...(value > 5 ? [value] : [])].map((n) => <Cell key={n} radio text={String(n)} on={n === value} disabled={n < min} label={`${n} ${n === 1 ? 'set' : 'sets'}`} onPress={() => onChange(n)} />)}
    <Cell icon="add" label="Add a set" disabled={value >= MAX_PLAN_SETS} onPress={() => onChange(value + 1)} />
  </View>
);

/** A setting that is rarely changed: one line with its value, and the choices when it is tapped. */
export const PickRow: React.FC<{ label: string; value: number; options: number[]; text: (n: number) => string; onPick: (n: number) => void }> = ({ label, value, options, text, onPick }) => {
  const [open, setOpen] = useState(false), t = useTheme();
  const list = [...new Set([...options, value])].sort((a, b) => a - b);
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => { tap(); setOpen(!open); }} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${label}: ${text(value)}. Change`} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text v="small" tone="muted" style={{ flex: 1 }}>{label}</Text>
        <Text v="bodyStrong" style={{ fontFamily: fonts.mono }}>{text(value)}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={t.muted} />
      </Pressable>
      {open ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {list.map((n) => <View key={n} style={{ width: '18%', minWidth: 60, flexGrow: 1 }}><View style={{ flexDirection: 'row' }}><Cell small text={text(n)} on={n === value} label={text(n)} onPress={() => { onPick(n); setOpen(false); }} /></View></View>)}
        </View>
      ) : null}
    </View>
  );
};

const even = (xs: Array<number | undefined>) => (xs.every((x) => x === xs[0]) ? xs[0] : undefined);

/**
 * The sets of one exercise. Choosing three makes three rows that belong to nobody but themselves: changing one leaves the others alone,
 * and only the buttons that say "all sets" touch more than one.
 */
export const SetRows: React.FC<{
  name: string;
  rows: SetTarget[];
  onChange: (rows: SetTarget[]) => void;
  /** The plan's or library's range: shown in empty boxes and where + starts. */
  guide: string;
  equipment?: string;
  /** What was done last time, one entry per set. */
  last?: Array<{ reps: number; weightKg: number }>;
  /** False hides the weight until it is asked for (body weight exercises). */
  weighted: boolean;
}> = ({ name, rows, onChange, guide, equipment, last, weighted }) => {
  const narrow = useWindowDimensions().width < 360;
  const [step, setStep] = useState(() => stepW(equipment));
  const [asked, setAsked] = useState(false);
  const showWeight = weighted || asked || rows.some((r) => r.weightKg !== undefined), stacked = narrow && showWeight;
  const spare = useRef(rows);
  const timed = isTimed(guide), hint = guideText(guide), u = wUnit(), noun = timed ? 'seconds' : 'reps';
  const firstReps = Number(hint.split('-')[0]) || undefined, all = even(rows.map((r) => r.reps));
  const commit = (next: SetTarget[]) => { spare.current = [...next, ...spare.current.slice(next.length)]; onChange(next); };
  const set = (i: number, patch: SetTarget) => commit(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const setAll = (patch: SetTarget) => commit(rows.map((r) => ({ ...r, ...patch })));
  const above = (i: number, key: 'reps' | 'weightKg') => rows.slice(0, i).reverse().find((r) => r[key] !== undefined)?.[key];
  const lastAt = (i: number) => last?.[Math.min(i, last.length - 1)];
  const differs = rows.some((r) => r.reps !== rows[0].reps || r.weightKg !== rows[0].weightKg) && (rows[0].reps !== undefined || rows[0].weightKg !== undefined);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text v="caption" tone="muted">Sets</Text>
        <SetCount name={name} value={rows.length} onChange={(n) => commit(resizeRows(rows, n, (l) => ({ ...l }), spare.current))} />
      </View>
      <View style={{ gap: 4 }}>
        <Text v="caption" tone="muted">{timed ? 'Seconds, all sets' : 'Reps, all sets'}</Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {(timed ? SECOND_PRESETS : REP_PRESETS).map((n) => <Cell key={n} small text={String(n)} on={n === all} label={`${n} ${noun}, all sets`} onPress={() => setAll({ reps: n === all ? undefined : n })} />)}
        </View>
      </View>
      <View style={{ gap: 6 }}>
        {stacked ? null : (
          <View style={{ flexDirection: 'row', gap: 8 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text v="caption" tone="muted" style={{ width: 22 }}>Set</Text>
            {showWeight ? <Text v="caption" tone="muted" style={{ flex: 1, textAlign: 'center' }}>Weight ({u})</Text> : null}
            <Text v="caption" tone="muted" style={{ flex: 1, textAlign: 'center' }}>{timed ? 'Seconds' : 'Reps'}</Text>
          </View>
        )}
        {rows.map((r, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text v="bodyStrong" style={{ width: 22, fontFamily: fonts.mono }}>{i + 1}</Text>
            <View style={{ flex: 1, minWidth: 0, flexDirection: stacked ? 'column' : 'row', gap: stacked ? 6 : 8 }}>
              {showWeight ? (
                <View style={{ flex: stacked ? undefined : 1, minWidth: 0, flexDirection: 'row' }}>
                  <NumStepper label={`Set ${i + 1} weight in ${u}`} unit={`${step} ${u}`} value={r.weightKg} onChange={(weightKg) => set(i, { weightKg })} step={step} max={maxW(MAX_TARGET_KG)} floor={0}
                    from={above(i, 'weightKg') || lastAt(i)?.weightKg || startWeightKg(equipment) || undefined} placeholder={u} suffix={stacked ? u : undefined} show={toW} store={fromW} />
                </View>
              ) : null}
              <View style={{ flex: stacked ? undefined : 1, minWidth: 0, flexDirection: 'row' }}>
                <NumStepper label={`Set ${i + 1} ${noun}`} unit={timed ? '5 seconds' : '1 rep'} value={r.reps} onChange={(reps) => set(i, { reps })} step={timed ? 5 : 1} max={MAX_TARGET_REPS} integer
                  from={above(i, 'reps') ?? lastAt(i)?.reps ?? firstReps} placeholder={hint || noun} suffix={stacked ? noun : undefined} invalid={r.reps === 0} />
              </View>
            </View>
          </View>
        ))}
      </View>
      {differs || !showWeight ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {differs ? <LinkButton icon="copy-outline" label="Copy set 1 to all sets" onPress={() => setAll({ reps: rows[0].reps, weightKg: rows[0].weightKg })} /> : null}
          {showWeight ? null : <LinkButton icon="add" label="Add weight" onPress={() => setAsked(true)} />}
        </View>
      ) : null}
      {showWeight ? <PickRow label="− and + change the weight by" value={step} options={weightSteps(u)} text={(n) => `${n} ${u}`} onPick={setStep} /> : null}
      <Text v="caption" tone="muted">{hint ? `Empty boxes use the ${hint} ${noun} guide.` : 'Boxes can stay empty.'}</Text>
    </View>
  );
};

export const LinkButton: React.FC<{ icon: React.ComponentProps<typeof Icon>['name']; label: string; a11y?: string; onPress: () => void }> = ({ icon, label, a11y, onPress }) => {
  const t = useTheme();
  return (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={a11y ?? label} style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={16} color={t.accentText} />
      <Text v="small" tone="accent">{label}</Text>
    </Pressable>
  );
};

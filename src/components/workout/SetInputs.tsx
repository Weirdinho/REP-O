/** Number of sets, and repetitions and weight for each of them. Used by the plan editor, the workout builder and the workout screen. */
import React, { useEffect, useRef, useState } from 'react';
import { Copy, Minus, Plus } from 'lucide-react';
import type { SetTarget } from '../../types/repwise';
import { stepEntry } from '../../utils/numberEntry';
import { MAX_PLAN_SETS, MAX_TARGET_KG, MAX_TARGET_REPS, QUICK_SETS, REP_PRESETS, SECOND_PRESETS, guideText, isTimed, resizeRows, weightSteps } from '../../utils/setPlan';
import { fromW, maxW, startWeightKg, stepW, toW, wUnit } from '../../utils/units';
import { NumField } from './NumField';

const MUTED = 'text-[#5A635C] dark:text-[#929B94]';
const ON = 'bg-[#B7F36B] text-[#0B0D0C]';
const OFF = 'bg-black/5 text-[#3F4741] hover:bg-black/10 dark:bg-white/[0.07] dark:text-[#C9CFC9] dark:hover:bg-white/[0.12]';
const CHIP = 'min-h-[44px] min-w-0 rounded-lg font-mono-tabular text-sm font-bold transition active:scale-95 disabled:opacity-35 disabled:active:scale-100';

/** One tap is one step; keeping it pressed repeats. */
const StepButton: React.FC<{ dir: 1 | -1; label: string; onStep: () => void }> = ({ dir, label, onStep }) => {
  const step = useRef(onStep), timer = useRef(0), held = useRef(false);
  step.current = onStep;
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  const Icon = dir < 0 ? Minus : Plus;
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        held.current = false; stop();
        const repeat = () => { held.current = true; step.current(); timer.current = window.setTimeout(repeat, 90); };
        timer.current = window.setTimeout(repeat, 450);
      }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => { stop(); if (held.current) held.current = false; else onStep(); }}
      className="flex min-h-[44px] w-10 shrink-0 touch-manipulation select-none items-center justify-center text-[#3F4741] transition [-webkit-touch-callout:none] hover:bg-black/5 active:bg-[#B7F36B]/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#5c8f1d] min-[400px]:w-11 dark:focus-visible:outline-[#B7F36B] dark:text-[#C9CFC9] dark:hover:bg-white/10"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
};

/** − number +, as one control. The number can be typed; the buttons never open the keyboard. */
export const NumStepper: React.FC<{
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  label: string;
  /** What one press changes, in words: "1 rep", "2.5 kg". */
  unit: string;
  step: number;
  max: number;
  integer?: boolean;
  /** Where + starts when the box is empty. */
  from?: number;
  /** What − gives when the box is empty. */
  floor?: number;
  placeholder?: string;
  /** Shown next to the number on the narrowest phones, where there is no room for column headings. */
  suffix?: string;
  invalid?: boolean;
  show?: (kept: number) => number;
  store?: (typed: number) => number;
}> = ({ value, onChange, label, unit, step, max, integer, from, floor, placeholder, suffix, invalid, show = (n) => n, store = (n) => n }) => {
  const move = (dir: 1 | -1) => {
    const now = value === undefined ? undefined : show(value);
    const next = stepEntry(now, dir, { step, max, from: from === undefined ? undefined : show(from), floor });
    if (next !== now) onChange(next === undefined ? undefined : store(next));
  };
  return (
    <div className={`flex min-w-0 items-stretch overflow-hidden rounded-xl border bg-white focus-within:border-[#5c8f1d] focus-within:ring-2 focus-within:ring-[#B7F36B]/60 dark:bg-[#0F1211] dark:focus-within:border-[#B7F36B] ${invalid ? 'border-red-500' : 'border-black/12 dark:border-white/12'}`}>
      <StepButton dir={-1} label={`${label}: ${unit} less`} onStep={() => move(-1)} />
      <NumField value={value} onCommit={onChange} label={label} max={max} integer={integer} placeholder={placeholder} invalid={invalid} show={show} store={store} className="px-0 text-center !outline-none text-sm font-bold placeholder:text-xs placeholder:font-medium min-[400px]:text-base" />
      {suffix && <span aria-hidden="true" className={`flex w-10 shrink-0 items-center text-xs min-[360px]:hidden ${MUTED}`}>{suffix}</span>}
      <StepButton dir={1} label={`${label}: ${unit} more`} onStep={() => move(1)} />
    </div>
  );
};

/** 1 to 5 in one tap; + goes on from there. */
export const SetCount: React.FC<{ value: number; onChange: (n: number) => void; name: string; /** Sets that are already done cannot be taken away. */ min?: number }> = ({ value, onChange, name, min = 1 }) => (
  <div className="flex gap-1.5">
    <div role="radiogroup" aria-label={`Number of sets for ${name}`} className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-1.5">
      {[...QUICK_SETS, ...(value > 5 ? [value] : [])].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={n === value} aria-label={`${n} ${n === 1 ? 'set' : 'sets'}`} disabled={n < min} onClick={() => onChange(n)} className={`${CHIP} ${n === value ? ON : OFF}`}>{n}</button>
      ))}
    </div>
    <button type="button" aria-label="Add a set" disabled={value >= MAX_PLAN_SETS} onClick={() => onChange(value + 1)} className={`${CHIP} inline-flex w-11 shrink-0 items-center justify-center ${OFF}`}><Plus className="h-4 w-4" aria-hidden="true" /></button>
  </div>
);

const Presets = <T extends number>({ label, hint, options, selected, onPick, suffix = '' }: { label: string; hint: string; options: readonly T[]; selected: T | undefined; onPick: (n: T) => void; suffix?: string }) => (
  <div className="space-y-1">
    <p className={`text-xs ${MUTED}`} aria-hidden="true">{hint}</p>
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1.5">
      {options.map((n) => <button key={n} type="button" aria-pressed={selected === n} aria-label={`${n}${suffix}`} onClick={() => onPick(n)} className={`${CHIP} text-xs ${selected === n ? ON : OFF}`}>{n}</button>)}
    </div>
  </div>
);

const even = (xs: Array<number | undefined>) => (xs.every((x) => x === xs[0]) ? xs[0] : undefined);

/**
 * The sets of one exercise. Choosing three makes three rows that belong to nobody but themselves: changing one leaves the others alone,
 * and only the buttons that say "all sets" touch more than one.
 */
export const SetRows: React.FC<{
  name: string;
  rows: SetTarget[];
  onChange: (rows: SetTarget[]) => void;
  /** The library's range: shown in empty boxes and where + starts. */
  guide: string;
  equipment?: string;
  /** What was done last time, one entry per set. */
  last?: Array<{ reps: number; weightKg: number }>;
  /** False hides the weight until it is asked for (body weight exercises). */
  weighted: boolean;
}> = ({ name, rows, onChange, guide, equipment, last, weighted }) => {
  const [step, setStep] = useState(() => stepW(equipment));
  const [asked, setAsked] = useState(false);
  const showWeight = weighted || asked || rows.some((r) => r.weightKg !== undefined);
  const spare = useRef(rows);
  const timed = isTimed(guide), hint = guideText(guide), u = wUnit();
  const firstReps = Number(hint.split('-')[0]) || undefined;
  const commit = (next: SetTarget[]) => { spare.current = [...next, ...spare.current.slice(next.length)]; onChange(next); };
  const set = (i: number, patch: SetTarget) => commit(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const all = (patch: SetTarget) => commit(rows.map((r) => ({ ...r, ...patch })));
  const above = (i: number, key: 'reps' | 'weightKg') => rows.slice(0, i).reverse().find((r) => r[key] !== undefined)?.[key];
  const lastAt = (i: number) => last?.[Math.min(i, last.length - 1)];
  const differs = rows.length > 1 && rows.some((r) => r.reps !== rows[0].reps || r.weightKg !== rows[0].weightKg) && (rows[0].reps !== undefined || rows[0].weightKg !== undefined);
  const noun = timed ? 'seconds' : 'reps';
  return (
    <div className="max-w-lg space-y-3">
      <div className="space-y-1"><p className={`text-xs ${MUTED}`} aria-hidden="true">Sets</p>
      <SetCount name={name} value={rows.length} onChange={(n) => commit(resizeRows(rows, n, (l) => ({ ...l }), spare.current))} /></div>
      <Presets label={`${timed ? 'Seconds' : 'Reps'} for all sets of ${name}`} hint={timed ? 'Seconds, all sets' : 'Reps, all sets'} options={timed ? SECOND_PRESETS : REP_PRESETS} selected={even(rows.map((r) => r.reps))} onPick={(n) => all({ reps: n === even(rows.map((r) => r.reps)) ? undefined : n })} suffix={` ${noun}, all sets`} />
      <div className="space-y-1.5">
        <div className={`hidden gap-2 text-xs min-[360px]:grid ${showWeight ? 'grid-cols-[1.25rem_1fr_1fr]' : 'grid-cols-[1.25rem_1fr]'} ${MUTED}`} aria-hidden="true">
          <span>Set</span>{showWeight && <span className="text-center">Weight ({u})</span>}<span className="text-center">{timed ? 'Seconds' : 'Reps'}</span>
        </div>
        {rows.map((r, i) => (
          <div key={i} role="group" aria-label={`Set ${i + 1}`} className={`grid grid-cols-[1.25rem_1fr] items-center gap-x-2 gap-y-1.5 ${showWeight ? 'min-[360px]:grid-cols-[1.25rem_1fr_1fr]' : ''}`}>
            <span className={`font-mono-tabular text-sm font-bold ${showWeight ? 'max-[359px]:row-span-2' : ''}`}>{i + 1}</span>
            {showWeight && (
              <NumStepper label={`Set ${i + 1} weight in ${u}`} unit={`${step} ${u}`} value={r.weightKg} onChange={(weightKg) => set(i, { weightKg })} step={step} max={maxW(MAX_TARGET_KG)} floor={0}
                from={above(i, 'weightKg') || lastAt(i)?.weightKg || startWeightKg(equipment) || undefined} placeholder={u} suffix={u} show={toW} store={fromW} />
            )}
            <NumStepper label={`Set ${i + 1} ${noun}`} unit={timed ? '5 seconds' : '1 rep'} value={r.reps} onChange={(reps) => set(i, { reps })} step={timed ? 5 : 1} max={MAX_TARGET_REPS} integer
              from={above(i, 'reps') ?? lastAt(i)?.reps ?? firstReps} placeholder={hint || noun} suffix={showWeight ? noun : undefined} invalid={r.reps === 0} />
          </div>
        ))}
      </div>
      {differs && <button type="button" onClick={() => all({ reps: rows[0].reps, weightKg: rows[0].weightKg })} className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold ${OFF}`}><Copy className="h-3.5 w-3.5" aria-hidden="true" />Copy set 1 to all sets</button>}
      {showWeight
        ? (
          <label className={`flex items-center justify-between gap-3 text-xs ${MUTED}`}>− and + change the weight by
            <select value={step} aria-label={`Weight step for ${name}`} onChange={(e) => setStep(Number(e.target.value))} className="min-h-[44px] shrink-0 rounded-xl border border-black/12 bg-white px-3 font-mono-tabular text-sm text-[#111412] dark:border-white/12 dark:bg-[#151917] dark:text-[#F4F6F2]">
              {[...new Set([...weightSteps(u), step])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} {u}</option>)}
            </select>
          </label>
        )
        : <button type="button" onClick={() => setAsked(true)} className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${OFF}`}><Plus className="h-3.5 w-3.5" aria-hidden="true" />Add weight</button>}
      <p className={`text-xs ${MUTED}`}>{hint ? `Empty boxes use the ${hint} ${noun} guide.` : 'Boxes can stay empty.'}</p>
    </div>
  );
};

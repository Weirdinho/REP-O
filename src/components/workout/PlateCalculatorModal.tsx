import React, { useEffect, useMemo, useState } from 'react';
import { ModalSheet } from '../ModalSheet';
import { NumField } from './NumField';
import { calculatePlates, describePerSide, plateSet } from '../../utils/plateCalc';
import { fromW, maxW, toW, wUnit } from '../../utils/units';
import { browserStorage } from '../../utils/workoutDraft';
import { MAX_WEIGHT_KG } from '../../utils/workoutLogic';

const barKey = () => `repwise:plate-bar-${wUnit()}`;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2))));

const readBar = (): number => {
  try {
    const v = Number(browserStorage()?.getItem(barKey()));
    return plateSet(wUnit()).bars.includes(v) ? v : plateSet(wUnit()).bars[0];
  } catch {
    return plateSet(wUnit()).bars[0];
  }
};

/** Plate colours only vary the tone of the brand palette; the number on the plate is what matters. */
const plateHeight = (size: number) => 28 + Math.min(size / (wUnit() === 'lb' ? 1.8 : 1), 25) * 1.9;

export const PlateCalculatorModal: React.FC<{
  /** Missing when the set has no weight yet. */
  initialKg?: number;
  exerciseName?: string;
  onClose: () => void;
  onUse: (kg: number) => void;
}> = ({ initialKg, exerciseName, onClose, onUse }) => {
  // Everything in this sheet is in the person's unit; only the result is converted back.
  const unit = wUnit(), { bars, plates } = plateSet(unit);
  const [target, setTarget] = useState<number | undefined>(initialKg ? toW(initialKg) : bars[0]);
  const [bar, setBar] = useState<number>(readBar);

  useEffect(() => {
    try {
      browserStorage()?.setItem(barKey(), String(bar));
    } catch {
      /* preference only */
    }
  }, [bar]);

  // An empty box asks for nothing, so the sheet shows the empty bar until a weight is typed.
  const result = useMemo(() => calculatePlates(target ?? bar, bar, plates), [target, bar, plates]);

  return (
    <ModalSheet
      title="Plate calculator"
      description={`${exerciseName ? `${exerciseName} · ` : ''}Plates per side for a barbell. Available plates: ${plates.join(', ')} ${unit}.`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-xs font-semibold">
            Target weight ({unit})
            <NumField value={target} max={maxW(MAX_WEIGHT_KG)} label={`Target barbell weight in ${unit}`} onCommit={setTarget} />
          </label>
          <fieldset className="space-y-1">
            <legend className="text-xs font-semibold">Bar</legend>
            <div className="flex gap-1.5">
              {bars.map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={bar === b}
                  onClick={() => setBar(b)}
                  className={`min-h-[44px] flex-1 rounded-lg border px-2 font-mono-tabular text-xs font-semibold ${
                    bar === b ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12'
                  }`}
                >
                  {b} {unit}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="rounded-xl bg-black/4 dark:bg-white/4 p-3 space-y-2" aria-live="polite">
          {result.belowBar ? (
            <p className="text-sm">
              {target} {unit} is lighter than the {bar} {unit} bar. The empty bar is the closest load.
            </p>
          ) : result.perSide.length === 0 ? (
            <p className="text-sm">Just the empty {bar} {unit} bar.</p>
          ) : (
            <>
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Each side</p>
              <div className="flex items-center gap-1.5 overflow-x-auto py-1" role="img" aria-label={`Each side: ${describePerSide(result.perSide)} ${unit}`}>
                <span className="h-3 w-6 shrink-0 rounded-sm bg-black/30 dark:bg-white/30" aria-hidden="true" />
                {result.perSide.flatMap((p) =>
                  Array.from({ length: p.count }, (_, i) => (
                    <span
                      key={`${p.plateKg}-${i}`}
                      style={{ height: plateHeight(p.plateKg) }}
                      className="flex w-9 shrink-0 items-center justify-center rounded-md border border-[#B7F36B]/70 bg-[#B7F36B]/20 font-mono-tabular text-[11px] font-bold"
                    >
                      {fmt(p.plateKg)}
                    </span>
                  )),
                )}
              </div>
              <p className="font-mono-tabular text-sm font-semibold">{describePerSide(result.perSide)} {unit}</p>
            </>
          )}
          <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
            Total: <span className="font-mono-tabular font-semibold text-[#111412] dark:text-[#F4F6F2]">{fmt(result.achievedKg)} {unit}</span>
            {result.exact && !result.belowBar ? ' (exact)' : ''}
          </p>
        </div>

        {!result.exact && !result.belowBar && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200" role="status">
            {fmt(target ?? bar)} {unit} can't be loaded exactly with these plates. Nearest loadable: {fmt(result.lowerKg)} {unit} or {fmt(result.upperKg)} {unit}; showing {fmt(result.achievedKg)} {unit}.
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-5 text-sm font-semibold">
            Close
          </button>
          <button
            type="button"
            onClick={() => onUse(fromW(result.achievedKg))}
            disabled={result.belowBar && result.achievedKg <= 0}
            className="min-h-[44px] rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C]"
          >
            Use {fmt(result.achievedKg)} {unit}
          </button>
        </div>
      </div>
    </ModalSheet>
  );
};

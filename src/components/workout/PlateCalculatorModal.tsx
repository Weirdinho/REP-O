import React, { useEffect, useMemo, useState } from 'react';
import { ModalSheet } from '../ModalSheet';
import { NumField } from './NumField';
import { BAR_WEIGHTS_KG, DEFAULT_PLATES_KG, calculatePlates, describePerSide } from '../../utils/plateCalc';
import { browserStorage } from '../../utils/workoutDraft';
import { MAX_WEIGHT_KG } from '../../utils/workoutLogic';

const BAR_KEY = 'repwise:plate-bar-kg';
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2))));

const readBar = (): number => {
  try {
    const v = Number(browserStorage()?.getItem(BAR_KEY));
    return (BAR_WEIGHTS_KG as readonly number[]).includes(v) ? v : 20;
  } catch {
    return 20;
  }
};

/** Plate colours only vary the tone of the brand palette; the number on the plate is what matters. */
const plateHeight = (kg: number) => 28 + Math.min(kg, 25) * 1.9;

export const PlateCalculatorModal: React.FC<{
  initialKg: number;
  exerciseName?: string;
  onClose: () => void;
  onUse: (kg: number) => void;
}> = ({ initialKg, exerciseName, onClose, onUse }) => {
  const [target, setTarget] = useState<number>(initialKg > 0 ? initialKg : 20);
  const [bar, setBar] = useState<number>(readBar);

  useEffect(() => {
    try {
      browserStorage()?.setItem(BAR_KEY, String(bar));
    } catch {
      /* preference only */
    }
  }, [bar]);

  const result = useMemo(() => calculatePlates(target, bar, DEFAULT_PLATES_KG), [target, bar]);

  return (
    <ModalSheet
      title="Plate calculator"
      description={`${exerciseName ? `${exerciseName} · ` : ''}Plates per side for a barbell. Available plates: ${DEFAULT_PLATES_KG.join(', ')} kg.`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-xs font-semibold">
            Target weight (kg)
            <NumField value={target} max={MAX_WEIGHT_KG} label="Target barbell weight in kg" onCommit={(v) => setTarget(v ?? 0)} />
          </label>
          <fieldset className="space-y-1">
            <legend className="text-xs font-semibold">Bar</legend>
            <div className="flex gap-1.5">
              {BAR_WEIGHTS_KG.map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={bar === b}
                  onClick={() => setBar(b)}
                  className={`min-h-[44px] flex-1 rounded-lg border px-2 font-mono-tabular text-xs font-semibold ${
                    bar === b ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12'
                  }`}
                >
                  {b} kg
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="rounded-xl bg-black/4 dark:bg-white/4 p-3 space-y-2" aria-live="polite">
          {result.belowBar ? (
            <p className="text-sm">
              {target} kg is lighter than the {bar} kg bar. The empty bar is the closest load.
            </p>
          ) : result.perSide.length === 0 ? (
            <p className="text-sm">Just the empty {bar} kg bar.</p>
          ) : (
            <>
              <p className="text-xs text-[#5A635C] dark:text-[#929B94]">Each side</p>
              <div className="flex items-center gap-1.5 overflow-x-auto py-1" role="img" aria-label={`Each side: ${describePerSide(result.perSide)} kilograms`}>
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
              <p className="font-mono-tabular text-sm font-semibold">{describePerSide(result.perSide)} kg</p>
            </>
          )}
          <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
            Total: <span className="font-mono-tabular font-semibold text-[#111412] dark:text-[#F4F6F2]">{fmt(result.achievedKg)} kg</span>
            {result.exact && !result.belowBar ? ' (exact)' : ''}
          </p>
        </div>

        {!result.exact && !result.belowBar && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200" role="status">
            {fmt(target)} kg can't be loaded exactly with these plates. Nearest loadable: {fmt(result.lowerKg)} kg or {fmt(result.upperKg)} kg; showing {fmt(result.achievedKg)} kg.
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-black/15 dark:border-white/15 px-5 text-sm font-semibold">
            Close
          </button>
          <button
            type="button"
            onClick={() => onUse(result.achievedKg)}
            disabled={result.belowBar && result.achievedKg <= 0}
            className="min-h-[44px] rounded-xl bg-[#B7F36B] px-5 text-sm font-semibold text-[#0B0D0C]"
          >
            Use {fmt(result.achievedKg)} kg
          </button>
        </div>
      </div>
    </ModalSheet>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { Droplets, Minus, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { BTN_GHOST, CARD, INPUT, MUTED, errMsg, fmt } from './ui';

interface WaterDay {
  date: string;
  ml: number;
  goalMl: number;
}

const Ring: React.FC<{ pct: number; size?: number }> = ({ pct, size = 84 }) => {
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-black/10 dark:stroke-white/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#B7F36B"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (clamped / 100) * c}
          className="transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      <span className="absolute font-mono-tabular text-sm font-bold">{Math.round(pct)}%</span>
    </div>
  );
};

/** Daily water intake for the date selected on the Nutrition page. Uses /api/nutrition/water. */
export const WaterCard: React.FC<{ date: string }> = ({ date }) => {
  const { notify } = useApp();
  const [day, setDay] = useState<WaterDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState('');
  const [showCustom, setShowCustom] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    setError(null);
    apiRequest<WaterDay>(`/api/nutrition/water?date=${date}`)
      .then((r) => !cancelled && setDay(r))
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load water intake.')));
    return () => {
      cancelled = true;
    };
  }, [date]);

  useEffect(() => {
    setDay(null);
    return load();
  }, [load]);

  const change = async (deltaMl: number) => {
    setBusy(true);
    try {
      const r = await apiRequest<WaterDay>('/api/nutrition/water', {
        method: 'PUT',
        body: JSON.stringify({ date, deltaMl }),
      });
      setDay(r);
    } catch (e) {
      notify(errMsg(e, 'Could not update water intake.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Math.round(Number(custom));
    if (!Number.isFinite(n) || n <= 0 || n > 5000) {
      notify('Enter an amount between 1 and 5000 ml.', 'error');
      return;
    }
    await change(n);
    setCustom('');
    setShowCustom(false);
  };

  const pct = day && day.goalMl > 0 ? (day.ml / day.goalMl) * 100 : 0;
  const left = day ? Math.max(0, day.goalMl - day.ml) : 0;

  return (
    <section className={`${CARD} p-5 space-y-4`} aria-label="Water intake">
      <div className="flex items-center gap-2">
        <Droplets className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" />
        <h3 className="font-display text-base font-bold">Water</h3>
      </div>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">{error}</p>
          <button type="button" onClick={load} className={BTN_GHOST}>
            Try again
          </button>
        </div>
      ) : !day ? (
        <div className="flex items-center gap-4 animate-pulse" role="status" aria-label="Loading water intake">
          <div className="h-[84px] w-[84px] rounded-full border-8 border-black/8 dark:border-white/10" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/2 rounded-full bg-black/8 dark:bg-white/10" />
            <div className="h-3 w-1/3 rounded-full bg-black/8 dark:bg-white/10" />
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-4">
            <Ring pct={pct} />
            <div className="min-w-0">
              <p className="font-mono-tabular text-2xl font-bold">
                {fmt(day.ml)} <span className={`text-sm font-medium ${MUTED}`}>/ {fmt(day.goalMl)} ml</span>
              </p>
              <p className={`text-xs ${MUTED}`} aria-live="polite">
                {day.ml >= day.goalMl ? 'Daily goal reached.' : `${fmt(left)} ml to go`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => change(250)} className={BTN_GHOST}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> 250 ml
            </button>
            <button type="button" disabled={busy} onClick={() => change(500)} className={BTN_GHOST}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> 500 ml
            </button>
            <button type="button" disabled={busy} aria-expanded={showCustom} onClick={() => setShowCustom((v) => !v)} className={BTN_GHOST}>
              Custom
            </button>
            <button
              type="button"
              disabled={busy || day.ml <= 0}
              onClick={() => change(-Math.min(250, day.ml))}
              aria-label="Undo 250 ml"
              className={BTN_GHOST}
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" /> 250 ml
            </button>
          </div>
          {showCustom && (
            <form onSubmit={submitCustom} className="flex gap-2">
              <label htmlFor="water-custom" className="sr-only">
                Custom amount in millilitres
              </label>
              <input
                id="water-custom"
                type="number"
                inputMode="numeric"
                min={1}
                max={5000}
                step={10}
                placeholder="Amount (ml)"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                className={`${INPUT} font-mono-tabular`}
                autoFocus
              />
              <button type="submit" disabled={busy || !custom} className="min-h-[44px] shrink-0 rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C] disabled:opacity-50">
                Add
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Droplets, Minus, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TappedAmount } from '../../utils/amount';
import { lastAnswer } from '../../utils/answers';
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
  const [day, setDay] = useState<WaterDay | null>(() => lastAnswer(`/api/nutrition/water?date=${date}`));
  const [error, setError] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const [showCustom, setShowCustom] = useState(false);

  // Every tap shows at once and is sent in the background; a failure takes it back and offers to try again.
  const tapped = useRef<{ date: string; a: TappedAmount } | null>(null);
  const amount = useCallback((start: { ml: number; goalMl: number }) => {
    if (tapped.current?.date !== date) {
      tapped.current = { date, a: new TappedAmount(start, {
        send: (deltaMl) => apiRequest<WaterDay>('/api/nutrition/water', { method: 'PUT', body: JSON.stringify({ date, deltaMl }), keepalive: true }),
        show: (l) => { if (tapped.current?.date === date) setDay({ date, ...l }); },
        failed: (e, lost) => notify(errMsg(e, 'Could not update water intake.'), 'error', { label: 'Try again', run: () => tapped.current?.a.add(lost) }),
      }) };
    }
    return tapped.current.a;
  }, [date, notify]);

  const load = useCallback(() => {
    let cancelled = false;
    setError(null);
    apiRequest<WaterDay>(`/api/nutrition/water?date=${date}`)
      .then((r) => !cancelled && amount(r).learn(r))
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load water intake.')));
    return () => {
      cancelled = true;
    };
  }, [date, amount]);

  useEffect(() => {
    setDay(lastAnswer(`/api/nutrition/water?date=${date}`));
    return load();
  }, [load, date]);

  const change = (deltaMl: number) => { if (day) amount(day).add(deltaMl); };

  const submitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Math.round(Number(custom));
    if (!Number.isFinite(n) || n <= 0 || n > 5000) {
      notify('Enter an amount between 1 and 5000 ml.', 'error');
      return;
    }
    change(n);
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

      {error && !day ? (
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
            <button type="button" onClick={() => change(250)} className={BTN_GHOST}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> 250 ml
            </button>
            <button type="button" onClick={() => change(500)} className={BTN_GHOST}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> 500 ml
            </button>
            <button type="button" aria-expanded={showCustom} onClick={() => setShowCustom((v) => !v)} className={BTN_GHOST}>
              Custom
            </button>
            <button
              type="button"
              disabled={day.ml <= 0}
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
              <button type="submit" disabled={!custom} className="min-h-[44px] shrink-0 rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C] disabled:opacity-50">
                Add
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
};

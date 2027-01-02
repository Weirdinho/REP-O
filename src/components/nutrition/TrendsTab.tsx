import { wUnit, wtDelta } from '../../utils/units';
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { SkeletonChart } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import { todayLocal } from '../../utils/nutritionMath';
import type { NutritionInsight, NutritionSummary } from '../../types/nutrition';
import { CaloriesTrendChart, MacroBar, WeightCaloriesChart } from './NutritionCharts';
import { CARD, ErrorState, MUTED, errMsg, fmt } from './ui';

const RANGES = [7, 30, 90] as const;

const TONE: Record<NutritionInsight['tone'], { cls: string; Icon: React.ComponentType<{ className?: string }> }> = {
  good: { cls: 'border-[#B7F36B]/50 bg-[#B7F36B]/10', Icon: CheckCircle2 },
  info: { cls: 'border-black/10 dark:border-white/12 bg-black/3 dark:bg-white/5', Icon: Info },
  warning: { cls: 'border-[#F2A33A]/60 bg-[#F2A33A]/10', Icon: AlertTriangle },
};

export const TrendsTab: React.FC<{ onGoals: () => void }> = ({ onGoals }) => {
  const [days, setDays] = useState<number>(7);
  const [data, setData] = useState<NutritionSummary | null>(() => lastAnswer(`/api/nutrition/summary?days=${days}&end=${todayLocal()}`));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest<NutritionSummary>(`/api/nutrition/summary?days=${days}&end=${todayLocal()}`)
      .then((r) => !cancelled && setData(r))
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load your trends.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [days]);
  useEffect(() => load(), [load]);

  const goals = data?.goals ?? null;
  const logged = data?.averages.loggedDays ?? 0;
  const withWeight = data ? data.days.filter((d) => typeof d.weightKg === 'number').length : 0;

  return (
    <div className="space-y-5">
      <div className="inline-flex rounded-xl bg-black/5 dark:bg-white/5 p-1" role="group" aria-label="Date range">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={days === r}
            onClick={() => setDays(r)}
            className={`min-h-[40px] min-w-[64px] rounded-lg px-3 text-xs font-semibold transition ${
              days === r ? 'bg-[#B7F36B] text-[#0B0D0C]' : MUTED
            }`}
          >
            {r} days
          </button>
        ))}
      </div>

      {error && !data ? (
        <ErrorState message={error} onRetry={load} />
      ) : loading && !data ? (
        <div className="space-y-5"><SkeletonChart label="Loading your trends" /><SkeletonChart label="Loading your trends" /></div>
      ) : data ? (
        <div aria-busy={loading} className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Days logged', `${logged} / ${data.days.length}`],
              ['Avg calories', logged ? `${fmt(data.averages.kcal)} kcal` : '–'],
              [
                'Weight change',
                data.weightChangeKg === null ? '–' : wtDelta(Math.round(data.weightChangeKg * 10) / 10),
              ],
              ['Workouts', String(data.workoutsInRange)],
            ].map(([l, v]) => (
              <div key={l} className={`${CARD} p-4`}>
                <p className={`text-xs ${MUTED}`}>{l}</p>
                <p className="font-mono-tabular text-xl font-bold mt-1">{v}</p>
              </div>
            ))}
          </div>

          {logged === 0 && (
            <div className={`${CARD} p-6 text-center text-sm ${MUTED}`}>
              Nothing logged in the last {days} days. Log meals in Today and your trends will appear here.
            </div>
          )}

          <div className={`${CARD} p-5 space-y-3`}>
            <h3 className="font-display text-lg font-bold">Daily calories</h3>
            {!goals && (
              <p className={`text-xs ${MUTED}`}>
                <button type="button" onClick={onGoals} className="font-semibold underline">
                  Set your goals
                </button>{' '}
                to see a target line.
              </p>
            )}
            <CaloriesTrendChart days={data.days} target={goals?.calorieTarget} />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className={`${CARD} p-5 space-y-4`}>
              <h3 className="font-display text-lg font-bold">Average macros</h3>
              {logged === 0 ? (
                <p className={`text-sm ${MUTED}`}>No logged days yet.</p>
              ) : (
                <>
                  <MacroBar label="Protein" value={data.averages.proteinG} target={goals?.proteinG} />
                  <MacroBar label="Carbs" value={data.averages.carbsG} target={goals?.carbsG} />
                  <MacroBar label="Fat" value={data.averages.fatG} target={goals?.fatG} />
                  <p className={`text-[11px] ${MUTED}`}>Per logged day, against your daily targets.</p>
                </>
              )}
            </div>
            <div className={`${CARD} p-5 space-y-3`}>
              <h3 className="font-display text-lg font-bold">Calories vs body weight</h3>
              {withWeight === 0 ? (
                <p className={`text-sm ${MUTED}`}>Log your weight in Progress to compare it with your intake.</p>
              ) : (
                <>
                  <WeightCaloriesChart days={data.days} />
                  <p className={`text-[11px] ${MUTED}`}>Line: weight ({wUnit()}). Bars: calories eaten.</p>
                </>
              )}
            </div>
          </div>

          {data.insights.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-display text-lg font-bold">Insights</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {data.insights.map((ins, i) => {
                  const t = TONE[ins.tone] ?? TONE.info;
                  return (
                    <div key={i} className={`rounded-2xl border p-4 flex gap-3 ${t.cls}`}>
                      <t.Icon className="h-5 w-5 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold">{ins.title}</p>
                        <p className={`text-xs mt-1 ${MUTED}`}>{ins.body}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
};

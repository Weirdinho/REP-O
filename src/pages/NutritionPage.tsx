import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, BookmarkPlus, CalendarDays, ChevronLeft, ChevronRight, Copy, Pencil, Pill, Plus, Utensils } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, PRO_REQUIRED_EVENT } from '../utils/api';
import type { User } from '../types/repwise';
import { groupByMeal, shiftDate, todayLocal } from '../utils/nutritionMath';
import { MEAL_LABELS, MEAL_TYPES } from '../types/nutrition';
import type { FoodEntry, MealType, NutritionDayLog } from '../types/nutrition';
import { CalorieRing, MacroBar } from '../components/nutrition/NutritionCharts';
import { AddFoodSheet, EditEntrySheet, SaveMealSheet, type LogResult } from '../components/nutrition/FoodSheets';
import { WaterCard } from '../components/nutrition/WaterCard';
import { TrendsTab } from '../components/nutrition/TrendsTab';
import { GoalsTab } from '../components/nutrition/GoalsTab';
import { PlanTab, PlannedToday } from '../components/nutrition/PlanTab';
import { MealIdeas } from '../components/nutrition/MealIdeas';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, MUTED, MacroLine, ProBadge, ProUpgradeSheet, Spinner, errMsg, fmt } from '../components/nutrition/ui';

type Tab = 'today' | 'plan' | 'ideas' | 'trends' | 'goals';
const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'plan', label: 'Plan' },
  { id: 'ideas', label: 'Meal ideas' },
  { id: 'trends', label: 'Trends' },
  { id: 'goals', label: 'Goals' },
];

type SheetState = { kind: 'pro'; feature: string; text: string } | { kind: 'add'; meal: MealType } | { kind: 'edit'; entry: FoodEntry } | { kind: 'save'; meal: MealType } | null;

function prettyDate(date: string): string {
  const today = todayLocal();
  if (date === today) return 'Today';
  if (date === shiftDate(today, -1)) return 'Yesterday';
  if (date === shiftDate(today, 1)) return 'Tomorrow';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

const COPY_PRO = { feature: 'Copy yesterday', text: 'Copy a whole day or a single meal from yesterday in one tap with Pro.' };
const SAVE_PRO = { feature: 'Saved meals', text: 'Save a meal as a template and re-log it in one tap with Pro.' };

const TodayTab: React.FC<{ onGoals: () => void; isPro: boolean }> = ({ onGoals, isPro }) => {
  const { notify } = useApp();
  const [date, setDate] = useState(todayLocal());
  const [log, setLog] = useState<NutritionDayLog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [copying, setCopying] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest<NutritionDayLog>(`/api/nutrition/log?date=${date}`)
      .then((r) => !cancelled && setLog(r))
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load your diary.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [date]);
  useEffect(() => load(), [load]);

  const apply = (r: LogResult) => setLog((p) => (p ? { ...p, entries: r.entries, totals: r.totals } : p));

  const copy = async (meal?: MealType) => {
    if (!isPro) return setSheet({ kind: 'pro', ...COPY_PRO });
    setCopying(true);
    try {
      const r = await apiRequest<LogResult>('/api/nutrition/log/copy', {
        method: 'POST',
        body: JSON.stringify({ fromDate: shiftDate(date, -1), toDate: date, ...(meal ? { meal } : {}) }),
      });
      apply(r);
      notify(meal ? `Copied yesterday's ${MEAL_LABELS[meal].toLowerCase()}` : "Copied yesterday's meals", 'success');
    } catch (e) {
      notify(errMsg(e, 'Nothing to copy from the previous day.'), 'error');
    } finally {
      setCopying(false);
    }
  };

  const goals = log?.goals ?? null;
  const grouped = log ? groupByMeal(log.entries) : null;
  const isToday = date === todayLocal();

  return (
    <div className="space-y-5">
      {/* Date navigator */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label="Previous day" onClick={() => setDate(shiftDate(date, -1))} className={`${BTN_GHOST} !px-3`}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <label className="relative inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-3 text-sm font-semibold">
          <CalendarDays className="h-4 w-4 text-[#B7F36B]" />
          <span>{prettyDate(date)}</span>
          <input
            type="date"
            value={date}
            max={shiftDate(todayLocal(), 30)}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            aria-label="Pick a date"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <button type="button" aria-label="Next day" onClick={() => setDate(shiftDate(date, 1))} className={`${BTN_GHOST} !px-3`}>
          <ChevronRight className="h-4 w-4" />
        </button>
        {!isToday && (
          <button type="button" onClick={() => setDate(todayLocal())} className={BTN_GHOST}>
            Today
          </button>
        )}
        <button type="button" onClick={() => copy()} disabled={copying} className={`${BTN_GHOST} sm:ml-auto`}>
          <Copy className="h-3.5 w-3.5" /> Copy yesterday {!isPro && <ProBadge />}
        </button>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !log ? (
        <Spinner />
      ) : (
        <div className="space-y-5" aria-busy={loading}>
          {/* Dashboard */}
          <div className={`${CARD} p-5`}>
            {goals ? (
              <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
                <div className="flex flex-col items-center gap-3">
                  <CalorieRing consumed={log.totals.kcal} target={goals.calorieTarget} />
                  <div className="grid grid-cols-3 gap-5 text-center">
                    {[
                      ['Goal', goals.calorieTarget],
                      ['Eaten', log.totals.kcal],
                      ['Left', Math.round(goals.calorieTarget - log.totals.kcal)],
                    ].map(([l, v]) => (
                      <div key={l as string}>
                        <p className="font-mono-tabular text-sm font-bold">{fmt(v as number)}</p>
                        <p className={`text-[11px] ${MUTED}`}>{l}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="space-y-4">
                  <MacroBar label="Protein" value={log.totals.proteinG} target={goals.proteinG} />
                  <MacroBar label="Carbs" value={log.totals.carbsG} target={goals.carbsG} />
                  <MacroBar label="Fat" value={log.totals.fatG} target={goals.fatG} />
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-mono-tabular text-3xl font-bold">
                    {fmt(log.totals.kcal)} <span className={`text-sm font-medium ${MUTED}`}>kcal eaten</span>
                  </p>
                  <MacroLine proteinG={log.totals.proteinG} carbsG={log.totals.carbsG} fatG={log.totals.fatG} />
                  <p className={`text-xs mt-2 ${MUTED}`}>Set your goals to see how much you have left today.</p>
                </div>
                <button type="button" onClick={onGoals} className={BTN_PRIMARY}>
                  Set your goals <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {isToday && <PlannedToday refreshKey={date} onLogged={apply} />}

          {log.entries.length === 0 && (
            <div className={`${CARD} p-6 text-center space-y-3`}>
              <Utensils className="mx-auto h-6 w-6 text-[#B7F36B]" />
              <p className="font-display text-lg font-bold">Log your first meal</p>
              <p className={`text-sm ${MUTED}`}>Tap “Add” on a meal below. Search Nigerian and international foods, pick a portion, done.</p>
              <button type="button" onClick={() => setSheet({ kind: 'add', meal: 'breakfast' })} className={BTN_PRIMARY}>
                <Plus className="h-4 w-4" /> Add food
              </button>
            </div>
          )}

          {/* Meals */}
          <div className="grid gap-4 lg:grid-cols-2">
            {MEAL_TYPES.map((meal) => {
              const items = grouped![meal];
              const sub = items.reduce((a, e) => a + e.kcal, 0);
              return (
                <section key={meal} className={`${CARD} p-4`} aria-label={MEAL_LABELS[meal]}>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold">{MEAL_LABELS[meal]}</h3>
                      <p className={`font-mono-tabular text-xs ${MUTED}`}>{fmt(sub)} kcal</p>
                    </div>
                    <button type="button" onClick={() => setSheet({ kind: 'add', meal })} aria-label={`Add food to ${MEAL_LABELS[meal]}`} className={`${BTN_PRIMARY} !px-4 text-xs`}>
                      <Plus className="h-4 w-4" /> Add
                    </button>
                  </div>
                  {items.length > 0 ? (
                    <ul className="mt-2 divide-y divide-black/8 dark:divide-white/8">
                      {items.map((e) => (
                        <li key={e.id}>
                          <button
                            type="button"
                            onClick={() => setSheet({ kind: 'edit', entry: e })}
                            aria-label={`Edit ${e.name}`}
                            className="flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold">{e.name}</span>
                              <span className={`block truncate text-[11px] ${MUTED}`}>
                                {e.quantity} × {e.servingLabel}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-2">
                              <span className="font-mono-tabular text-sm font-semibold">{fmt(e.kcal)}</span>
                              <Pencil className="h-3.5 w-3.5 text-[#929B94]" />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={`mt-3 text-xs ${MUTED}`}>Nothing logged yet.</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {items.length > 0 ? (
                      <button type="button" onClick={() => setSheet(isPro ? { kind: 'save', meal } : { kind: 'pro', ...SAVE_PRO })} className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold hover:underline">
                        <BookmarkPlus className="h-3.5 w-3.5" /> Save as meal {!isPro && <ProBadge />}
                      </button>
                    ) : (
                      <button type="button" onClick={() => copy(meal)} disabled={copying} className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold hover:underline">
                        <Copy className="h-3.5 w-3.5" /> Copy yesterday’s {MEAL_LABELS[meal].toLowerCase()} {!isPro && <ProBadge />}
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Water sits below the meals: logging food is the main task on this screen. */}
          <WaterCard date={date} />
        </div>
      )}

      {sheet?.kind === 'add' && <AddFoodSheet date={date} meal={sheet.meal} onClose={() => setSheet(null)} onLogged={apply} />}
      {sheet?.kind === 'edit' && <EditEntrySheet entry={sheet.entry} onClose={() => setSheet(null)} onChanged={apply} />}
      {sheet?.kind === 'pro' && <ProUpgradeSheet feature={sheet.feature} text={sheet.text} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'save' && <SaveMealSheet date={date} meal={sheet.meal} onClose={() => setSheet(null)} />}
    </div>
  );
};

export const NutritionPage: React.FC = () => {
  const { setConsumerTab, user, setUser } = useApp();
  const [tab, setTab] = useState<Tab>('today');
  const isPro = user?.planTier === 'pro';

  // Defensive: a Pro plan may have expired mid-session. A Pro-only call answering 403 PRO_REQUIRED refreshes the user so
  // the rest of the app agrees. Basic tracking stays available either way.
  useEffect(() => {
    const onProRequired = () => {
      if (!isPro) return;
      apiRequest<{ user: User | null }>('/api/auth/me')
        .then((me) => me.user && setUser(me.user))
        .catch(() => undefined);
    };
    window.addEventListener(PRO_REQUIRED_EVENT, onProRequired);
    return () => window.removeEventListener(PRO_REQUIRED_EVENT, onProRequired);
  }, [setUser, isPro]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={`text-xs font-medium ${MUTED}`}>Food log & calories</p>
          <h1 className="font-display text-2xl font-bold tracking-tight">Nutrition</h1>
        </div>
        <button type="button" onClick={() => setConsumerTab('learn')} className={BTN_GHOST}>
          <Pill className="h-4 w-4 text-[#B7F36B]" /> Supplements education <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex w-full overflow-x-auto [scrollbar-width:none] rounded-xl bg-black/5 dark:bg-white/5 p-1 sm:inline-flex sm:w-auto" role="tablist" aria-label="Nutrition sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`nut-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="nut-panel"
            onClick={() => setTab(t.id)}
            className={`min-h-[44px] flex-1 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs sm:min-w-[84px] font-semibold transition ${
              tab === t.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : MUTED
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id="nut-panel" role="tabpanel" aria-labelledby={`nut-tab-${tab}`}>
        {tab === 'today' && <TodayTab onGoals={() => setTab('goals')} isPro={isPro} />}
        {tab === 'plan' && <PlanTab onGoals={() => setTab('goals')} />}
        {tab === 'ideas' && <MealIdeas isPro={isPro} onGoals={() => setTab('goals')} />}
        {tab === 'trends' && <TrendsTab onGoals={() => setTab('goals')} />}
        {tab === 'goals' && <GoalsTab onSaved={() => setTab('today')} />}
      </div>
    </div>
  );
};

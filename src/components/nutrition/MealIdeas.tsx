import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Heart, Search, SlidersHorizontal, Target, UtensilsCrossed } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { defaultMealForHour } from '../../utils/barcodeClient';
import { todayLocal } from '../../utils/nutritionMath';
import { DIET_OPTIONS } from '../../types/meals';
import type { DietTag, Meal, MealPreferences, MealRecommendation, MealRecommendationResponse } from '../../types/meals';
import { MEAL_LABELS, MEAL_TYPES } from '../../types/nutrition';
import type { MealType } from '../../types/nutrition';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, INPUT, MUTED, ProBadge, ProUpgradeSheet, Spinner, errMsg, fmt } from './ui';
import { MealCard } from './MealCard';
import { MealDetailSheet } from './MealDetailSheet';
import { MealPreferencesSheet } from './MealPreferencesSheet';
import { scaleMacros, slotFor } from './mealUtils';

type View = 'ideas' | 'browse' | 'favorites';
const VIEWS: Array<{ id: View; label: string }> = [
  { id: 'ideas', label: 'For you' },
  { id: 'browse', label: 'Browse' },
  { id: 'favorites', label: 'Favourites' },
];
const PAGE = 10;

interface Detail {
  meal: Meal;
  servings: number;
  slot: MealType;
}

/** Meal ideas: recommendations fitted to remaining calories/macros (free), a searchable catalogue and favourites. Pro adds pantry matching and longer idea lists. */
export const MealIdeas: React.FC<{ isPro: boolean; onGoals?: () => void }> = ({ isPro, onGoals }) => {
  const { notify, setConsumerTab } = useApp();
  const date = todayLocal();
  const [view, setView] = useState<View>('ideas');
  const [mealType, setMealType] = useState<MealType>(() => defaultMealForHour(new Date().getHours()));
  const [resp, setResp] = useState<MealRecommendationResponse | null>(null);
  const [items, setItems] = useState<MealRecommendation[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noMore, setNoMore] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [servMap, setServMap] = useState<Record<string, number>>({});
  const [favMap, setFavMap] = useState<Record<string, boolean>>({});
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefsVersion, setPrefsVersion] = useState(0);
  const [proLog, setProLog] = useState(false);

  // Meals saved as favourites earlier, so hearts are right in every view.
  useEffect(() => {
    let cancelled = false;
    apiRequest<{ meals: Meal[] }>('/api/meals/favorites')
      .then((r) => !cancelled && setFavMap((p) => ({ ...Object.fromEntries(r.meals.map((m) => [m.id, true])), ...p })))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const upgrade = () => setConsumerTab('pricing');
  const maxPer = isPro ? 8 : 3;

  const query = (mt: MealType, limit: number, exclude: string[]) =>
    `/api/meals/recommendations?mealType=${mt}&date=${date}&limit=${limit}${exclude.length ? `&exclude=${encodeURIComponent(exclude.slice(-60).join(','))}` : ''}`;

  // Load the first ideas whenever the slot (or the preferences) change.
  useEffect(() => {
    if (view !== 'ideas') return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNoMore(false);
    setExcluded([]);
    apiRequest<MealRecommendationResponse>(query(mealType, maxPer, []))
      .then((r) => {
        if (cancelled) return;
        setResp(r);
        setItems(r.recommendations);
        setServMap((p) => ({ ...p, ...Object.fromEntries(r.recommendations.map((x) => [x.meal.id, x.servings])) }));
        setFavMap((p) => ({ ...p, ...Object.fromEntries(r.recommendations.map((x) => [x.meal.id, x.isFavorite])) }));
      })
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load meal ideas.')))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, mealType, nonce, prefsVersion]);

  const absorb = (recs: MealRecommendation[]) => {
    setServMap((p) => ({ ...p, ...Object.fromEntries(recs.filter((x) => !(x.meal.id in p)).map((x) => [x.meal.id, x.servings])) }));
    setFavMap((p) => ({ ...p, ...Object.fromEntries(recs.map((x) => [x.meal.id, x.isFavorite])) }));
  };

  const shownIds = () => [...items.map((i) => i.meal.id), ...excluded];

  const more = async () => {
    setMoreBusy(true);
    try {
      const r = await apiRequest<MealRecommendationResponse>(query(mealType, maxPer, shownIds()));
      const have = new Set(items.map((i) => i.meal.id));
      const fresh = r.recommendations.filter((x) => !have.has(x.meal.id));
      if (!fresh.length) setNoMore(true);
      absorb(fresh);
      setItems((p) => [...p, ...fresh]);
    } catch (e) {
      notify(errMsg(e, 'Could not load more options.'), 'error');
    } finally {
      setMoreBusy(false);
    }
  };

  const replace = async (id: string) => {
    setReplacingId(id);
    try {
      const r = await apiRequest<MealRecommendationResponse>(query(mealType, 1, [...shownIds(), id]));
      const next = r.recommendations.find((x) => !items.some((i) => i.meal.id === x.meal.id));
      setExcluded((p) => [...p, id]);
      if (next) {
        absorb([next]);
        setItems((p) => p.map((x) => (x.meal.id === id ? next : x)));
      } else {
        setItems((p) => p.filter((x) => x.meal.id !== id));
        setNoMore(true);
        notify('No other ideas match for this meal right now.', 'info');
      }
    } catch (e) {
      notify(errMsg(e, 'Could not find another idea.'), 'error');
    } finally {
      setReplacingId(null);
    }
  };

  const setFavorite = async (id: string, on: boolean) => {
    setFavMap((p) => ({ ...p, [id]: on }));
    try {
      await apiRequest(`/api/meals/${encodeURIComponent(id)}/favorite`, { method: 'PUT', body: JSON.stringify({ favorite: on }) });
      notify(on ? 'Added to favourites' : 'Removed from favourites', 'success');
    } catch (e) {
      setFavMap((p) => ({ ...p, [id]: !on }));
      notify(errMsg(e, 'Could not update favourites.'), 'error');
    }
  };

  const logMeal = async (meal: Meal, slot: MealType, servings: number) => {
    setLoggingId(meal.id);
    try {
      await apiRequest(`/api/meals/${encodeURIComponent(meal.id)}/log`, { method: 'POST', body: JSON.stringify({ date, meal: slot, servings }) });
      notify(`${meal.name} logged to ${MEAL_LABELS[slot]}`, 'success');
      // Keep the allowance header honest without reshuffling the ideas.
      const m = scaleMacros(meal.perServing, servings);
      setResp((p) =>
        p && p.remaining
          ? { ...p, remaining: { ...p.remaining, kcal: Math.max(0, p.remaining.kcal - m.kcal), proteinG: Math.max(0, p.remaining.proteinG - m.proteinG), carbsG: Math.max(0, p.remaining.carbsG - m.carbsG), fatG: Math.max(0, p.remaining.fatG - m.fatG) } }
          : p
      );
      setDetail(null);
    } catch (e) {
      // Logging is free, but if the server still answers PRO_REQUIRED show a plain upgrade prompt instead of a raw error.
      if ((e as { status?: number; data?: { code?: string } }).status === 403 && (e as { data?: { code?: string } }).data?.code === 'PRO_REQUIRED') {
        setDetail(null);
        setProLog(true);
      } else notify(errMsg(e, 'Could not log this meal.'), 'error');
    } finally {
      setLoggingId(null);
    }
  };

  const servOf = (id: string, fallback = 1) => servMap[id] ?? fallback;
  const cardProps = (meal: Meal, preferred?: MealType | '') => {
    const slot = slotFor(meal, preferred);
    return {
      meal,
      slot,
      servings: servOf(meal.id),
      onServings: (n: number) => setServMap((p) => ({ ...p, [meal.id]: n })),
      favorite: favMap[meal.id] ?? false,
      onFavorite: () => void setFavorite(meal.id, !(favMap[meal.id] ?? false)),
      onOpen: () => setDetail({ meal, servings: servOf(meal.id), slot }),
      onLog: () => void logMeal(meal, slot, servOf(meal.id)),
      logging: loggingId === meal.id,
    };
  };

  const onPrefsSaved = (_p: MealPreferences) => {
    setPrefsOpen(false);
    setPrefsVersion((v) => v + 1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-black/5 dark:bg-white/5 p-1" role="radiogroup" aria-label="Meal ideas view">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={view === v.id}
              onClick={() => setView(v.id)}
              className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition ${view === v.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : MUTED}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setPrefsOpen(true)} className={BTN_GHOST}>
          <SlidersHorizontal className="h-4 w-4 text-[#B7F36B]" /> Preferences
        </button>
      </div>

      {view === 'ideas' && (
        <>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Meal type">
            {MEAL_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={mealType === t}
                onClick={() => setMealType(t)}
                className={`min-h-[44px] rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                  mealType === t ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12 hover:border-[#B7F36B]'
                }`}
              >
                {MEAL_LABELS[t]}
              </button>
            ))}
          </div>

          {resp && !loading && <AllowanceHeader resp={resp} mealType={mealType} onGoals={onGoals} onUpgrade={upgrade} isPro={isPro} maxPer={maxPer} />}

          {error ? (
            <ErrorState message={error} onRetry={() => setNonce((n) => n + 1)} />
          ) : loading ? (
            <Spinner label="Finding ideas…" />
          ) : items.length === 0 ? (
            <EmptyIdeas text="No ideas match your preferences for this meal. Loosen your allergen, diet or budget settings to see more." onPrefs={() => setPrefsOpen(true)} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {items.map((rec) => (
                <MealCard
                  key={rec.meal.id}
                  {...cardProps(rec.meal, mealType)}
                  reasons={rec.reasons}
                  pantryMatches={rec.pantryMatches}
                  onReplace={() => void replace(rec.meal.id)}
                  replacing={replacingId === rec.meal.id}
                />
              ))}
            </div>
          )}
          {!loading && !error && items.length > 0 && !noMore && (
            <button type="button" onClick={more} disabled={moreBusy} className={`${BTN_GHOST} w-full`}>
              {moreBusy ? 'Loading…' : 'See more options'}
            </button>
          )}
          {!loading && !error && items.length > 0 && noMore && <p className={`text-center text-xs ${MUTED}`}>That is everything that fits right now.</p>}
        </>
      )}

      {view === 'browse' && <BrowseView key={prefsVersion} cardProps={cardProps} onPrefs={() => setPrefsOpen(true)} />}
      {view === 'favorites' && <FavoritesView key={prefsVersion} favMap={favMap} cardProps={cardProps} onSeed={(ids) => setFavMap((p) => ({ ...Object.fromEntries(ids.map((i) => [i, true])), ...p }))} />}

      {detail && (
        <MealDetailSheet
          meal={detail.meal}
          servings={detail.servings}
          slot={detail.slot}
          favorite={favMap[detail.meal.id] ?? false}
          logging={loggingId === detail.meal.id}
          onFavorite={() => void setFavorite(detail.meal.id, !(favMap[detail.meal.id] ?? false))}
          onLog={(slot, servings) => void logMeal(detail.meal, slot, servings)}
          onClose={() => setDetail(null)}
        />
      )}
      {proLog && <ProUpgradeSheet feature="Log this meal" text="Logging this meal needs Pro on your account right now. Upgrade to log it in one tap." onClose={() => setProLog(false)} />}
      {prefsOpen && <MealPreferencesSheet isPro={isPro} onClose={() => setPrefsOpen(false)} onSaved={onPrefsSaved} />}
    </div>
  );
};

const EmptyIdeas: React.FC<{ text: string; onPrefs?: () => void }> = ({ text, onPrefs }) => (
  <div className={`${CARD} space-y-3 p-6 text-center`}>
    <UtensilsCrossed className="mx-auto h-6 w-6 text-[#B7F36B]" aria-hidden="true" />
    <p className={`text-sm ${MUTED}`}>{text}</p>
    {onPrefs && (
      <button type="button" onClick={onPrefs} className={BTN_GHOST}>
        <SlidersHorizontal className="h-4 w-4" /> Open preferences
      </button>
    )}
  </div>
);

const IdeaCount: React.FC<{ isPro: boolean; maxPer: number; pantry: boolean; onUpgrade: () => void }> = ({ isPro, maxPer, pantry, onUpgrade }) => (
  <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-3`}>
    {isPro ? (
      <p className={`text-xs ${MUTED}`}>
        Pro: up to {maxPer} ideas at a time{pantry ? ', matched to your pantry' : '. Add pantry items in Preferences to match ideas to what you have'}.
      </p>
    ) : (
      <>
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <ProBadge />
          <span className={MUTED}>
            Free shows {maxPer} ideas at a time. Pro shows up to 8 and matches ideas to your pantry.
          </span>
        </p>
        <button type="button" onClick={onUpgrade} className={BTN_GHOST}>
          Upgrade to Pro
        </button>
      </>
    )}
  </div>
);

const AllowanceHeader: React.FC<{ resp: MealRecommendationResponse; mealType: MealType; onGoals?: () => void; onUpgrade: () => void; isPro: boolean; maxPer: number }> = ({
  resp,
  mealType,
  onGoals,
  onUpgrade,
  isPro,
  maxPer,
}) => {
  const count = <IdeaCount isPro={isPro} maxPer={maxPer} pantry={resp.pantryMatching === true} onUpgrade={onUpgrade} />;
  if (!resp.remaining || !resp.remaining.hasGoals) {
    return (
      <div className="space-y-2">
        <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-4`}>
          <p className="flex items-start gap-2 text-sm">
            <Target className="mt-0.5 h-4 w-4 shrink-0 text-[#B7F36B]" aria-hidden="true" />
            <span>Set your calorie goals to get ideas that fit what you have left today.</span>
          </p>
          {onGoals && (
            <button type="button" onClick={onGoals} className={BTN_PRIMARY}>
              Set your goals
            </button>
          )}
        </div>
        {count}
      </div>
    );
  }
  const t = resp.slotTarget;
  return (
    <div className="space-y-2">
      <div className={`${CARD} p-4`}>
        <p className="text-sm font-semibold">
          Remaining today: <span className="font-mono-tabular">{fmt(resp.remaining.kcal)} kcal</span>, <span className="font-mono-tabular">{fmt(resp.remaining.proteinG)} g protein</span>
        </p>
        {t && (
          <p className={`mt-0.5 text-xs ${MUTED}`}>
            Aim for about <span className="font-mono-tabular">{fmt(t.kcal)} kcal</span> and <span className="font-mono-tabular">{fmt(t.proteinG)} g protein</span> at {mealType === 'snack' ? 'snack time' : mealType}.
          </p>
        )}
      </div>
      {count}
    </div>
  );
};

type CardProps = (meal: Meal, preferred?: MealType | '') => Omit<React.ComponentProps<typeof MealCard>, 'reasons' | 'pantryMatches' | 'onReplace' | 'replacing'>;

const BrowseView: React.FC<{ cardProps: CardProps; onPrefs: () => void }> = ({ cardProps, onPrefs }) => {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [type, setType] = useState<MealType | ''>('');
  const [diet, setDiet] = useState<DietTag | ''>('');
  const [cost, setCost] = useState<0 | 1 | 2 | 3>(0);
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setMeals(null);
    setLimit(PAGE);
    const params = new URLSearchParams();
    if (type) params.set('mealType', type);
    if (dq) params.set('q', dq);
    if (diet) params.set('diet', diet);
    if (cost) params.set('maxCost', String(cost));
    apiRequest<{ meals: Meal[] }>(`/api/meals?${params}`)
      .then((r) => !cancelled && setMeals(r.meals))
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load meals.')));
    return () => {
      cancelled = true;
    };
  }, [dq, type, diet, cost, nonce]);

  const sel = `${INPUT} !min-h-[44px]`;
  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929B94]" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search meals" placeholder="Search jollof, egusi, beans, eggs…" className={`${INPUT} pl-9`} />
      </div>
      <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3">
        <select aria-label="Meal type" value={type} onChange={(e) => setType(e.target.value as MealType | '')} className={sel}>
          <option value="" className="text-black">All meals</option>
          {MEAL_TYPES.map((t) => (
            <option key={t} value={t} className="text-black">{MEAL_LABELS[t]}</option>
          ))}
        </select>
        <select aria-label="Diet" value={diet} onChange={(e) => setDiet(e.target.value as DietTag | '')} className={sel}>
          <option value="" className="text-black">Any diet</option>
          {DIET_OPTIONS.map((d) => (
            <option key={d.id} value={d.id} className="text-black">{d.label}</option>
          ))}
        </select>
        <select aria-label="Budget" value={cost} onChange={(e) => setCost(Number(e.target.value) as 0 | 1 | 2 | 3)} className={sel}>
          <option value={0} className="text-black">Any budget</option>
          <option value={1} className="text-black">₦ Budget only</option>
          <option value={2} className="text-black">₦₦ Up to moderate</option>
          <option value={3} className="text-black">₦₦₦ Any price</option>
        </select>
      </div>
      {error ? (
        <ErrorState message={error} onRetry={() => setNonce((n) => n + 1)} />
      ) : meals === null ? (
        <Spinner label="Loading meals…" />
      ) : meals.length === 0 ? (
        <EmptyIdeas text="No meals match these filters. Meals with your saved allergens are hidden; check your preferences if you expected more." onPrefs={onPrefs} />
      ) : (
        <>
          <p className={`text-xs ${MUTED}`} role="status">
            {meals.length} meal{meals.length === 1 ? '' : 's'}
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            {meals.slice(0, limit).map((m) => (
              <MealCard key={m.id} {...cardProps(m, type)} />
            ))}
          </div>
          {meals.length > limit && (
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className={`${BTN_GHOST} w-full`}>
              Show more
            </button>
          )}
        </>
      )}
    </div>
  );
};

const FavoritesView: React.FC<{ cardProps: CardProps; favMap: Record<string, boolean>; onSeed: (ids: string[]) => void }> = ({ cardProps, favMap, onSeed }) => {
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const seed = useCallback(onSeed, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setMeals(null);
    apiRequest<{ meals: Meal[] }>('/api/meals/favorites')
      .then((r) => {
        if (cancelled) return;
        setMeals(r.meals);
        seed(r.meals.map((m) => m.id));
      })
      .catch((e) => !cancelled && setError(errMsg(e, 'Could not load favourites.')));
    return () => {
      cancelled = true;
    };
  }, [nonce, seed]);

  // Un-favourited meals drop out of the list; favourites made elsewhere in this session appear after reopening the tab.
  const visible = useMemo(() => (meals ?? []).filter((m) => favMap[m.id] !== false), [meals, favMap]);

  if (error) return <ErrorState message={error} onRetry={() => setNonce((n) => n + 1)} />;
  if (meals === null) return <Spinner label="Loading favourites…" />;
  if (visible.length === 0)
    return (
      <div className={`${CARD} space-y-2 p-6 text-center`}>
        <Heart className="mx-auto h-6 w-6 text-[#B7F36B]" aria-hidden="true" />
        <p className="font-display text-lg font-bold">No favourites yet</p>
        <p className={`text-sm ${MUTED}`}>Tap the heart on any meal idea to keep it here.</p>
      </div>
    );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {visible.map((m) => (
        <MealCard key={m.id} {...cardProps(m)} />
      ))}
    </div>
  );
};


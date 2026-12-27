import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { api, errorMessage } from '@/lib/api';
import { isProRequired } from '@/components/nutritionLocked';
import {
  Button, Chip, ChipRow, EmptyState, ErrorBanner, Field, Header, IconButton, Loading, Screen, Segmented, Text, success,
} from '@/components/ui';
import { dayLabel } from '@/components/nutritionUi';
import { MealCard, type MealCardProps } from '@/components/nutrition/mealUi';
import { AllowanceHeader } from '@/components/nutrition/mealUi';
import { mealStore } from '@/components/nutrition/mealStore';
import { browsePath, recommendationPath, scaleMacros, slotFor, subtractLogged } from '@shared/utils/mealClient.ts';
import { defaultMealForHour } from '@shared/utils/barcodeClient.ts';
import { todayLocal } from '@shared/utils/nutritionMath';
import { DIET_OPTIONS } from '@shared/types/meals';
import type { DietTag, Meal, MealRecommendation, MealRecommendationResponse } from '@shared/types/meals';
import { MEAL_LABELS, MEAL_TYPES } from '@shared/types/nutrition';
import type { MealType } from '@shared/types/nutrition';

type View_ = 'ideas' | 'browse' | 'favourites';
const PAGE = 10;

export default function MealsScreen() {
  const { user, notify } = useApp();
  const isPro = user?.planTier === 'pro';
  const params = useLocalSearchParams<{ date?: string }>();
  const date = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayLocal();

  const [view, setView] = useState<View_>('ideas');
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
  const [prefsSeen, setPrefsSeen] = useState(mealStore.prefsVersion());
  const logCursor = useRef(mealStore.logCount());
  const reqId = useRef(0);

  // Hearts for meals favourited earlier.
  useEffect(() => {
    let cancelled = false;
    api<{ meals: Meal[] }>('/api/meals/favorites')
      .then((r) => { if (!cancelled) setFavMap((p) => ({ ...Object.fromEntries(r.meals.map((m) => [m.id, true])), ...p })); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  // Back from the detail or preferences screen: pick up favourites, saved preferences and meals logged there.
  useFocusEffect(useCallback(() => {
    setFavMap((p) => ({ ...p, ...mealStore.favourites() }));
    const v = mealStore.prefsVersion();
    setPrefsSeen((s) => (s === v ? s : v));
    const fresh = mealStore.logsSince(logCursor.current);
    logCursor.current = mealStore.logCount();
    if (fresh.length) {
      setResp((p) => {
        if (!p?.remaining) return p;
        let remaining = p.remaining;
        for (const e of fresh) remaining = subtractLogged(remaining, e.macros);
        return { ...p, remaining };
      });
    }
  }, []));

  const absorb = (recs: MealRecommendation[]) => {
    setServMap((p) => ({ ...p, ...Object.fromEntries(recs.filter((x) => !(x.meal.id in p)).map((x) => [x.meal.id, x.servings])) }));
    setFavMap((p) => ({ ...p, ...Object.fromEntries(recs.map((x) => [x.meal.id, x.isFavorite])), ...mealStore.favourites() }));
  };

  // First ideas for the slot (and again when preferences change or the person retries).
  useEffect(() => {
    if (view !== 'ideas') return;
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    setNoMore(false);
    setExcluded([]);
    api<MealRecommendationResponse>(recommendationPath({ mealType, date, limit: 3, exclude: [] }))
      .then((r) => {
        if (id !== reqId.current) return;
        setResp(r);
        setItems(r.recommendations);
        absorb(r.recommendations);
      })
      .catch((e) => { if (id === reqId.current) setError(errorMessage(e, 'Could not load meal ideas.')); })
      .finally(() => { if (id === reqId.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, mealType, date, nonce, prefsSeen]);

  const shownIds = () => [...items.map((i) => i.meal.id), ...excluded];

  const more = async () => {
    setMoreBusy(true);
    try {
      const r = await api<MealRecommendationResponse>(recommendationPath({ mealType, date, limit: isPro ? 8 : 3, exclude: shownIds() }));
      const have = new Set(items.map((i) => i.meal.id));
      const fresh = r.recommendations.filter((x) => !have.has(x.meal.id));
      if (!fresh.length) setNoMore(true);
      absorb(fresh);
      setItems((p) => [...p, ...fresh]);
    } catch (e) {
      notify(errorMessage(e, 'Could not load more options.'), 'error');
    } finally {
      setMoreBusy(false);
    }
  };

  const replace = async (id: string) => {
    setReplacingId(id);
    try {
      const r = await api<MealRecommendationResponse>(recommendationPath({ mealType, date, limit: 1, exclude: [...shownIds(), id] }));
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
      notify(errorMessage(e, 'Could not find another idea.'), 'error');
    } finally {
      setReplacingId(null);
    }
  };

  const setFavourite = async (id: string, on: boolean) => {
    setFavMap((p) => ({ ...p, [id]: on }));
    mealStore.setFavourite(id, on);
    try {
      await api(`/api/meals/${encodeURIComponent(id)}/favorite`, { method: 'PUT', body: { favorite: on } });
      notify(on ? 'Added to favourites' : 'Removed from favourites', 'success');
    } catch (e) {
      setFavMap((p) => ({ ...p, [id]: !on }));
      mealStore.setFavourite(id, !on);
      notify(errorMessage(e, 'Could not update favourites.'), 'error');
    }
  };

  const logMeal = async (meal: Meal, slot: MealType, servings: number) => {
    setLoggingId(meal.id);
    try {
      await api(`/api/meals/${encodeURIComponent(meal.id)}/log`, { method: 'POST', body: { date, meal: slot, servings } });
      success();
      notify(`${meal.name} logged to ${MEAL_LABELS[slot]}`, 'success');
      const m = scaleMacros(meal.perServing, servings);
      mealStore.pushLog({ name: meal.name, macros: m, items: meal.ingredients.length });
      logCursor.current = mealStore.logCount();
      setResp((p) => (p?.remaining ? { ...p, remaining: subtractLogged(p.remaining, m) } : p));
    } catch (e) {
      notify(isProRequired(e) ? 'Logging meals is part of REPWISE Pro.' : errorMessage(e, 'Could not log this meal.'), 'error');
    } finally {
      setLoggingId(null);
    }
  };

  const servOf = (id: string) => servMap[id] ?? 1;
  const cardProps = (meal: Meal, preferred?: MealType | ''): MealCardProps => {
    const slot = slotFor(meal, preferred);
    return {
      meal,
      slot,
      isPro,
      servings: servOf(meal.id),
      onServings: (n) => setServMap((p) => ({ ...p, [meal.id]: n })),
      favourite: favMap[meal.id] ?? false,
      onFavourite: () => void setFavourite(meal.id, !(favMap[meal.id] ?? false)),
      onOpen: () => router.push({ pathname: '/nutrition/meal/[id]', params: { id: meal.id, servings: String(servOf(meal.id)), slot, date } }),
      onLog: () => void logMeal(meal, slot, servOf(meal.id)),
      logging: loggingId === meal.id,
    };
  };

  const refresh = async () => { setNonce((n) => n + 1); };

  return (
    <Screen
      edges={['top', 'bottom']}
      onRefresh={view === 'ideas' ? refresh : undefined}
    >
      <Header
        title="Meal ideas"
        subtitle={`For ${dayLabel(date).toLowerCase()}`}
        onBack={() => router.back()}
        right={<IconButton name="options-outline" label="Meal preferences" onPress={() => router.push('/nutrition/meal-preferences')} />}
      />
      <Segmented
        options={[{ value: 'ideas', label: 'For you' }, { value: 'browse', label: 'Browse' }, { value: 'favourites', label: 'Favourites' }]}
        value={view}
        onChange={(v) => setView(v as View_)}
      />

      {view === 'ideas' ? (
        <>
          <ChipRow>
            {MEAL_TYPES.map((tp) => <Chip key={tp} label={MEAL_LABELS[tp]} selected={mealType === tp} onPress={() => setMealType(tp)} />)}
          </ChipRow>
          {resp && !loading ? <AllowanceHeader resp={resp} /> : null}
          <ErrorBanner message={error} onRetry={() => setNonce((n) => n + 1)} />
          {loading ? (
            <View style={{ height: 220 }}><Loading label="Finding ideas…" /></View>
          ) : !error && items.length === 0 ? (
            <EmptyState
              icon="restaurant-outline"
              title="No ideas for this meal"
              body="Nothing matches your preferences for this meal. Loosen your allergen, diet or budget settings to see more."
              action={{ label: 'Open preferences', onPress: () => router.push('/nutrition/meal-preferences') }}
            />
          ) : (
            items.map((rec) => (
              <MealCard
                key={rec.meal.id}
                {...cardProps(rec.meal, mealType)}
                reasons={rec.reasons}
                pantryMatches={rec.pantryMatches}
                onReplace={() => void replace(rec.meal.id)}
                replacing={replacingId === rec.meal.id}
              />
            ))
          )}
          {!loading && !error && items.length > 0 && !noMore ? (
            <Button title="See more options" variant="secondary" onPress={() => void more()} loading={moreBusy} />
          ) : null}
          {!loading && !error && items.length > 0 && noMore ? (
            <Text v="small" tone="muted" style={{ textAlign: 'center' }}>That is everything that fits right now.</Text>
          ) : null}
        </>
      ) : null}

      {view === 'browse' ? <BrowseView cardProps={cardProps} prefsSeen={prefsSeen} /> : null}
      {view === 'favourites' ? <FavouritesView cardProps={cardProps} favMap={favMap} prefsSeen={prefsSeen} onSeed={(ids) => setFavMap((p) => ({ ...Object.fromEntries(ids.map((i) => [i, true])), ...p }))} /> : null}
    </Screen>
  );
}

type CardPropsFn = (meal: Meal, preferred?: MealType | '') => MealCardProps;

const BrowseView: React.FC<{ cardProps: CardPropsFn; prefsSeen: number }> = ({ cardProps, prefsSeen }) => {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [type, setType] = useState<MealType | ''>('');
  const [diet, setDiet] = useState<DietTag | ''>('');
  const [cost, setCost] = useState('0');
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [nonce, setNonce] = useState(0);
  const reqId = useRef(0);

  useEffect(() => {
    const h = setTimeout(() => setDq(q.trim()), 250);
    return () => clearTimeout(h);
  }, [q]);

  useEffect(() => {
    const id = ++reqId.current;
    setError(null);
    setMeals(null);
    setLimit(PAGE);
    api<{ meals: Meal[] }>(browsePath({ mealType: type, q: dq, diet, maxCost: Number(cost) }))
      .then((r) => { if (id === reqId.current) setMeals(r.meals); })
      .catch((e) => { if (id === reqId.current) setError(errorMessage(e, 'Could not load meals.')); });
  }, [dq, type, diet, cost, nonce, prefsSeen]);

  return (
    <>
      <Field
        value={q}
        onChangeText={setQ}
        placeholder="Search jollof, egusi, beans, eggs…"
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel="Search meals"
      />
      <ChipRow>
        <Chip label="All meals" selected={type === ''} onPress={() => setType('')} />
        {MEAL_TYPES.map((tp) => <Chip key={tp} label={MEAL_LABELS[tp]} selected={type === tp} onPress={() => setType(tp)} />)}
      </ChipRow>
      <ChipRow>
        <Chip label="Any diet" selected={diet === ''} onPress={() => setDiet('')} />
        {DIET_OPTIONS.map((d) => <Chip key={d.id} label={d.label} selected={diet === d.id} onPress={() => setDiet(d.id)} />)}
      </ChipRow>
      <Segmented
        options={[{ value: '0', label: 'Any budget' }, { value: '1', label: '₦' }, { value: '2', label: '₦₦' }, { value: '3', label: '₦₦₦' }]}
        value={cost}
        onChange={setCost}
      />
      <ErrorBanner message={error} onRetry={() => setNonce((n) => n + 1)} />
      {meals === null && !error ? (
        <View style={{ height: 180 }}><Loading label="Loading meals…" /></View>
      ) : meals && meals.length === 0 ? (
        <EmptyState
          icon="search-outline"
          title="No meals match"
          body="Meals with your saved allergens are hidden. Check your preferences if you expected more."
          action={{ label: 'Open preferences', onPress: () => router.push('/nutrition/meal-preferences') }}
        />
      ) : meals ? (
        <>
          <Text v="caption" tone="muted" accessibilityLiveRegion="polite">{meals.length} meal{meals.length === 1 ? '' : 's'}</Text>
          {meals.slice(0, limit).map((m) => <MealCard key={m.id} {...cardProps(m, type)} />)}
          {meals.length > limit ? <Button title="Show more" variant="secondary" onPress={() => setLimit((l) => l + PAGE)} /> : null}
        </>
      ) : null}
    </>
  );
};

const FavouritesView: React.FC<{ cardProps: CardPropsFn; favMap: Record<string, boolean>; prefsSeen: number; onSeed: (ids: string[]) => void }> = ({ cardProps, favMap, prefsSeen, onSeed }) => {
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const seed = useRef(onSeed);
  seed.current = onSeed;

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setMeals(null);
    api<{ meals: Meal[] }>('/api/meals/favorites')
      .then((r) => { if (!cancelled) { setMeals(r.meals); seed.current(r.meals.map((m) => m.id)); } })
      .catch((e) => { if (!cancelled) setError(errorMessage(e, 'Could not load favourites.')); });
    return () => { cancelled = true; };
  }, [nonce, prefsSeen]);

  // Meals un-favourited here drop out; ones favourited elsewhere appear after reopening the tab.
  const visible = useMemo(() => (meals ?? []).filter((m) => favMap[m.id] !== false), [meals, favMap]);

  return (
    <>
      <ErrorBanner message={error} onRetry={() => setNonce((n) => n + 1)} />
      {meals === null && !error ? (
        <View style={{ height: 180 }}><Loading label="Loading favourites…" /></View>
      ) : meals && visible.length === 0 ? (
        <EmptyState icon="heart-outline" title="No favourites yet" body="Tap the heart on any meal idea to keep it here." />
      ) : (
        visible.map((m) => <MealCard key={m.id} {...cardProps(m)} />)
      )}
    </>
  );
};

import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { api, errorMessage } from '@/lib/api';
import { fonts, radius, useTheme } from '@/theme';
import { isProRequired } from '@/components/nutritionLocked';
import { Button, Card, Chip, ChipRow, Divider, ErrorBanner, Header, Icon, Loading, Screen, Text, success } from '@/components/ui';
import { PortionPreview, StepStepper, dayLabel } from '@/components/nutritionUi';
import { ALLERGEN_LABELS, FavouriteButton, MealBadges, MealMeta, MealTile } from '@/components/nutrition/mealUi';
import { mealStore } from '@/components/nutrition/mealStore';
import { scaleMacros, slotFor } from '@shared/utils/mealClient.ts';
import { todayLocal } from '@shared/utils/nutritionMath';
import { MEAL_LABELS, MEAL_TYPES } from '@shared/types/nutrition';
import type { MealType } from '@shared/types/nutrition';
import type { Meal } from '@shared/types/meals';

const isMeal = (m: unknown): m is MealType => typeof m === 'string' && (MEAL_TYPES as string[]).includes(m);

export default function MealDetailScreen() {
  const t = useTheme();
  const { user, notify } = useApp();
  const isPro = user?.planTier === 'pro';
  const params = useLocalSearchParams<{ id?: string; servings?: string; slot?: string; date?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const date = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayLocal();
  const startServings = Math.min(4, Math.max(0.5, Math.round((Number(params.servings) || 1) * 2) / 2));

  const [meal, setMeal] = useState<Meal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [favourite, setFavourite] = useState(false);
  const [servings, setServings] = useState(startServings);
  const [target, setTarget] = useState<MealType | null>(isMeal(params.slot) ? params.slot : null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setMeal(null);
    Promise.all([
      api<{ meal: Meal }>(`/api/meals/${encodeURIComponent(id)}`),
      api<{ meals: Meal[] }>('/api/meals/favorites').catch(() => null),
    ])
      .then(([m, f]) => {
        if (cancelled) return;
        setMeal(m.meal);
        const stored = mealStore.favourites()[id];
        setFavourite(stored ?? (f ? f.meals.some((x) => x.id === id) : false));
      })
      .catch((e) => { if (!cancelled) setError(errorMessage(e, 'Could not load this meal.')); });
    return () => { cancelled = true; };
  }, [id, nonce]);

  const slot: MealType = meal ? slotFor(meal, target ?? '') : target ?? 'lunch';
  const m = meal ? scaleMacros(meal.perServing, servings) : null;

  const toggleFavourite = async () => {
    if (!meal) return;
    const on = !favourite;
    setFavourite(on);
    mealStore.setFavourite(meal.id, on);
    try {
      await api(`/api/meals/${encodeURIComponent(meal.id)}/favorite`, { method: 'PUT', body: { favorite: on } });
      notify(on ? 'Added to favourites' : 'Removed from favourites', 'success');
    } catch (e) {
      setFavourite(!on);
      mealStore.setFavourite(meal.id, !on);
      notify(errorMessage(e, 'Could not update favourites.'), 'error');
    }
  };

  const log = async () => {
    if (!meal || !m) return;
    setBusy(true);
    try {
      await api(`/api/meals/${encodeURIComponent(meal.id)}/log`, { method: 'POST', body: { date, meal: slot, servings } });
      success();
      mealStore.pushLog({ name: meal.name, macros: m, items: meal.ingredients.length });
      notify(`${meal.name} logged to ${MEAL_LABELS[slot]}`, 'success');
      router.back();
    } catch (e) {
      notify(isProRequired(e) ? 'Logging meals is part of REPWISE Pro.' : errorMessage(e, 'Could not log this meal.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      edges={['top', 'bottom']}
      footer={meal ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.surface }}>
          {isPro ? (
            <Button title={`Log to ${MEAL_LABELS[slot]} · ${dayLabel(date)}`} icon="add" onPress={log} loading={busy} />
          ) : (
            <Button title="Upgrade to Pro to log meals" icon="lock-closed-outline" variant="secondary" onPress={() => router.push('/subscription')} />
          )}
        </View>
      ) : null}
    >
      <Header title={meal?.name ?? 'Meal'} onBack={() => router.back()} right={meal ? <FavouriteButton on={favourite} name={meal.name} onPress={() => void toggleFavourite()} /> : null} />
      <ErrorBanner message={error} onRetry={() => setNonce((n) => n + 1)} />
      {!meal && !error ? <View style={{ height: 260 }}><Loading label="Loading recipe…" /></View> : null}

      {meal && m ? (
        <>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <MealTile size={64} />
            <View style={{ flex: 1, gap: 8 }}>
              <Text v="small" tone="muted">{meal.summary}</Text>
              <MealMeta meal={meal} />
            </View>
          </View>
          <MealBadges meal={meal} />

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text v="bodyStrong">Servings</Text>
                <Text v="caption" tone="muted">{meal.servingLabel} each</Text>
              </View>
              <StepStepper value={servings} onChange={setServings} step={0.5} min={0.5} max={4} label="servings" unit="servings" />
            </View>
            {isPro ? (
              <>
                <Text v="caption" tone="soft">Log to</Text>
                <ChipRow wrap>
                  {MEAL_TYPES.map((tp) => <Chip key={tp} label={MEAL_LABELS[tp]} selected={slot === tp} onPress={() => setTarget(tp)} />)}
                </ChipRow>
              </>
            ) : null}
            <PortionPreview macros={m} />
            <Text v="caption" tone="muted">
              Estimate: calculated from typical recipes; portion, oil and meat change the numbers.{meal.estimateNote ? ` ${meal.estimateNote}` : ''}
            </Text>
          </Card>

          <Card>
            <Text v="heading" accessibilityRole="header">
              Ingredients <Text v="small" tone="muted">for {servings} serving{servings === 1 ? '' : 's'}</Text>
            </Text>
            {meal.ingredients.map((i, idx) => (
              <React.Fragment key={`${i.foodId}-${i.name}`}>
                {idx > 0 ? <Divider /> : null}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 }}>
                  <View style={{ flex: 1 }}>
                    <Text v="body">{i.name}</Text>
                    <Text v="caption" tone="muted">{servings === 1 ? i.amount : `per serving: ${i.amount}`}</Text>
                  </View>
                  <Text style={{ fontFamily: fonts.mono, fontSize: 14 }}>{Math.round(i.grams * servings).toLocaleString()} g</Text>
                </View>
              </React.Fragment>
            ))}
          </Card>

          <Card>
            <Text v="heading" accessibilityRole="header">Preparation</Text>
            {meal.steps.map((s, idx) => (
              <View key={idx} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }} accessible accessibilityLabel={`Step ${idx + 1}: ${s}`}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                  <Text style={{ fontFamily: fonts.mono, fontSize: 13, color: t.onAccent }}>{idx + 1}</Text>
                </View>
                <Text v="body" style={{ flex: 1 }}>{s}</Text>
              </View>
            ))}
          </Card>

          <View style={{ gap: 6, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceAlt }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="warning-outline" size={18} color={t.danger} />
              <Text v="bodyStrong" accessibilityRole="header">Allergens</Text>
            </View>
            <Text v="small">
              {meal.allergens.length ? `Contains: ${meal.allergens.map((a) => ALLERGEN_LABELS[a] ?? a).join(', ')}.` : 'No common allergens are tagged for this recipe.'}
            </Text>
            <Text v="small" tone="muted">Check ingredients and labels: tags are a guide, not a guarantee.</Text>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

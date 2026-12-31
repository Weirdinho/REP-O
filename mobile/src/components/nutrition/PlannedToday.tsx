import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button, Card, Text, success } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fmtNum } from '@/components/nutritionUi';
import { todayLocal } from '@shared/utils/nutritionMath';
import type { MealPlanResponse, PlannedMeal } from '@shared/utils/mealPlan';
import { MEAL_LABELS, type FoodEntry, type Macros } from '@shared/types/nutrition';

/** On the diary: what was planned for today and is not eaten yet. */
export const PlannedToday: React.FC<{ onLogged: (r: { entries: FoodEntry[]; totals: Macros }) => void }> = ({ onLogged }) => {
  const { notify } = useApp();
  const [items, setItems] = useState<PlannedMeal[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let gone = false;
    api<MealPlanResponse>('/api/nutrition/plan').then((r) => { if (!gone) setItems(r.days.find((d) => d.date === todayLocal())?.meals.filter((m) => !m.loggedAt) ?? []); }).catch(() => undefined);
    return () => { gone = true; };
  }, []));
  if (!items.length) return null;
  const eat = async (m: PlannedMeal) => {
    setBusy(m.id);
    try {
      const r = await api<{ diary: { entries: FoodEntry[]; totals: Macros } }>(`/api/nutrition/plan/${m.id}/log`, { method: 'POST' });
      onLogged(r.diary); setItems((p) => p.filter((x) => x.id !== m.id)); success(); notify(`${m.name} added to ${MEAL_LABELS[m.meal]}`, 'success');
    } catch (e) { notify(errorMessage(e, 'Could not add this meal.'), 'error'); } finally { setBusy(null); }
  };
  return (
    <Card>
      <Text v="heading">Planned for today</Text>
      {items.map((m) => (
        <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}><Text v="bodyStrong">{m.name}</Text><Text v="small" tone="muted">{MEAL_LABELS[m.meal]} · {fmtNum(m.kcal)} kcal</Text></View>
          <Button title="I ate this" small variant="secondary" loading={busy === m.id} disabled={busy !== null} onPress={() => void eat(m)} />
        </View>
      ))}
    </Card>
  );
};

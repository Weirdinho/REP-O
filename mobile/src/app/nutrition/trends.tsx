import { wtDelta } from '@shared/utils/units';
import { lastAnswer } from '@shared/utils/answers';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { fonts, useTheme } from '@/theme';
import { Button, Card, EmptyState, ErrorBanner, Header, Icon, Screen, Segmented, Stat, Text, SkeletonChart } from '@/components/ui';
import { CaloriesChart, MACRO_COLORS } from '@/components/NutritionCharts';
import { fmtNum, shortDay } from '@/components/nutritionUi';
import { todayLocal } from '@shared/utils/nutritionMath';
import type { NutritionSummary } from '@shared/types/nutrition';
import { useProLock } from '@/components/nutritionLocked';

export default function TrendsScreen() {
  const lock = useProLock();
  const t = useTheme();
  const [days, setDays] = useState('7');
  const [data, setData] = useState<NutritionSummary | null>(() => lastAnswer(`/api/nutrition/summary?days=7&end=${todayLocal()}`));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (d: string, quiet = false) => {
    if (!quiet) { setLoading(true); setData(lastAnswer(`/api/nutrition/summary?days=${d}&end=${todayLocal()}`)); }
    try {
      setData(await api<NutritionSummary>(`/api/nutrition/summary?days=${d}&end=${todayLocal()}`));
      setError(null);
    } catch (err) {
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(days); }, [days, load]);

  const points = useMemo(
    () => (data?.days ?? []).map((d) => ({ label: shortDay(d.date), kcal: d.kcal, weightKg: d.weightKg, logged: d.entryCount > 0 })),
    [data],
  );
  const hasWeight = points.filter((p) => typeof p.weightKg === 'number').length > 1;
  const goals = data?.goals ?? null;
  const avg = data?.averages;

  return (
    <Screen edges={['top', 'bottom']} onRefresh={() => load(days, true)}>
      <Header title="Trends" subtitle="How your eating lines up with your goals" onBack={() => router.back()} />
      <Segmented options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} value={days} onChange={setDays} />
      <ErrorBanner message={error} onRetry={() => load(days)} />

      {loading && !data ? (
        <View style={{ gap: 16 }}><SkeletonChart label="Loading your trends" /><SkeletonChart label="Loading your trends" /></View>
      ) : data && avg ? (
        avg.loggedDays === 0 ? (
          <EmptyState icon="nutrition-outline" title="No food logged in this period" body="Log meals for a few days and your trends will show up here." action={{ label: 'Log food', onPress: () => router.replace('/nutrition') }} />
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Stat label="Logged" value={`${avg.loggedDays}/${data.days.length}`} sub="days" />
              <Stat label="Avg kcal" value={fmtNum(avg.kcal)} sub={goals ? `goal ${fmtNum(goals.calorieTarget)}` : 'per logged day'} />
            </View>

            <Card>
              <Text v="heading">Daily calories</Text>
              <CaloriesChart data={points} target={goals?.calorieTarget} />
              <Text v="caption" tone="muted">Red bars are more than 10% over your goal.</Text>
            </Card>

            <Card>
              <Text v="heading">Calories vs weight</Text>
              {hasWeight ? (
                <>
                  <CaloriesChart data={points} target={goals?.calorieTarget} showWeight />
                  <View style={{ flexDirection: 'row', gap: 14 }}>
                    <Text v="caption" tone="muted">▮ Calories</Text>
                    <Text v="caption" style={{ color: '#7CC4FF' }}>● Weight</Text>
                  </View>
                </>
              ) : (
                <Text v="small" tone="muted">Log your weight in Progress (two or more weigh-ins in this period) to compare it with your calories.</Text>
              )}
              {data.weightChangeKg !== null ? (
                <Text v="bodyStrong">Weight change: {wtDelta(Math.round(data.weightChangeKg * 10) / 10)}</Text>
              ) : null}
            </Card>

            <Card>
              <Text v="heading">Average macros</Text>
              <View style={{ flexDirection: 'row' }}>
                {([['Protein', avg.proteinG, goals?.proteinG, MACRO_COLORS.protein], ['Carbs', avg.carbsG, goals?.carbsG, MACRO_COLORS.carbs], ['Fat', avg.fatG, goals?.fatG, MACRO_COLORS.fat]] as const).map(([l, v, g, c]) => (
                  <View key={l} style={{ flex: 1, gap: 2 }}>
                    <Text v="label" style={{ color: c }}>{l}</Text>
                    <Text style={{ fontFamily: fonts.mono, fontSize: 20 }}>{Math.round(v)} g</Text>
                    {g ? <Text v="caption" tone="muted">goal {Math.round(g)} g</Text> : null}
                  </View>
                ))}
              </View>
            </Card>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Stat label="Workouts" value={String(data.workoutsInRange)} sub="in this period" />
              <Stat label="Weight Δ" value={data.weightChangeKg === null ? '—' : wtDelta(Math.round(data.weightChangeKg * 10) / 10)} sub="in this period" />
            </View>

            {data.insights.map((i, idx) => (
              <Card key={idx} alt style={{ borderColor: i.tone === 'good' ? t.accent : i.tone === 'warning' ? t.danger : t.border }}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                  <Icon name={i.tone === 'good' ? 'checkmark-circle' : i.tone === 'warning' ? 'alert-circle' : 'information-circle'} size={22} color={i.tone === 'warning' ? t.danger : t.accentText} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text v="bodyStrong">{i.title}</Text>
                    <Text v="small" tone="soft">{i.body}</Text>
                  </View>
                </View>
              </Card>
            ))}
          </>
        )
      ) : null}

      {!goals && data ? <Button title="Set your goals" variant="secondary" onPress={() => router.push('/nutrition/goals')} /> : null}
    </Screen>
  );
}

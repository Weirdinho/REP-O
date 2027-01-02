import { fromW, height as heightText, heightHint, heightInput, lUnit, parseHeight, toW, wUnit, wt } from '@shared/utils/units';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { api, errorMessage } from '@/lib/api';
import { fonts } from '@/theme';
import { Button, Card, Chip, ChipRow, ErrorBanner, Field, Header, Screen, Segmented, Text, success, SkeletonCards } from '@/components/ui';
import { fmtNum } from '@/components/nutritionUi';
import { ACTIVITY_LABELS, OBJECTIVE_LABELS, calculateTargets, macroCalories } from '@shared/utils/nutritionMath';
import type { ActivityLevel, NutritionGoals, NutritionObjective, Sex } from '@shared/types/nutrition';
import { AdaptiveCard } from '@/components/nutrition/AdaptiveCard';
import { useProLock } from '@/components/nutritionLocked';

const num = (s: string) => Number(s.replace(',', '.'));

export default function GoalsScreen() {
  const lock = useProLock();
  const { notify } = useApp();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [existing, setExisting] = useState<NutritionGoals | null>(null);
  const [sex, setSex] = useState<Sex>('male');
  const [age, setAge] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [activity, setActivity] = useState<ActivityLevel>('moderate');
  const [objective, setObjective] = useState<NutritionObjective>('maintain');
  const [manual, setManual] = useState(false);
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ver, setVer] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ goals: NutritionGoals | null; suggestion: Partial<{ sex: Sex; age: number; heightCm: number; weightKg: number }> }>('/api/nutrition/goals');
      const g = res.goals;
      const s = res.suggestion ?? {};
      setExisting(g);
      setSex(g?.sex ?? s.sex ?? 'male');
      setAge(String(g?.age ?? s.age ?? ''));
      setHeight(g?.heightCm ?? s.heightCm ? heightInput((g?.heightCm ?? s.heightCm)!) : '');
      setWeight(g?.weightKg ?? s.weightKg ? String(toW((g?.weightKg ?? s.weightKg)!)) : '');
      if (g) {
        setActivity(g.activity);
        setObjective(g.objective);
        setManual(g.manual);
        setKcal(String(g.calorieTarget)); setProtein(String(g.proteinG)); setCarbs(String(g.carbsG)); setFat(String(g.fatG));
      }
      setLoadError(null);
    } catch (err) {
      if (lock(err)) return;
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const a = num(age), h = Math.round(parseHeight(height) * 10) / 10, w = fromW(num(weight));
  const bodyOk = a >= 13 && a <= 100 && h >= 100 && h <= 250 && w >= 30 && w <= 300;
  const calc = useMemo(() => (bodyOk ? calculateTargets({ sex, age: a, heightCm: h, weightKg: w, activity, objective }) : null), [bodyOk, sex, a, h, w, activity, objective]);

  const startManual = () => {
    if (calc && !manual) {
      setKcal(String(calc.calorieTarget)); setProtein(String(calc.proteinG)); setCarbs(String(calc.carbsG)); setFat(String(calc.fatG));
    }
    setManual(!manual);
  };

  const mk = num(kcal), mp = num(protein), mc = num(carbs), mf = num(fat);
  const macroKcal = [mp, mc, mf].every(Number.isFinite) ? Math.round(macroCalories({ proteinG: mp, carbsG: mc, fatG: mf })) : 0;

  const save = async () => {
    if (!bodyOk) return setError(`Check your details: age 13–100, height ${heightText(100)} to ${heightText(250)}, weight ${wt(30)} to ${wt(300)}.`);
    const body: Record<string, unknown> = { sex, age: a, heightCm: h, weightKg: w, activity, objective };
    if (manual) {
      if (!(mk >= 800 && mk <= 8000)) return setError('Calories must be between 800 and 8000.');
      if (![mp, mc, mf].every((n) => Number.isFinite(n) && n >= 0 && n <= 1000)) return setError('Protein, carbs and fat must be 0–1000 g.');
      body.manual = { calorieTarget: Math.round(mk), proteinG: Math.round(mp), carbsG: Math.round(mc), fatG: Math.round(mf) };
    }
    setSaving(true);
    setError(null);
    try {
      await api<{ goals: NutritionGoals }>('/api/nutrition/goals', { method: 'PUT', body });
      success();
      notify('Goals saved', 'success');
      router.back();
    } catch (err) {
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Screen><SkeletonCards cards={2} lines={6} label="Loading your goals" /></Screen>;

  return (
    <Screen keyboard edges={['top', 'bottom']} onRefresh={load}>
      <Header title={existing ? 'Edit goals' : 'Set your goals'} subtitle="Estimates use the Mifflin–St Jeor formula" onBack={() => router.back()} />
      <ErrorBanner message={loadError} onRetry={load} />
      {existing ? <AdaptiveCard refreshKey={ver} onChanged={() => { setVer((v) => v + 1); void load(); }} /> : null}

      <Card>
        <Text v="heading">About you</Text>
        <Segmented options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} value={sex} onChange={(v) => setSex(v as Sex)} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="Age" value={age} onChangeText={setAge} keyboardType="number-pad" maxLength={3} /></View>
          <View style={{ flex: 1 }}><Field label={`Height (${lUnit() === 'in' ? 'ft, in' : 'cm'})`} value={height} onChangeText={setHeight} keyboardType={lUnit() === 'in' ? 'default' : 'decimal-pad'} placeholder={heightHint() || undefined} /></View>
          <View style={{ flex: 1 }}><Field label={`Weight (${wUnit()})`} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" /></View>
        </View>
      </Card>

      <Card>
        <Text v="heading">Activity level</Text>
        <ChipRow wrap>
          {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((k) => <Chip key={k} label={ACTIVITY_LABELS[k].label} selected={activity === k} onPress={() => setActivity(k)} />)}
        </ChipRow>
        <Text v="small" tone="muted">{ACTIVITY_LABELS[activity].hint}</Text>
      </Card>

      <Card>
        <Text v="heading">Objective</Text>
        <ChipRow wrap>
          {(Object.keys(OBJECTIVE_LABELS) as NutritionObjective[]).map((k) => <Chip key={k} label={OBJECTIVE_LABELS[k]} selected={objective === k} onPress={() => setObjective(k)} />)}
        </ChipRow>
      </Card>

      <Card alt>
        <Text v="heading">Your plan</Text>
        {calc ? (
          <>
            <View style={{ flexDirection: 'row' }}>
              {([['BMR', calc.bmr], ['TDEE', calc.tdee], ['Target', calc.calorieTarget]] as const).map(([l, v]) => (
                <View key={l} style={{ flex: 1 }}>
                  <Text v="label" tone="muted">{l}</Text>
                  <Text style={{ fontFamily: fonts.mono, fontSize: 18 }}>{fmtNum(v)}</Text>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row' }}>
              {([['Protein', calc.proteinG], ['Carbs', calc.carbsG], ['Fat', calc.fatG]] as const).map(([l, v]) => (
                <View key={l} style={{ flex: 1 }}>
                  <Text v="label" tone="muted">{l}</Text>
                  <Text style={{ fontFamily: fonts.mono, fontSize: 18 }}>{v} g</Text>
                </View>
              ))}
            </View>
            <Text v="small" tone="muted">BMR = calories at rest. TDEE = with your activity. Target adjusts for your objective.</Text>
          </>
        ) : (
          <Text v="small" tone="muted">Enter your age, height and weight to see your targets.</Text>
        )}
        <Button title={manual ? 'Use calculated targets' : 'Adjust manually'} variant="secondary" small onPress={startManual} disabled={!calc && !manual} />
      </Card>

      {manual ? (
        <Card>
          <Text v="heading">Manual targets</Text>
          <Field label="Calories (kcal)" value={kcal} onChangeText={setKcal} keyboardType="number-pad" />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Field label="Protein g" value={protein} onChangeText={setProtein} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label="Carbs g" value={carbs} onChangeText={setCarbs} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Field label="Fat g" value={fat} onChangeText={setFat} keyboardType="number-pad" /></View>
          </View>
          <Text v="small" tone={Math.abs(macroKcal - mk) > 100 ? 'danger' : 'muted'}>
            Macros add up to {fmtNum(macroKcal)} kcal{Number.isFinite(mk) ? ` (target ${fmtNum(mk)})` : ''}.
          </Text>
        </Card>
      ) : null}

      <Button title="Save goals" onPress={save} loading={saving} disabled={!bodyOk} />
    </Screen>
  );
}

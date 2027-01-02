import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { putBack } from '@shared/utils/removals';
import { lastAnswer } from '@shared/utils/answers';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/state/AppContext';
import { api, errorMessage } from '@/lib/api';
import { useTheme, fonts } from '@/theme';
import { Button, Card, ChipRow, Chip, Divider, EmptyState, ErrorBanner, Field, Icon, Screen, Segmented, Sheet, Text, success, tap, SkeletonCards } from '@/components/ui';
import { CalorieRing, MacroBar, MACRO_COLORS } from '@/components/NutritionCharts';
import { WaterCard } from '@/components/WaterCard';
import { ProMark, useProFeature, useProLock } from '@/components/nutritionLocked';
import { DateNav, PortionPreview, QuantityStepper, dayLabel, fmtNum, macroLine } from '@/components/nutritionUi';
import { OilChoice } from '@/components/nutrition/OilChoice';
import { PlannedToday } from '@/components/nutrition/PlannedToday';
import { adjustForOil, macrosForPortion, groupByMeal, shiftDate, sumMacros, todayLocal } from '@shared/utils/nutritionMath';
import { MEAL_LABELS, MEAL_TYPES } from '@shared/types/nutrition';
import type { Food, FoodEntry, Macros, MealType, NutritionDayLog, OilLevel } from '@shared/types/nutrition';

type MutationRes = { entries: FoodEntry[]; totals: Macros };

export default function NutritionScreen() {
  const t = useTheme();
  const lock = useProLock();
  const { isPro, gate } = useProFeature();
  const { notify, removeWithUndo } = useApp();
  const [date, setDate] = useState(todayLocal());
  const [log, setLog] = useState<NutritionDayLog | null>(() => lastAnswer(`/api/nutrition/log?date=${todayLocal()}`));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);

  const load = useCallback(async (d: string, quiet = false) => {
    const id = ++reqId.current;
    if (!quiet) setLoading(true);
    try {
      const res = await api<NutritionDayLog>(`/api/nutrition/log?date=${d}`);
      if (id !== reqId.current) return;
      setLog(res);
      setError(null);
    } catch (err) {
      if (id !== reqId.current) return;
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  // Reload on focus (the add screen may have changed the day) and whenever the date changes.
  useFocusEffect(useCallback(() => { void load(date, !!log && log.date === date); }, [date, load])); // eslint-disable-line react-hooks/exhaustive-deps

  const changeDate = (d: string) => {
    if (d > todayLocal()) return;
    setLog(lastAnswer(`/api/nutrition/log?date=${d}`));
    setDate(d);
  };

  const removeEntry = (entry: FoodEntry) => {
    const change = (f: (l: FoodEntry[]) => FoodEntry[]) => setLog((p) => { if (!p || p.date !== date) return p; const entries = f(p.entries); return { ...p, entries, totals: sumMacros(entries) }; });
    const at = log?.entries.findIndex((e) => e.id === entry.id) ?? 0;
    change((l) => l.filter((e) => e.id !== entry.id));
    setEditing(null);
    removeWithUndo(`${entry.name} removed.`, {
      path: `/api/nutrition/log/${entry.id}`, affects: /^\/api\/(nutrition\/(log|summary|adaptive)|today|gamification|challenges)/,
      restore: () => change((l) => putBack(l, entry, at)),
      failedText: `${entry.name} could not be removed. It is back in your log.`,
    });
  };

  const applyMutation = (res: MutationRes) => setLog((l) => (l ? { ...l, entries: res.entries, totals: res.totals } : l));

  const goals = log?.goals ?? null;
  const groups = useMemo(() => groupByMeal(log?.entries ?? []), [log?.entries]);
  const totals = log?.totals ?? { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

  const openAdd = (meal: MealType) => router.push({ pathname: '/nutrition/add', params: { date, meal } });

  return (
    <Screen onRefresh={() => load(date, true)}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text v="display">Nutrition</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Trends" icon="stats-chart-outline" variant="secondary" small onPress={() => router.push('/nutrition/trends')} />
        </View>
      </View>

      <DateNav date={date} onChange={changeDate} />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Meal photo" icon="camera-outline" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push({ pathname: '/nutrition/photo', params: { date, mode: 'meal' } })} />
        <Button title="Label photo" icon="document-text-outline" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push({ pathname: '/nutrition/photo', params: { date, mode: 'package' } })} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Meal plan" icon="calendar-outline" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push('/nutrition/plan')} />
        <Button title="Meal ideas" icon="restaurant-outline" variant="secondary" small style={{ flex: 1 }} onPress={() => router.push({ pathname: '/nutrition/meals', params: { date } })} />
      </View>

      {error ? <ErrorBanner message={error} onRetry={() => load(date)} /> : null}

      {loading && !log ? (
        <SkeletonCards cards={3} lines={3} label="Loading your day" />
      ) : log ? (
        <>
          {goals ? (
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
                <CalorieRing consumed={totals.kcal} target={goals.calorieTarget} />
                <View style={{ flex: 1, gap: 10 }}>
                  <View>
                    <Text v="label" tone="muted">Eaten</Text>
                    <Text style={{ fontFamily: fonts.mono, fontSize: 20 }}>{fmtNum(totals.kcal)} <Text v="small" tone="muted">kcal</Text></Text>
                  </View>
                  <View>
                    <Text v="label" tone="muted">Goal</Text>
                    <Text style={{ fontFamily: fonts.mono, fontSize: 20 }}>{fmtNum(goals.calorieTarget)} <Text v="small" tone="muted">kcal</Text></Text>
                  </View>
                </View>
              </View>
              <Divider />
              <MacroBar label="Protein" value={totals.proteinG} target={goals.proteinG} color={MACRO_COLORS.protein} />
              <MacroBar label="Carbs" value={totals.carbsG} target={goals.carbsG} color={MACRO_COLORS.carbs} />
              <MacroBar label="Fat" value={totals.fatG} target={goals.fatG} color={MACRO_COLORS.fat} />
              <Pressable onPress={() => { tap(); router.push('/nutrition/goals'); }} hitSlop={8} accessibilityRole="button">
                <Text v="caption" tone="accent">Edit goals</Text>
              </Pressable>
            </Card>
          ) : (
            <Card alt>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Icon name="flag-outline" size={26} color={t.accentText} />
                <View style={{ flex: 1 }}>
                  <Text v="heading">Set your goals</Text>
                  <Text v="small" tone="muted">Tell us about you and we’ll calculate your daily calories and macros.</Text>
                </View>
              </View>
              <Button title="Set up goals" icon="arrow-forward" onPress={() => router.push('/nutrition/goals')} />
              {totals.kcal > 0 ? (
                <Text v="small" tone="soft">Eaten so far: {fmtNum(totals.kcal)} kcal · {macroLine(totals)}</Text>
              ) : null}
            </Card>
          )}

          {date === todayLocal() ? <PlannedToday onLogged={applyMutation} /> : null}

          <WaterCard date={date} />

          {MEAL_TYPES.map((meal) => {
            const items = groups[meal];
            const sub = sumMacros(items);
            return (
              <Card key={meal} style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View>
                    <Text v="heading">{MEAL_LABELS[meal]}</Text>
                    <Text v="caption" tone="muted">{items.length ? `${fmtNum(sub.kcal)} kcal · ${macroLine(sub)}` : 'Nothing logged'}</Text>
                  </View>
                  <Button title="Add" icon="add" small onPress={() => openAdd(meal)} />
                </View>
                {items.map((e) => (
                  <React.Fragment key={e.id}>
                    <Divider />
                    <Pressable
                      onPress={() => { tap(); setEditing(e); }}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${e.name}`}
                      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}
                    >
                      <View style={{ flex: 1 }}>
                        <Text v="bodyStrong" numberOfLines={2}>{e.name}</Text>
                        <Text v="small" tone="muted" numberOfLines={1}>
                          {e.quantity === 1 ? '' : `${e.quantity} × `}{e.servingLabel} · {macroLine(e)}
                        </Text>
                      </View>
                      <Text style={{ fontFamily: fonts.mono, fontSize: 14 }}>{fmtNum(e.kcal)}</Text>
                    </Pressable>
                  </React.Fragment>
                ))}
              </Card>
            );
          })}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <ProMark show={!isPro} style={{ flex: 1 }}>
              <Button title="Copy from…" icon="copy-outline" variant="secondary" small onPress={() => { if (gate('copy_day')) setCopyOpen(true); }} />
            </ProMark>
            <ProMark show={!isPro} style={{ flex: 1 }}>
              <Button title="Save as meal" icon="bookmark-outline" variant="secondary" small disabled={log.entries.length === 0} onPress={() => { if (gate('saved_meals')) setSaveOpen(true); }} />
            </ProMark>
          </View>

          {log.entries.length === 0 && isPro ? (
            <Text v="small" tone="muted" style={{ textAlign: 'center' }}>Tip: use “Copy from…” to repeat yesterday in one tap.</Text>
          ) : null}
        </>
      ) : !error ? (
        <EmptyState icon="nutrition-outline" title="Nothing to show" />
      ) : null}

      <Card onPress={() => router.push('/learn')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="flask-outline" size={22} color={t.accentText} />
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Supplements & performance drugs</Text>
            <Text v="small" tone="muted">Education: what works, what doesn’t, and the risks</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.muted} />
        </View>
      </Card>
      <EditEntrySheet
        entry={editing}
        onClose={() => setEditing(null)}
        onRemove={removeEntry}
        onChanged={(res) => { applyMutation(res); setEditing(null); }}
      />
      <CopySheet
        visible={copyOpen}
        date={date}
        onClose={() => setCopyOpen(false)}
        onCopied={(res) => { applyMutation(res); setCopyOpen(false); notify('Copied to ' + dayLabel(date).toLowerCase(), 'success'); }}
      />
      <SaveMealSheet
        visible={saveOpen}
        date={date}
        entries={log?.entries ?? []}
        onClose={() => setSaveOpen(false)}
        onSaved={() => { setSaveOpen(false); notify('Meal saved. Find it under “Saved meals” when adding food.', 'success'); }}
      />
    </Screen>
  );
}

/* ---------------------------------- edit entry ---------------------------------- */

const EditEntrySheet: React.FC<{ entry: FoodEntry | null; onClose: () => void; onChanged: (r: MutationRes) => void; onRemove: (e: FoodEntry) => void }> = ({ entry, onClose, onChanged, onRemove }) => {
  const lock = useProLock();
  const [quantity, setQuantity] = useState(1);
  const [grams, setGrams] = useState('');
  const [meal, setMeal] = useState<MealType>('breakfast');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oil, setOil] = useState<OilLevel>('usual');
  const [food, setFood] = useState<Food | null>(null);
  const foodId = entry?.foodId, foodName = entry?.name;
  useEffect(() => {
    setFood(null);
    if (!foodId || !foodName) return;
    let gone = false;
    api<{ foods: Food[] }>(`/api/nutrition/foods?q=${encodeURIComponent(foodName)}&limit=20`).then((r) => { if (!gone) setFood(r.foods.find((f) => f.id === foodId) ?? null); }).catch(() => undefined);
    return () => { gone = true; };
  }, [foodId, foodName]);
  const lastId = useRef<string | null>(null);

  if (entry && lastId.current !== entry.id) {
    lastId.current = entry.id;
    setQuantity(entry.quantity);
    setGrams(String(entry.servingGrams));
    setMeal(entry.meal);
    setOil(entry.oil ?? 'usual');
    setError(null);
  }
  if (!entry && lastId.current) lastId.current = null;

  const g = Number(grams);
  const gramsOk = Number.isFinite(g) && g > 0;
  const oilChanged = !!entry && oil !== (entry.oil ?? 'usual');
  const preview = useMemo<Macros | null>(() => {
    if (!entry || !gramsOk || entry.grams <= 0) return null;
    if (oilChanged && food) return macrosForPortion(adjustForOil(food, oil), g, quantity);
    const f = (g * quantity) / entry.grams;
    return { kcal: Math.round(entry.kcal * f), proteinG: entry.proteinG * f, carbsG: entry.carbsG * f, fatG: entry.fatG * f };
  }, [entry, g, gramsOk, quantity, oilChanged, food, oil]);

  const save = async () => {
    if (!entry) return;
    if (!gramsOk) { setError('Enter a serving size in grams.'); return; }
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { meal, quantity, ...(oilChanged ? { oil } : {}) };
      if (g !== entry.servingGrams) { body.servingGrams = g; body.servingLabel = `${Math.round(g * 10) / 10} g`; }
      const res = await api<MutationRes>(`/api/nutrition/log/${entry.id}`, { method: 'PUT', body });
      success();
      onChanged(res);
    } catch (err) {
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };


  return (
    <>
      <Sheet visible={!!entry} onClose={onClose} title={entry?.name}>
        {entry ? (
          <>
            <Text v="small" tone="muted">Logged as {entry.quantity === 1 ? '' : `${entry.quantity} × `}{entry.servingLabel}</Text>
            <ErrorBanner message={error} />
            <Text v="caption" tone="soft">Quantity</Text>
            <QuantityStepper value={quantity} onChange={setQuantity} />
            <Field label="Serving size (grams)" value={grams} onChangeText={setGrams} keyboardType="decimal-pad" />
            {food?.oilVaries ? <OilChoice value={oil} onChange={setOil} /> : null}
            {preview ? <PortionPreview macros={preview} /> : null}
            <Text v="caption" tone="soft">Meal</Text>
            <ChipRow wrap>
              {MEAL_TYPES.map((m) => <Chip key={m} label={MEAL_LABELS[m]} selected={meal === m} onPress={() => setMeal(m)} />)}
            </ChipRow>
            <Button title="Save changes" onPress={save} loading={busy} />
            <Button title="Remove from log" variant="danger" onPress={() => { if (entry) onRemove(entry); }} disabled={busy} />
          </>
        ) : null}
      </Sheet>
    </>
  );
};

/* ------------------------------------ copy ------------------------------------- */

const CopySheet: React.FC<{ visible: boolean; date: string; onClose: () => void; onCopied: (r: MutationRes) => void }> = ({ visible, date, onClose, onCopied }) => {
  const lock = useProLock();
  const [from, setFrom] = useState('1');
  const [which, setWhich] = useState<MealType | 'all'>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const days = Number(from);
  const source = shiftDate(date, -days);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<MutationRes>('/api/nutrition/log/copy', {
        method: 'POST',
        body: { fromDate: source, toDate: date, ...(which === 'all' ? {} : { meal: which }) },
      });
      success();
      onCopied(res);
    } catch (err) {
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Copy from an earlier day">
      <Text v="small" tone="muted">Copies food into {dayLabel(date).toLowerCase()}. Items already logged stay as they are.</Text>
      <ErrorBanner message={error} />
      <Segmented
        options={[{ value: '1', label: dayLabel(shiftDate(date, -1)) }, { value: '7', label: '7 days earlier' }]}
        value={from}
        onChange={setFrom}
      />
      <Text v="caption" tone="soft">What to copy</Text>
      <ChipRow wrap>
        <Chip label="All meals" selected={which === 'all'} onPress={() => setWhich('all')} />
        {MEAL_TYPES.map((m) => <Chip key={m} label={MEAL_LABELS[m]} selected={which === m} onPress={() => setWhich(m)} />)}
      </ChipRow>
      <Button title={`Copy ${which === 'all' ? 'everything' : MEAL_LABELS[which].toLowerCase()}`} icon="copy-outline" onPress={run} loading={busy} />
    </Sheet>
  );
};

/* ---------------------------------- save meal ---------------------------------- */

const SaveMealSheet: React.FC<{ visible: boolean; date: string; entries: FoodEntry[]; onClose: () => void; onSaved: () => void }> = ({ visible, date, entries, onClose, onSaved }) => {
  const lock = useProLock();
  const have = useMemo(() => MEAL_TYPES.filter((m) => entries.some((e) => e.meal === m)), [entries]);
  const [meal, setMeal] = useState<MealType>('breakfast');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sel = have.includes(meal) ? meal : have[0];

  const run = async () => {
    if (!sel) return;
    if (!name.trim()) { setError('Give the meal a name.'); return; }
    setBusy(true);
    setError(null);
    try {
      await api('/api/nutrition/meals', { method: 'POST', body: { name: name.trim(), date, meal: sel } });
      success();
      setName('');
      onSaved();
    } catch (err) {
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Save as meal">
      <Text v="small" tone="muted">Save a meal you eat often so you can log it again in one tap.</Text>
      <ErrorBanner message={error} />
      <Text v="caption" tone="soft">Which meal?</Text>
      <ChipRow wrap>
        {have.map((m) => <Chip key={m} label={MEAL_LABELS[m]} selected={sel === m} onPress={() => setMeal(m)} />)}
      </ChipRow>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Jollof rice & chicken" maxLength={60} />
      <Button title="Save meal" icon="bookmark" onPress={run} loading={busy} />
    </Sheet>
  );
};

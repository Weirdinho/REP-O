import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/state/AppContext';
import { api, errorMessage } from '@/lib/api';
import { useTheme, fonts, radius } from '@/theme';
import {
  Badge, Button, Card, Chip, ChipRow, ConfirmSheet, Divider, EmptyState, ErrorBanner, Field, Header, Screen, Segmented, Sheet, Text, success, tap,
} from '@/components/ui';
import { PortionPreview, QuantityStepper, fmtNum, macroLine } from '@/components/nutritionUi';
import { adjustForOil, macrosForPortion, todayLocal } from '@shared/utils/nutritionMath';
import { MEAL_LABELS, MEAL_TYPES } from '@shared/types/nutrition';
import type { Food, FoodEntry, Macros, MealType, OilLevel, SavedMeal } from '@shared/types/nutrition';
import { ProMark, useProFeature, useProLock } from '@/components/nutritionLocked';
import { OilChoice } from '@/components/nutrition/OilChoice';
import { mealStore } from '@/components/nutrition/mealStore';

const isMeal = (m: unknown): m is MealType => typeof m === 'string' && (MEAL_TYPES as string[]).includes(m);
function guessMeal(): MealType {
  const h = new Date().getHours();
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}
const num = (s: string) => Number(s.replace(',', '.'));

export default function AddFoodScreen() {
  const lock = useProLock();
  const { isPro, gate, prompt } = useProFeature();
  const t = useTheme();
  const { notify } = useApp();
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayLocal();
  const [meal, setMeal] = useState<MealType>(isMeal(params.meal) ? params.meal : guessMeal());

  const [tab, setTab] = useState<'foods' | 'meals'>('foods');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [foods, setFoods] = useState<Food[]>([]);
  const [recent, setRecent] = useState<Food[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const [meals, setMeals] = useState<SavedMeal[] | null>(null);
  const [mealsError, setMealsError] = useState<string | null>(null);
  const [loggingMeal, setLoggingMeal] = useState<string | null>(null);
  const [deleteMeal, setDeleteMeal] = useState<SavedMeal | null>(null);

  const [selected, setSelected] = useState<Food | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteFood, setDeleteFood] = useState<Food | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const [added, setAdded] = useState({ count: 0, kcal: 0 });
  const logCursor = useRef(mealStore.logCount());

  // Products added on the barcode screens count towards this session's "items added".
  useFocusEffect(useCallback(() => {
    const fresh = mealStore.logsSince(logCursor.current);
    logCursor.current = mealStore.logCount();
    if (fresh.length) setAdded((a) => ({ count: a.count + fresh.reduce((n, e) => n + e.items, 0), kcal: a.kcal + fresh.reduce((n, e) => n + e.macros.kcal, 0) }));
  }, []));

  useEffect(() => {
    const h = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(h);
  }, [query]);

  const loadFoods = useCallback(async (q: string) => {
    const id = ++reqId.current;
    setLoading(true);
    try {
      const [res, rec] = await Promise.all([
        api<{ foods: Food[] }>(`/api/nutrition/foods?q=${encodeURIComponent(q)}&limit=${q ? 40 : 30}`),
        q ? Promise.resolve(null) : api<{ foods: Food[] }>('/api/nutrition/foods/recent').catch(() => ({ foods: [] as Food[] })),
      ]);
      if (id !== reqId.current) return;
      setFoods(res.foods);
      if (rec) setRecent(rec.foods);
      setError(null);
    } catch (err) {
      if (id !== reqId.current) return;
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void loadFoods(debounced); }, [debounced, loadFoods]);

  const loadMeals = useCallback(async () => {
    try {
      const res = await api<{ meals: SavedMeal[] }>('/api/nutrition/meals');
      setMeals(res.meals);
      setMealsError(null);
    } catch (err) {
      if (lock(err)) return;
      setMealsError(errorMessage(err));
    }
  }, []);
  useEffect(() => { if (tab === 'meals' && meals === null) void loadMeals(); }, [tab, meals, loadMeals]);

  const refresh = async () => {
    await Promise.all([loadFoods(debounced), tab === 'meals' ? loadMeals() : Promise.resolve()]);
  };

  const onAdded = (kcal: number, name: string) => {
    setAdded((a) => ({ count: a.count + 1, kcal: a.kcal + kcal }));
    success();
    notify(`Added ${name} to ${MEAL_LABELS[meal]}`, 'success');
  };

  const logMeal = async (m: SavedMeal) => {
    setLoggingMeal(m.id);
    try {
      await api<{ entries: FoodEntry[]; totals: Macros }>(`/api/nutrition/meals/${m.id}/log`, { method: 'POST', body: { date, meal } });
      setAdded((a) => ({ count: a.count + m.items.length, kcal: a.kcal + m.totals.kcal }));
      success();
      notify(`Added “${m.name}” to ${MEAL_LABELS[meal]}`, 'success');
    } catch (err) {
      if (lock(err)) return;
      notify(errorMessage(err), 'error');
    } finally {
      setLoggingMeal(null);
    }
  };

  const removeMeal = async () => {
    if (!deleteMeal) return;
    setBusyDelete(true);
    try {
      const res = await api<{ meals: SavedMeal[] }>(`/api/nutrition/meals/${deleteMeal.id}`, { method: 'DELETE' });
      setMeals(res.meals);
    } catch (err) {
      if (lock(err)) return;
      notify(errorMessage(err), 'error');
    } finally {
      setBusyDelete(false);
      setDeleteMeal(null);
    }
  };

  const removeFood = async () => {
    if (!deleteFood) return;
    setBusyDelete(true);
    try {
      await api(`/api/nutrition/foods/${deleteFood.id}`, { method: 'DELETE' });
      const id = deleteFood.id;
      setFoods((f) => f.filter((x) => x.id !== id));
      setRecent((f) => f.filter((x) => x.id !== id));
    } catch (err) {
      if (lock(err)) return;
      notify(errorMessage(err), 'error');
    } finally {
      setBusyDelete(false);
      setDeleteFood(null);
    }
  };

  const renderFood = (f: Food) => {
    const s = f.servings[f.defaultServing] ?? f.servings[0];
    const m = s ? macrosForPortion(f, s.grams, 1) : null;
    return (
      <Pressable
        key={f.id}
        onPress={() => { tap(); setSelected(f); }}
        accessibilityRole="button"
        accessibilityLabel={`Add ${f.name}`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, opacity: pressed ? 0.6 : 1 })}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text v="bodyStrong" numberOfLines={2}>{f.name}</Text>
          <Text v="small" tone="muted" numberOfLines={1}>
            {s ? `${s.label} · ` : ''}{f.isCustom ? 'Your food' : f.category}
          </Text>
        </View>
        {m ? <Text style={{ fontFamily: fonts.mono, fontSize: 14 }}>{fmtNum(m.kcal)}<Text v="caption" tone="muted"> kcal</Text></Text> : null}
        {f.isCustom ? (
          <Pressable onPress={() => { tap(); setDeleteFood(f); }} hitSlop={10} accessibilityLabel={`Delete ${f.name}`}>
            <Ionicons name="trash-outline" size={18} color={t.muted} />
          </Pressable>
        ) : (
          <Ionicons name="add-circle" size={24} color={t.accentText} />
        )}
      </Pressable>
    );
  };

  const list = (items: Food[]) => items.map((f, i) => (
    <React.Fragment key={f.id}>
      {i > 0 ? <Divider /> : null}
      {renderFood(f)}
    </React.Fragment>
  ));

  const searching = debounced.length > 0;
  const recentIds = new Set(recent.map((r) => r.id));
  const popular = searching ? foods : foods.filter((f) => !recentIds.has(f.id));

  return (
    <Screen
      keyboard
      edges={['top', 'bottom']}
      onRefresh={refresh}
      footer={
        added.count > 0 ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.surface, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text v="bodyStrong">{added.count} item{added.count === 1 ? '' : 's'} added</Text>
              <Text v="small" tone="muted">{fmtNum(added.kcal)} kcal to {MEAL_LABELS[meal].toLowerCase()}</Text>
            </View>
            <Button title="Done" icon="checkmark" onPress={() => router.back()} />
          </View>
        ) : null
      }
    >
      <Header
        title={`Add to ${MEAL_LABELS[meal]}`}
        subtitle={date === todayLocal() ? 'Today' : date}
        onBack={() => router.back()}
        right={added.count === 0 ? <Button title="Done" variant="ghost" small onPress={() => router.back()} /> : null}
      />

      <ChipRow>
        {MEAL_TYPES.map((m) => <Chip key={m} label={MEAL_LABELS[m]} selected={meal === m} onPress={() => setMeal(m)} />)}
      </ChipRow>

      <Segmented
        options={[{ value: 'foods', label: 'Foods' }, { value: 'meals', label: isPro ? 'Saved meals' : 'Saved meals · Pro' }]}
        value={tab}
        onChange={(v) => {
          if (v === 'meals' && !gate('Saved meals are Pro', 'Save meals you eat often as templates and log them again in one tap.')) return;
          setTab(v as 'foods' | 'meals');
        }}
      />

      {tab === 'foods' ? (
        <>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Field
                value={query}
                onChangeText={setQuery}
                placeholder="Search foods, e.g. jollof, egg, rice…"
                autoFocus
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                clearButtonMode="while-editing"
                accessibilityLabel="Search foods"
              />
            </View>
            <ProMark show={!isPro}>
            <Pressable
              onPress={() => { tap(); if (gate('Barcode scanning is Pro', 'Scan packaged foods, save them to your product library and add them to your log in a tap.')) router.push({ pathname: '/nutrition/scan', params: { date, meal } }); }}
              accessibilityRole="button"
              accessibilityLabel="Scan barcode"
              style={({ pressed }) => ({ width: 50, height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.6 : 1 })}
            >
              <Ionicons name="barcode-outline" size={24} color={t.accentText} />
            </Pressable>
            </ProMark>
          </View>
          <ErrorBanner message={error} onRetry={() => loadFoods(debounced)} />

          {loading && foods.length === 0 ? (
            <Text v="small" tone="muted" style={{ textAlign: 'center', paddingVertical: 24 }}>Loading foods…</Text>
          ) : null}

          {!searching && recent.length > 0 ? (
            <Card style={{ paddingVertical: 8 }}>
              <Text v="label" tone="muted" style={{ marginTop: 6 }}>Recent</Text>
              {list(recent.slice(0, 8))}
            </Card>
          ) : null}

          {popular.length > 0 ? (
            <Card style={{ paddingVertical: 8, opacity: loading ? 0.7 : 1 }}>
              <Text v="label" tone="muted" style={{ marginTop: 6 }}>{searching ? `Results for “${debounced}”` : 'Popular'}</Text>
              {list(popular)}
            </Card>
          ) : !loading && !error ? (
            <EmptyState icon="search-outline" title={searching ? 'No matches' : 'No foods yet'} body={searching ? `Couldn’t find “${debounced}”. Create it as a custom food below.` : undefined} />
          ) : null}

          <Button
            title={searching ? `Create “${debounced}” as custom food` : 'Create custom food'}
            icon="create-outline"
            variant="secondary"
            onPress={() => setCreateOpen(true)}
          />
        </>
      ) : (
        <>
          <ErrorBanner message={mealsError} onRetry={loadMeals} />
          {meals === null && !mealsError ? (
            <Text v="small" tone="muted" style={{ textAlign: 'center', paddingVertical: 24 }}>Loading saved meals…</Text>
          ) : meals && meals.length === 0 ? (
            <EmptyState
              icon="bookmark-outline"
              title="No saved meals yet"
              body="Log a meal, then use “Save as meal” on the Nutrition screen to reuse it with one tap."
            />
          ) : (
            meals?.map((m) => (
              <Card key={m.id} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text v="heading" numberOfLines={1}>{m.name}</Text>
                    <Text v="small" tone="muted">{fmtNum(m.totals.kcal)} kcal · {macroLine(m.totals)}</Text>
                  </View>
                  <Pressable onPress={() => { tap(); setDeleteMeal(m); }} hitSlop={10} accessibilityLabel={`Delete ${m.name}`}>
                    <Ionicons name="trash-outline" size={18} color={t.muted} />
                  </Pressable>
                </View>
                <Text v="small" tone="soft" numberOfLines={2}>{m.items.map((i) => i.name).join(' · ')}</Text>
                <Button title={`Add to ${MEAL_LABELS[meal]}`} icon="add" small loading={loggingMeal === m.id} disabled={!!loggingMeal} onPress={() => logMeal(m)} />
              </Card>
            ))
          )}
        </>
      )}

      {prompt}
      <PortionSheet
        food={selected}
        meal={meal}
        date={date}
        onClose={() => setSelected(null)}
        onAdded={(kcal, name) => { onAdded(kcal, name); setSelected(null); }}
      />
      <CustomFoodSheet
        visible={createOpen}
        initialName={debounced}
        onClose={() => setCreateOpen(false)}
        onCreated={(food) => {
          setCreateOpen(false);
          setFoods((f) => [food, ...f]);
          setSelected(food);
        }}
      />
      <ConfirmSheet
        visible={!!deleteFood}
        title="Delete custom food?"
        body={deleteFood ? `“${deleteFood.name}” will be removed from your foods. Past log entries keep their numbers.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={busyDelete}
        onConfirm={removeFood}
        onClose={() => setDeleteFood(null)}
      />
      <ConfirmSheet
        visible={!!deleteMeal}
        title="Delete saved meal?"
        body={deleteMeal ? `“${deleteMeal.name}” will be removed. Your log isn’t affected.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={busyDelete}
        onConfirm={removeMeal}
        onClose={() => setDeleteMeal(null)}
      />
    </Screen>
  );
}

/* --------------------------------- portion sheet -------------------------------- */

const PortionSheet: React.FC<{ food: Food | null; meal: MealType; date: string; onClose: () => void; onAdded: (kcal: number, name: string) => void }> = ({
  food, meal, date, onClose, onAdded,
}) => {
  const lock = useProLock();
  const [idx, setIdx] = useState(0);
  const [oil, setOil] = useState<OilLevel>('usual');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastId = useRef<string | null>(null);

  if (food && lastId.current !== food.id) {
    lastId.current = food.id;
    setIdx(Math.min(Math.max(0, food.defaultServing ?? 0), Math.max(0, food.servings.length - 1)));
    setQuantity(1);
    setOil('usual');
    setError(null);
  }
  if (!food && lastId.current) lastId.current = null;

  const serving = food ? food.servings[idx] ?? food.servings[0] : null;
  const preview = food && serving ? macrosForPortion(adjustForOil(food, oil), serving.grams, quantity) : null;

  const add = async () => {
    if (!food || !serving) return;
    setBusy(true);
    setError(null);
    try {
      await api('/api/nutrition/log', {
        method: 'POST',
        body: { date, meal, foodId: food.id, servingLabel: serving.label, servingGrams: serving.grams, quantity, ...(oil !== 'usual' ? { oil } : {}) },
      });
      onAdded(preview?.kcal ?? 0, food.name);
    } catch (err) {
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={!!food} onClose={onClose} title={food?.name}>
      {food && serving && preview ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Text v="small" tone="muted">{food.isCustom ? 'Your food' : food.category}</Text>
            {food.region === 'nigerian' ? <Badge label="Nigerian" tone="muted" /> : null}
          </View>
          {food.prepNote ? <Text v="small">{food.prepNote}</Text> : null}
          <ErrorBanner message={error} />
          <Text v="caption" tone="soft">Serving</Text>
          <ChipRow wrap>
            {food.servings.map((s, i) => <Chip key={`${s.label}-${i}`} label={s.label} selected={i === idx} onPress={() => setIdx(i)} />)}
          </ChipRow>
          <Text v="caption" tone="soft">Quantity</Text>
          <QuantityStepper value={quantity} onChange={setQuantity} />
          {food.oilVaries ? <OilChoice value={oil} onChange={setOil} /> : null}
          <PortionPreview macros={preview} />
          {food.source ? <Text v="caption" tone="muted">Source: {food.source}</Text> : null}
          <Button title={`Add to ${MEAL_LABELS[meal]}`} icon="add" onPress={add} loading={busy} />
        </>
      ) : null}
    </Sheet>
  );
};

/* ------------------------------- custom food sheet ------------------------------ */

const CustomFoodSheet: React.FC<{ visible: boolean; initialName: string; onClose: () => void; onCreated: (f: Food) => void }> = ({
  visible, initialName, onClose, onCreated,
}) => {
  const lock = useProLock();
  const blank = { name: '', servingLabel: '1 serving', servingGrams: '100', kcal: '', proteinG: '', carbsG: '', fatG: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasVisible = useRef(false);

  if (visible && !wasVisible.current) {
    wasVisible.current = true;
    setF({ ...blank, name: initialName });
    setError(null);
  }
  if (!visible && wasVisible.current) wasVisible.current = false;

  const set = (k: keyof typeof blank) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    const body = {
      name: f.name.trim(),
      servingLabel: f.servingLabel.trim(),
      servingGrams: num(f.servingGrams),
      kcal: num(f.kcal),
      proteinG: num(f.proteinG || '0'),
      carbsG: num(f.carbsG || '0'),
      fatG: num(f.fatG || '0'),
    };
    if (!body.name) return setError('Enter a name.');
    if (!body.servingLabel) return setError('Describe the serving, e.g. “1 plate” or “1 slice”.');
    if (!(body.servingGrams > 0)) return setError('Serving weight must be more than 0 g.');
    if (!f.kcal.trim() || !(body.kcal >= 0) || !Number.isFinite(body.kcal)) return setError('Enter the calories per serving.');
    if (![body.proteinG, body.carbsG, body.fatG].every((n) => Number.isFinite(n) && n >= 0)) return setError('Macros must be numbers of 0 or more.');
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ food: Food }>('/api/nutrition/foods', { method: 'POST', body });
      success();
      onCreated(res.food);
    } catch (err) {
      if (lock(err)) return;
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Create custom food">
      <Text v="small" tone="muted">Enter the nutrition for ONE serving (check the label).</Text>
      <ErrorBanner message={error} />
      <Field label="Name" value={f.name} onChangeText={set('name')} placeholder="e.g. Mum’s egusi soup" maxLength={80} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 2 }}><Field label="Serving" value={f.servingLabel} onChangeText={set('servingLabel')} placeholder="1 bowl" maxLength={40} /></View>
        <View style={{ flex: 1 }}><Field label="Weight (g)" value={f.servingGrams} onChangeText={set('servingGrams')} keyboardType="decimal-pad" /></View>
      </View>
      <Field label="Calories (kcal)" value={f.kcal} onChangeText={set('kcal')} keyboardType="decimal-pad" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Protein g" value={f.proteinG} onChangeText={set('proteinG')} keyboardType="decimal-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Carbs g" value={f.carbsG} onChangeText={set('carbsG')} keyboardType="decimal-pad" /></View>
        <View style={{ flex: 1 }}><Field label="Fat g" value={f.fatG} onChangeText={set('fatG')} keyboardType="decimal-pad" /></View>
      </View>
      <Button title="Save & choose portion" onPress={save} loading={busy} />
    </Sheet>
  );
};

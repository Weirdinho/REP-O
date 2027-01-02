/** Plan meals ahead, see what each day adds up to, and list what to cook or buy. Data: /api/nutrition/plan. */
import React, { useCallback, useEffect, useState } from 'react';
import { putBack } from '@shared/utils/removals';
import { lastAnswer } from '@shared/utils/answers';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Card, ChipRow, Chip, Divider, ErrorBanner, Field, Header, Icon, IconButton, Screen, Sheet, Text, success, tap, SkeletonCards } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { fmtNum } from '@/components/nutritionUi';
import { dayVerdict, expectedTotals, grams, type MealPlanResponse, type PlanDay, type PlannedMeal } from '@shared/utils/mealPlan';
import { shiftDate, todayLocal } from '@shared/utils/nutritionMath';
import type { Meal } from '@shared/types/meals';
import { MEAL_LABELS, MEAL_TYPES, type MealType, type SavedMeal } from '@shared/types/nutrition';
import { openPro } from '@/lib/pro';

const dayName = (date: string, today: string) => {
  if (date === today) return 'Today';
  if (date === shiftDate(today, 1)) return 'Tomorrow';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
};
type Body = { mealId?: string; savedMealId?: string };

const Picker: React.FC<{ slot: { date: string; meal: MealType } | null; title: string; isPro: boolean; onPick: (b: Body) => Promise<boolean>; onClose: () => void }> = ({ slot, title, isPro, onPick, onClose }) => {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [saved, setSaved] = useState<SavedMeal[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nonce, setNonce] = useState(0);
  const meal = slot?.meal;
  useEffect(() => { setQ(''); setAll(false); setBusy(false); setMeals(null); }, [slot]);
  useEffect(() => {
    if (!meal) return;
    let gone = false;
    const h = setTimeout(() => {
      api<{ meals: Meal[] }>(`/api/meals?${all ? '' : `mealType=${meal}&`}q=${encodeURIComponent(q.trim())}`)
        .then((r) => { if (!gone) { setMeals(r.meals); setError(null); } })
        .catch((e) => { if (!gone) setError(errorMessage(e, 'Could not load meals.')); });
    }, q ? 250 : 0);
    return () => { gone = true; clearTimeout(h); };
  }, [q, all, meal, nonce]);
  useEffect(() => { if (isPro && meal) api<{ meals: SavedMeal[] }>('/api/nutrition/meals').then((r) => setSaved(r.meals)).catch(() => undefined); }, [isPro, meal]);
  const pick = async (b: Body) => { setBusy(true); if (await onPick(b)) onClose(); else setBusy(false); };
  const Item: React.FC<{ name: string; sub: string; kcal: number; body: Body }> = ({ name, sub, kcal, body }) => (
    <Pressable disabled={busy} onPress={() => { tap(); void pick(body); }} accessibilityRole="button" accessibilityLabel={`Plan ${name}`} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: t.border, opacity: busy ? 0.5 : 1 }}>
      <View style={{ flex: 1, paddingVertical: 8 }}><Text v="bodyStrong">{name}</Text><Text v="small" tone="muted">{sub}</Text></View>
      <Text v="mono" style={{ fontSize: 13 }}>{fmtNum(kcal)} kcal</Text>
    </Pressable>
  );
  const mine = saved.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Sheet visible={!!slot} onClose={onClose} title={title}>
      <Field value={q} onChangeText={setQ} placeholder="Jollof, beans, oats…" accessibilityLabel="Search meals" autoCorrect={false} />
      <ChipRow wrap><Chip label="Any time of day" selected={all} onPress={() => setAll((v) => !v)} /></ChipRow>
      {mine.length ? <View><Text v="heading">Your saved meals</Text>{mine.map((s) => <Item key={s.id} name={s.name} sub={`${s.items.length} ${s.items.length === 1 ? 'item' : 'items'}`} kcal={s.totals.kcal} body={{ savedMealId: s.id }} />)}</View> : null}
      <ErrorBanner message={error} onRetry={() => setNonce((n) => n + 1)} />
      {!meals ? (error ? null : <Text v="small" tone="muted">Loading meals…</Text>) : meals.length ? (
        <View>{mine.length ? <Text v="heading">Recipes</Text> : null}{meals.map((m) => <Item key={m.id} name={m.name} sub={`${m.prepMinutes} min · ${fmtNum(m.perServing.proteinG)} g protein`} kcal={m.perServing.kcal} body={{ mealId: m.id }} />)}</View>
      ) : <Text v="small" tone="muted">No meal matches. Try another word, or check your diet and budget settings in Meal ideas.</Text>}
    </Sheet>
  );
};

export default function MealPlanScreen() {
  const t = useTheme();
  const { notify, removeWithUndo } = useApp();
  const [data, setData] = useState<MealPlanResponse | null>(() => lastAnswer('/api/nutrition/plan'));
  const [error, setError] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ date: string; meal: MealType } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [shop, setShop] = useState(false);
  const [got, setGot] = useState<string[]>([]);
  const today = todayLocal();
  const load = useCallback(async () => {
    try { setData(await api<MealPlanResponse>('/api/nutrition/plan')); setError(null); } catch (e) { setError(errorMessage(e, 'Could not load your meal plan.')); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const send = async (key: string, path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown, done?: string): Promise<boolean> => {
    setBusy(key);
    try { setData(await api<MealPlanResponse>(`/api/nutrition/plan${path}`, { method, ...(body ? { body } : {}) })); success(); if (done) notify(done, 'success'); return true; }
    catch (e) { notify(errorMessage(e, 'Could not change your plan.'), 'error'); return false; } finally { setBusy(null); }
  };
  const isPro = data?.plan === 'pro', days = data ? (showAll ? data.days : data.days.slice(0, 7)) : [];

  const remove = (m: PlannedMeal) => {
    const change = (f: (l: PlannedMeal[]) => PlannedMeal[]) => setData((p) => p && { ...p, days: p.days.map((d) => (d.date === m.date ? { ...d, meals: f(d.meals) } : d)) });
    const at = data?.days.find((d) => d.date === m.date)?.meals.findIndex((x) => x.id === m.id) ?? 0;
    change((l) => l.filter((x) => x.id !== m.id));
    removeWithUndo(`${m.name} taken off your plan.`, {
      path: `/api/nutrition/plan/${m.id}`, affects: /^\/api\/(nutrition\/plan|today)/,
      restore: () => change((l) => putBack(l, m, at)),
      failedText: `${m.name} could not be removed.`, done: () => void load(), // the shopping list follows
    });
  };

  const planned = (m: PlannedMeal) => (
    <View key={m.id} style={{ gap: 8, paddingVertical: 8 }}>
      <View><Text v="caption" tone="muted">{MEAL_LABELS[m.meal]}</Text><Text v="bodyStrong">{m.name}</Text><Text v="small" tone="muted">{fmtNum(m.kcal)} kcal · {fmtNum(m.proteinG)} g protein · {m.servings} {m.servings === 1 ? 'serving' : 'servings'}</Text></View>
      {m.loggedAt ? <Text v="small" tone="accent">In your diary</Text> : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {m.date === today ? <Button title="I ate this" small loading={busy === m.id} disabled={busy !== null} onPress={() => void send(m.id, `/${m.id}/log`, 'POST', undefined, `${m.name} added to your diary`)} /> : null}
          <IconButton name="remove-circle-outline" label={`Less ${m.name}`} onPress={() => { if (!busy && m.servings > 0.5) void send(m.id, `/${m.id}`, 'PUT', { servings: m.servings - 0.5 }); }} />
          <IconButton name="add-circle-outline" label={`More ${m.name}`} onPress={() => { if (!busy && m.servings < 10) void send(m.id, `/${m.id}`, 'PUT', { servings: m.servings + 0.5 }); }} />
          <IconButton name="trash-outline" label={`Remove ${m.name}`} onPress={() => remove(m)} />
        </View>
      )}
    </View>
  );
  const day = (d: PlanDay) => {
    const sum = expectedTotals(d), name = dayName(d.date, today), open = MEAL_TYPES.filter((x) => !d.meals.some((m) => m.meal === x));
    return (
      <Card key={d.date} style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Text v="heading">{name}</Text><Text v="small" tone="muted">{dayVerdict(d, data!.goals)}</Text></View>
          {d.meals.length || d.logged.kcal ? <Text v="mono" style={{ fontSize: 13 }}>{fmtNum(sum.kcal)} kcal</Text> : null}
        </View>
        {d.meals.map((m, i) => <React.Fragment key={m.id}>{i > 0 ? <Divider /> : null}{planned(m)}</React.Fragment>)}
        {open.length ? (
          <>
            <ChipRow wrap>{open.map((s) => <Chip key={s} icon="add" label={MEAL_LABELS[s]} onPress={() => setSlot({ date: d.date, meal: s })} />)}</ChipRow>
            <Button title="Fill the empty meals" small variant="ghost" icon={isPro ? 'color-wand-outline' : 'lock-closed'} loading={busy === `fill${d.date}`} disabled={busy !== null} onPress={() => (isPro ? void send(`fill${d.date}`, '/fill', 'POST', { date: d.date }, `${name} is planned. Swap anything you like.`) : openPro('meal_plan_fill'))} />
          </>
        ) : null}
      </Card>
    );
  };
  return (
    <Screen onRefresh={load}>
      <Header title="Meal plan" subtitle={isPro ? 'Up to two weeks ahead' : 'Up to three days ahead'} onBack={() => router.back()} />
      <ErrorBanner message={error} onRetry={() => void load()} />
      {!data ? (error ? null : <SkeletonCards cards={3} lines={3} label="Loading your plan" />) : (
        <>
          {!data.goals ? <Card alt><Text v="small">Set your calorie goal and each day will show how close the plan gets.</Text><Button title="Set goals" small variant="secondary" onPress={() => router.push('/nutrition/goals')} /></Card> : null}
          {isPro && data.days.some((d) => d.meals.length) ? (
            <Card style={{ gap: 6 }}>
              <Pressable onPress={() => { tap(); setShop((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: shop }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center' }}>
                <Text v="heading" style={{ flex: 1 }}>What to cook or buy</Text><Icon name={shop ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
              </Pressable>
              {shop ? (data.shopping?.length ? (
                <>
                  <Text v="small" tone="muted">For everything planned and not eaten yet. Weights are for food ready to eat, so you need less dry rice, beans or pasta than shown.</Text>
                  {data.shopping.map((i) => { const on = got.includes(i.name); return (
                    <Pressable key={i.name} onPress={() => { tap(); setGot((g) => (on ? g.filter((x) => x !== i.name) : [...g, i.name])); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Icon name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? t.accentText : t.muted} /><Text v="body" style={{ flex: 1, opacity: on ? 0.6 : 1, textDecorationLine: on ? 'line-through' : 'none' }}>{i.name}</Text><Text v="mono" tone="muted" style={{ fontSize: 12 }}>{grams(i.grams)}</Text>
                    </Pressable>
                  ); })}
                  {data.shoppingSkipped ? <Text v="caption" tone="muted">{data.shoppingSkipped} saved {data.shoppingSkipped === 1 ? 'meal is' : 'meals are'} not included, because we do not know the ingredients.</Text> : null}
                </>
              ) : <Text v="small" tone="muted">Nothing left. Everything planned is eaten, or comes from your saved meals.</Text>) : null}
            </Card>
          ) : null}
          {days.map(day)}
          {data.days.length > days.length ? <Button title="Show next week" variant="secondary" onPress={() => setShowAll(true)} /> : null}
          {!isPro ? <Card><Text v="heading">Plan two weeks instead of three days</Text><Text v="small" tone="muted">Pro also fills a day to match your goals, and lists everything you need to cook or buy.</Text><Button title="See what Pro adds" icon="lock-closed" onPress={() => openPro('meal_plan')} /></Card> : null}
        </>
      )}
      <Picker slot={slot} isPro={!!isPro} title={slot ? `${MEAL_LABELS[slot.meal]}, ${dayName(slot.date, today)}` : ''} onClose={() => setSlot(null)} onPick={(b) => send('add', '', 'POST', { ...slot, ...b })} />
    </Screen>
  );
}

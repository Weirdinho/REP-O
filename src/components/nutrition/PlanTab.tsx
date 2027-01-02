import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Lock, Minus, Plus, Search, Trash2, Wand2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { SkeletonRows, SkeletonCard } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import { dayVerdict, expectedTotals, grams, type MealPlanResponse, type PlanDay, type PlannedMeal } from '../../utils/mealPlan';
import { shiftDate, todayLocal } from '../../utils/nutritionMath';
import type { Meal } from '../../types/meals';
import { MEAL_LABELS, MEAL_TYPES, type FoodEntry, type Macros, type MealType, type SavedMeal } from '../../types/nutrition';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, INPUT, MUTED, Sheet, errMsg, fmt } from './ui';

const dayName = (date: string, today: string) => {
  if (date === today) return 'Today';
  if (date === shiftDate(today, 1)) return 'Tomorrow';
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
};
const ICON_BTN = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-black/12 hover:border-[#B7F36B] disabled:opacity-40 dark:border-white/12 focus-visible:outline-2 focus-visible:outline-[#B7F36B]';

/** Choose a recipe (or, on Pro, a saved meal) for one slot. */
function Picker({ meal, label, isPro, onPick, onClose }: { meal: MealType; label: string; isPro: boolean; onPick: (b: { mealId?: string; savedMealId?: string }) => Promise<boolean>; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [saved, setSaved] = useState<SavedMeal[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let gone = false;
    const t = setTimeout(() => {
      apiRequest<{ meals: Meal[] }>(`/api/meals?${all ? '' : `mealType=${meal}&`}q=${encodeURIComponent(q.trim())}`)
        .then((r) => { if (!gone) { setMeals(r.meals); setError(null); } })
        .catch((e) => { if (!gone) setError(errMsg(e, 'Could not load meals.')); });
    }, q ? 250 : 0);
    return () => { gone = true; clearTimeout(t); };
  }, [q, all, meal, nonce]);
  useEffect(() => { if (isPro) apiRequest<{ meals: SavedMeal[] }>('/api/nutrition/meals').then((r) => setSaved(r.meals)).catch(() => undefined); }, [isPro]);
  const pick = async (id: string, body: { mealId?: string; savedMealId?: string }) => { setBusy(id); if (await onPick(body)) onClose(); else setBusy(null); };
  const mine = saved.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()));
  const Item = ({ id, name, sub, kcal, body }: { id: string; name: string; sub: string; kcal: number; body: { mealId?: string; savedMealId?: string } }) => (
    <li><button type="button" disabled={busy !== null} onClick={() => void pick(id, body)} className="flex min-h-[56px] w-full items-center justify-between gap-3 py-2 text-left disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#B7F36B]"><span className="min-w-0"><span className="block text-sm font-semibold">{name}</span><span className={`block text-xs ${MUTED}`}>{sub}</span></span><span className="shrink-0 font-mono-tabular text-xs font-semibold">{fmt(kcal)} kcal</span></button></li>
  );
  return (
    <Sheet title={label} onClose={onClose}>
      <div className="space-y-4">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#929B94]" aria-hidden="true" /><input data-autofocus type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search meals" placeholder="Jollof, beans, oats…" className={`${INPUT} pl-9`} /></div>
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4 accent-[#B7F36B]" />Show meals for any time of day</label>
        {mine.length > 0 && <div><h3 className="text-sm font-bold">Your saved meals</h3><ul className="divide-y divide-black/8 dark:divide-white/8">{mine.map((s) => <Item key={s.id} id={s.id} name={s.name} sub={`${s.items.length} ${s.items.length === 1 ? 'item' : 'items'}`} kcal={s.totals.kcal} body={{ savedMealId: s.id }} />)}</ul></div>}
        {error ? <ErrorState message={error} onRetry={() => setNonce((n) => n + 1)} /> : !meals ? <SkeletonRows rows={5} label="Loading meals" /> : (
          <div>{mine.length > 0 && <h3 className="text-sm font-bold">Recipes</h3>}
            {meals.length ? <ul className="divide-y divide-black/8 dark:divide-white/8">{meals.map((m) => <Item key={m.id} id={m.id} name={m.name} sub={`${m.prepMinutes} min · ${fmt(m.perServing.proteinG)} g protein`} kcal={m.perServing.kcal} body={{ mealId: m.id }} />)}</ul>
              : <p className={`py-4 text-sm ${MUTED}`}>No meal matches. Try another word, or check your diet and budget settings in Meal ideas.</p>}</div>
        )}
      </div>
    </Sheet>
  );
}

/** Plan meals ahead, see what each day adds up to, and turn the plan into a shopping list. */
export function PlanTab({ onGoals }: { onGoals: () => void }) {
  const { notify, user, openPro, removeWithUndo } = useApp();
  const [data, setData] = useState<MealPlanResponse | null>(() => lastAnswer('/api/nutrition/plan'));
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [adding, setAdding] = useState<{ date: string; meal: MealType } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [shop, setShop] = useState(false);
  const [got, setGot] = useState<string[]>([]);
  const today = todayLocal();
  useEffect(() => {
    let gone = false;
    apiRequest<MealPlanResponse>('/api/nutrition/plan').then((r) => { if (!gone) { setData(r); setError(null); } }).catch((e) => { if (!gone) setError(errMsg(e, 'Could not load your meal plan.')); });
    return () => { gone = true; };
  }, [nonce, user?.planTier]);
  const send = useCallback(async (key: string, path: string, method: string, body?: unknown, done?: string): Promise<boolean> => {
    setBusy(key);
    try { setData(await apiRequest<MealPlanResponse>(`/api/nutrition/plan${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) })); if (done) notify(done, 'success'); return true; }
    catch (e) { notify(errMsg(e, 'Could not change your plan.'), 'error'); return false; } finally { setBusy(null); }
  }, [notify]);
  const planned = useMemo(() => data?.days.reduce((a, d) => a + d.meals.length, 0) ?? 0, [data]);
  if (!data) return error ? <ErrorState message={error} onRetry={() => setNonce((n) => n + 1)} /> : <div className="space-y-4"><SkeletonCard lines={4} label="Loading your plan" /><SkeletonCard lines={4} /></div>;
  const isPro = data.plan === 'pro', days = showAll ? data.days : data.days.slice(0, 7);

  const remove = (m: PlannedMeal) => {
    const change = (f: (l: PlannedMeal[]) => PlannedMeal[]) => setData((p) => p && { ...p, days: p.days.map((d) => (d.date === m.date ? { ...d, meals: f(d.meals) } : d)) });
    const at = data.days.find((d) => d.date === m.date)?.meals.findIndex((x) => x.id === m.id) ?? 0;
    change((l) => l.filter((x) => x.id !== m.id));
    removeWithUndo(`${m.name} taken off your plan.`, {
      path: `/api/nutrition/plan/${m.id}`, affects: /^\/api\/(nutrition\/plan|today)/,
      restore: () => change((l) => (l.some((x) => x.id === m.id) ? l : [...l.slice(0, at), m, ...l.slice(at)])),
      failedText: `${m.name} could not be removed.`, done: () => setNonce((n) => n + 1), // the shopping list follows
    });
  };

  const Meal = (m: PlannedMeal) => (
    <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1 basis-44"><p className="text-sm font-semibold">{m.name}</p><p className={`text-xs ${MUTED}`}>{fmt(m.kcal)} kcal · {fmt(m.proteinG)} g protein · {m.servings} {m.servings === 1 ? 'serving' : 'servings'}</p></div>
      {m.loggedAt ? <span className={`inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold ${MUTED}`}><Check className="h-4 w-4" aria-hidden="true" />In your diary</span> : (
        <div className="flex items-center gap-1.5">
          {m.date === today && <button type="button" disabled={busy !== null} onClick={() => void send(m.id, `/${m.id}/log`, 'POST', undefined, `${m.name} added to your diary`)} className={`${BTN_PRIMARY} !px-3 text-xs`}>I ate this</button>}
          <button type="button" aria-label={`Less ${m.name}`} disabled={busy !== null || m.servings <= 0.5} onClick={() => void send(m.id, `/${m.id}`, 'PUT', { servings: m.servings - 0.5 })} className={ICON_BTN}><Minus className="h-4 w-4" /></button>
          <button type="button" aria-label={`More ${m.name}`} disabled={busy !== null || m.servings >= 10} onClick={() => void send(m.id, `/${m.id}`, 'PUT', { servings: m.servings + 0.5 })} className={ICON_BTN}><Plus className="h-4 w-4" /></button>
          <button type="button" aria-label={`Remove ${m.name}`} disabled={busy !== null} onClick={() => remove(m)} className={ICON_BTN}><Trash2 className="h-4 w-4" /></button>
        </div>
      )}
    </li>
  );
  const Day = (d: PlanDay) => {
    const t = expectedTotals(d), name = dayName(d.date, today), open = d.meals.length < 4 && MEAL_TYPES.some((x) => !d.meals.some((m) => m.meal === x));
    return (
      <section key={d.date} className={`${CARD} p-4 sm:p-5`} aria-label={name}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0"><h3 className="font-display text-lg font-bold">{name}</h3><p className={`text-sm ${MUTED}`}>{dayVerdict(d, data.goals)}</p></div>
          {(d.meals.length > 0 || d.logged.kcal > 0) && <p className="shrink-0 text-right font-mono-tabular text-sm font-bold">{fmt(t.kcal)} kcal<span className={`block text-xs font-medium ${MUTED}`}>{fmt(t.proteinG)} g protein</span></p>}
        </div>
        <div className="mt-2 divide-y divide-black/8 dark:divide-white/8">
          {MEAL_TYPES.filter((slot) => d.meals.some((m) => m.meal === slot)).map((slot) => {
            const items = d.meals.filter((m) => m.meal === slot);
            return (
              <div key={slot} className="py-2">
                <div className="flex items-center justify-between gap-2"><p className={`text-xs font-semibold ${MUTED}`}>{MEAL_LABELS[slot]}</p><button type="button" onClick={() => setAdding({ date: d.date, meal: slot })} aria-label={`Plan ${MEAL_LABELS[slot].toLowerCase()} for ${name}`} className="inline-flex min-h-[44px] items-center gap-1 px-2 text-xs font-semibold hover:underline"><Plus className="h-4 w-4" aria-hidden="true" />Add</button></div>
                <ul>{items.map(Meal)}</ul>
              </div>
            );
          })}
        </div>
        {open && <div role="group" aria-label="Add a meal" className="mt-3 flex flex-wrap gap-2">{MEAL_TYPES.filter((slot) => !d.meals.some((m) => m.meal === slot)).map((slot) => <button key={slot} type="button" onClick={() => setAdding({ date: d.date, meal: slot })} aria-label={`Plan ${MEAL_LABELS[slot].toLowerCase()} for ${name}`} className={BTN_GHOST}><Plus className="h-4 w-4" aria-hidden="true" />{MEAL_LABELS[slot]}</button>)}</div>}
        {open && <button type="button" disabled={busy !== null} onClick={() => (isPro ? void send(`fill${d.date}`, '/fill', 'POST', { date: d.date }, `${name} is planned. Swap anything you like.`) : openPro('meal_plan_fill'))} className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold underline-offset-2 hover:underline disabled:opacity-50">{isPro ? <Wand2 className="h-4 w-4" aria-hidden="true" /> : <Lock className="h-3.5 w-3.5" aria-hidden="true" />}{busy === `fill${d.date}` ? 'Planning…' : 'Fill the empty meals'}</button>}
      </section>
    );
  };
  return (
    <div className="space-y-4">
      {!data.goals && <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-4`}><p className="text-sm">Set your calorie goal and each day will show how close the plan gets.</p><button type="button" onClick={onGoals} className={BTN_GHOST}>Set goals</button></div>}
      {isPro && planned > 0 && (
        <div className={`${CARD} p-4`}>
          <button type="button" aria-expanded={shop} onClick={() => setShop((v) => !v)} className="flex min-h-[44px] w-full items-center justify-between text-left font-display text-base font-bold">What to cook or buy<ChevronDown className={`h-4 w-4 transition ${shop ? 'rotate-180' : ''}`} aria-hidden="true" /></button>
          {shop && (data.shopping?.length ? (
            <>
              <p className={`text-xs ${MUTED}`}>For everything planned and not eaten yet. Weights are for food ready to eat, so you need less dry rice, beans or pasta than shown.</p>
              <ul className="mt-2 grid grid-cols-1 gap-x-6 sm:grid-cols-2">{data.shopping.map((i) => <li key={i.name}><label className="flex min-h-[44px] items-center gap-3 text-sm"><input type="checkbox" checked={got.includes(i.name)} onChange={() => setGot((g) => (g.includes(i.name) ? g.filter((x) => x !== i.name) : [...g, i.name]))} className="h-4 w-4 accent-[#B7F36B]" /><span className={`min-w-0 flex-1 ${got.includes(i.name) ? 'line-through opacity-60' : ''}`}>{i.name}</span><span className={`shrink-0 font-mono-tabular text-xs ${MUTED}`}>{grams(i.grams)}</span></label></li>)}</ul>
              {data.shoppingSkipped > 0 && <p className={`mt-2 text-xs ${MUTED}`}>{data.shoppingSkipped} saved {data.shoppingSkipped === 1 ? 'meal is' : 'meals are'} not included, because we do not know the ingredients.</p>}
            </>
          ) : <p className={`text-sm ${MUTED}`}>Nothing left. Everything planned is eaten, or comes from your saved meals.</p>)}
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">{days.map(Day)}</div>
      {data.days.length > days.length && <button type="button" onClick={() => setShowAll(true)} className={BTN_GHOST}>Show next week</button>}
      {!isPro && <div className={`${CARD} space-y-3 p-5`}><p className="text-sm font-semibold">Plan two weeks instead of three days</p><p className={`text-sm ${MUTED}`}>Pro also fills a day to match your goals, and lists everything you need to cook or buy.</p><button type="button" onClick={() => openPro('meal_plan')} className={BTN_PRIMARY}>See what Pro adds</button></div>}
      {error && <p role="status" className={`text-xs ${MUTED}`}>Could not refresh your plan.</p>}
      {adding && <Picker meal={adding.meal} isPro={isPro} label={`${MEAL_LABELS[adding.meal]}, ${dayName(adding.date, today)}`} onClose={() => setAdding(null)} onPick={(b) => send('add', '', 'POST', { ...adding, ...b })} />}
    </div>
  );
}

/** On the diary: what was planned for this day and is not eaten yet. */
export function PlannedToday({ refreshKey, onLogged }: { refreshKey: string; onLogged: (r: { entries: FoodEntry[]; totals: Macros }) => void }) {
  const { notify } = useApp();
  const [items, setItems] = useState<PlannedMeal[]>([]);
  const [busy, setBusy] = useState(false);
  const today = todayLocal();
  useEffect(() => {
    let gone = false;
    apiRequest<MealPlanResponse>('/api/nutrition/plan').then((r) => { if (!gone) setItems(r.days.find((d) => d.date === today)?.meals.filter((m) => !m.loggedAt) ?? []); }).catch(() => undefined);
    return () => { gone = true; };
  }, [refreshKey, today]);
  if (!items.length) return null;
  const eat = async (m: PlannedMeal) => {
    setBusy(true);
    try { const r = await apiRequest<{ diary: { entries: FoodEntry[]; totals: Macros } }>(`/api/nutrition/plan/${m.id}/log`, { method: 'POST' }); onLogged(r.diary); setItems((p) => p.filter((x) => x.id !== m.id)); notify(`${m.name} added to ${MEAL_LABELS[m.meal]}`, 'success'); }
    catch (e) { notify(errMsg(e, 'Could not add this meal.'), 'error'); } finally { setBusy(false); }
  };
  return (
    <section className={`${CARD} p-4`} aria-label="Planned for today">
      <h3 className="font-display text-base font-bold">Planned for today</h3>
      <ul className="divide-y divide-black/8 dark:divide-white/8">{items.map((m) => <li key={m.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><span className="block text-sm font-semibold">{m.name}</span><span className={`block text-xs ${MUTED}`}>{MEAL_LABELS[m.meal]} · {fmt(m.kcal)} kcal</span></span><button type="button" disabled={busy} onClick={() => void eat(m)} className={BTN_GHOST}>I ate this</button></li>)}</ul>
    </section>
  );
}

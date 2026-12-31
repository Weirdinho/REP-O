import { SEED_MEALS, SEED_MEALS_BY_ID } from '../../data/meals.ts';
import { MEAL_TYPES, type Macros, type MealType } from '../../types/nutrition.ts';
import { MAX_PER_SLOT, PLAN_DAYS, dayOf, expectedTotals, shoppingList, type MealPlanResponse, type PlannedMeal } from '../../utils/mealPlan.ts';
import { recommendMeals } from '../../utils/mealRecommender.ts';
import { sumMacros } from '../../utils/nutritionMath.ts';
import { addDays, dayDiff } from '../../utils/tz.ts';
import type { AuthedRequest } from '../auth.ts';
import { FoodEntryModel, MealFavoriteModel, MealPlanModel, NutritionGoalModel, SavedMealModel, toPlain } from '../models/index.ts';
import { localToday } from '../services/adaptiveTraining.ts';
import { afterNutritionLog } from '../services/engagement.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';
import { sampleExpiry } from './helpers.ts';
import { goalFrom, loadPrefs } from './mealController.ts';
import { dayLog } from './nutritionController.ts';

const round1 = (n: number) => Math.round(n * 10) / 10;
const maxDays = (isPro: boolean) => (isPro ? PLAN_DAYS.pro : PLAN_DAYS.free);
const isDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && addDays(d, 0) === d;
const scale = (m: Macros, k: number): Macros => ({ kcal: Math.round(m.kcal * k), proteinG: round1(m.proteinG * k), carbsG: round1(m.carbsG * k), fatG: round1(m.fatG * k) });

const out = (doc: unknown): PlannedMeal => {
  const p = toPlain<any>(doc);
  return { id: p.id, date: p.date, meal: p.meal, source: p.source, refId: p.refId, name: p.name, servings: p.servings, kcal: p.kcal, proteinG: p.proteinG, carbsG: p.carbsG, fatG: p.fatG, ...(p.loggedAt ? { loggedAt: new Date(p.loggedAt).toISOString() } : {}) };
};

/** A day that can still be planned: today up to the plan's limit, counted in the person's own time zone. */
async function plannable(req: AuthedRequest, value: unknown): Promise<string> {
  const user = req.authUser!, isPro = user.planTier === 'pro', today = await localToday(user.id);
  const date = text(value, 10);
  if (!isDate(date)) throw new HttpError(400, 'Please choose a valid date.');
  const ahead = dayDiff(today, date);
  if (ahead < 0) throw new HttpError(400, 'You can only plan today or later.');
  if (ahead >= maxDays(isPro)) {
    if (!isPro && ahead < PLAN_DAYS.pro) throw new HttpError(403, `The free plan covers ${PLAN_DAYS.free} days ahead. REPWISE Pro plans two weeks.`, { upgradeRequired: true, code: 'PRO_REQUIRED', feature: 'Two-week meal plan' });
    throw new HttpError(400, `You can plan up to ${maxDays(isPro)} days ahead.`);
  }
  return date;
}

async function planResponse(req: AuthedRequest, from: string, count: number): Promise<MealPlanResponse> {
  const user = req.authUser!, isPro = user.planTier === 'pro', to = addDays(from, count - 1);
  const [docs, entries, goal] = await Promise.all([
    MealPlanModel.find({ userId: user.id, date: { $gte: from, $lte: to } }).sort({ date: 1, createdAt: 1 }).limit(500),
    FoodEntryModel.find({ userId: user.id, date: { $gte: from, $lte: to } }).select('date kcal proteinG carbsG fatG').limit(2000).lean(),
    NutritionGoalModel.findById(user.id).select('calorieTarget proteinG carbsG fatG').lean(),
  ]);
  const planned = docs.map(out);
  const order = (m: PlannedMeal) => MEAL_TYPES.indexOf(m.meal);
  const days = Array.from({ length: count }, (_, i) => {
    const date = addDays(from, i);
    return dayOf(date, planned.filter((p) => p.date === date).sort((a, b) => order(a) - order(b)), sumMacros(entries.filter((e) => e.date === date)));
  });
  const shop = isPro ? shoppingList(planned, (id) => SEED_MEALS_BY_ID.get(id)) : null;
  return {
    plan: isPro ? 'pro' : 'free', from, days,
    goals: goal ? { calorieTarget: goal.calorieTarget, proteinG: goal.proteinG, carbsG: goal.carbsG, fatG: goal.fatG } : null,
    maxDays: maxDays(isPro), shopping: shop?.items ?? null, shoppingSkipped: shop?.skipped ?? 0,
    proLocked: isPro ? [] : ['two_week_plan', 'fill_day', 'shopping_list', 'saved_meals'],
  };
}
const windowOf = async (req: AuthedRequest) => planResponse(req, await localToday(req.authUser!.id), maxDays(req.authUser!.planTier === 'pro'));

export const getMealPlan = route(async (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.json(await windowOf(req));
});

export const addPlannedMeal = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!, b = req.body ?? {};
  const date = await plannable(req, b.date), meal = oneOf(b.meal, MEAL_TYPES, 'meal');
  const servings = numberInRange(b.servings ?? 1, 0.25, 10, 'Servings');
  let item: { source: 'recipe' | 'saved'; refId: string; name: string; per: Macros };
  if (b.savedMealId) {
    if (user.planTier !== 'pro') throw new HttpError(403, 'Saved meals are part of REPWISE Pro.', { upgradeRequired: true, code: 'PRO_REQUIRED', feature: 'Saved meals' });
    const saved: any = await SavedMealModel.findOne({ _id: text(b.savedMealId, 80), userId: user.id }).lean();
    if (!saved) throw new HttpError(404, 'Saved meal not found.');
    item = { source: 'saved', refId: String(saved._id), name: saved.name, per: sumMacros(saved.items) };
  } else {
    const recipe = SEED_MEALS_BY_ID.get(text(b.mealId, 80));
    if (!recipe) throw new HttpError(404, 'That meal could not be found.');
    item = { source: 'recipe', refId: recipe.id, name: recipe.name, per: recipe.perServing };
  }
  if ((await MealPlanModel.countDocuments({ userId: user.id, date, meal })) >= MAX_PER_SLOT) throw new HttpError(400, `You can plan up to ${MAX_PER_SLOT} items for one meal.`);
  const doc = await MealPlanModel.create({ userId: user.id, date, meal, source: item.source, refId: item.refId, name: item.name, servings, ...scale(item.per, servings), expiresAt: await sampleExpiry(user) });
  res.status(201).json({ planned: out(doc), ...(await windowOf(req)) });
});

const mine = async (req: AuthedRequest) => {
  const doc = await MealPlanModel.findOne({ _id: text(req.params.id, 80), userId: req.authUser!.id });
  if (!doc) throw new HttpError(404, 'That planned meal could not be found.');
  return doc;
};

export const updatePlannedMeal = route(async (req: AuthedRequest, res) => {
  const doc = await mine(req), b = req.body ?? {};
  if (doc.loggedAt) throw new HttpError(409, 'This meal is already in your diary. Change it there.');
  if (b.date !== undefined) doc.date = await plannable(req, b.date);
  if (b.meal !== undefined) doc.meal = oneOf(b.meal, MEAL_TYPES, 'meal');
  if (b.servings !== undefined) {
    const servings = numberInRange(b.servings, 0.25, 10, 'Servings');
    doc.set({ ...scale({ kcal: doc.kcal, proteinG: doc.proteinG, carbsG: doc.carbsG, fatG: doc.fatG }, servings / doc.servings), servings });
  }
  await doc.save();
  res.json({ planned: out(doc), ...(await windowOf(req)) });
});

export const deletePlannedMeal = route(async (req: AuthedRequest, res) => {
  await (await mine(req)).deleteOne();
  res.json(await windowOf(req));
});

/** Moves a planned meal into the diary. Claimed first, so two taps can never add it twice. */
export const logPlannedMeal = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!, existing = await mine(req);
  if (existing.date > (await localToday(user.id))) throw new HttpError(400, 'You can add this to your diary on the day itself.');
  const doc = await MealPlanModel.findOneAndUpdate({ _id: existing._id, userId: user.id, loggedAt: { $exists: false } }, { $set: { loggedAt: new Date() } }, { returnDocument: 'after' });
  if (!doc) throw new HttpError(409, 'This meal is already in your diary.');
  const recipe = doc.source === 'recipe' ? SEED_MEALS_BY_ID.get(doc.refId) : undefined;
  const gramsPer = recipe ? Math.max(1, round1(recipe.ingredients.reduce((a, i) => a + i.grams, 0))) : 100;
  try {
    await FoodEntryModel.create({
      userId: user.id, date: doc.date, meal: doc.meal, name: doc.name.slice(0, 120), servingLabel: (recipe?.servingLabel ?? '1 saved meal').slice(0, 80), servingGrams: gramsPer, quantity: doc.servings, grams: round1(gramsPer * doc.servings),
      kcal: doc.kcal, proteinG: doc.proteinG, carbsG: doc.carbsG, fatG: doc.fatG,
    });
  } catch (err) {
    await MealPlanModel.updateOne({ _id: doc._id }, { $unset: { loggedAt: '' } });
    throw err;
  }
  void afterNutritionLog(user.id);
  res.status(201).json({ planned: out(doc), diary: await dayLog(user.id, doc.date), ...(await windowOf(req)) });
});

/** Pro: fills the empty meals of one day from the recipes, respecting diet, allergies, budget and what is already planned or eaten. */
export const fillPlanDay = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!, date = await plannable(req, req.body?.date);
  const [prefs, favs, goals, week, entries] = await Promise.all([
    loadPrefs(user.id),
    MealFavoriteModel.find({ userId: user.id }).select('mealId').lean(),
    NutritionGoalModel.findById(user.id).lean(),
    MealPlanModel.find({ userId: user.id, date: { $gte: addDays(date, -3), $lte: addDays(date, 3) } }),
    FoodEntryModel.find({ userId: user.id, date }).select('meal kcal proteinG carbsG fatG').lean(),
  ]);
  const near = week.map(out), today = near.filter((p) => p.date === date);
  const used = new Set(near.filter((p) => p.source === 'recipe').map((p) => p.refId));
  // Main ingredients already on this day, so a filled day does not repeat the same food.
  const main = (id: string) => SEED_MEALS_BY_ID.get(id)?.ingredients.filter((i) => i.grams >= 80).map((i) => i.foodId) ?? [];
  const eaten = new Set(today.flatMap((p) => main(p.refId)));
  const filled = new Set<MealType>([...today.map((p) => p.meal), ...entries.map((e) => e.meal as MealType)]);
  const open = MEAL_TYPES.filter((m) => !filled.has(m));
  if (!open.length) throw new HttpError(400, 'Every meal on this day already has something.');
  let have = expectedTotals(dayOf(date, today, sumMacros(entries)));
  const expiresAt = await sampleExpiry(user), docs: any[] = [];
  for (const meal of open) {
    const remaining = goals ? { kcal: Math.max(0, goals.calorieTarget - have.kcal), proteinG: Math.max(0, goals.proteinG - have.proteinG), carbsG: Math.max(0, goals.carbsG - have.carbsG), fatG: Math.max(0, goals.fatG - have.fatG) } : null;
    const pick = (meals: typeof SEED_MEALS) => recommendMeals({
      meals, mealType: meal, date, goal: goalFrom(goals?.objective, user.profile.goal), remaining, loggedTypes: [...filled], prefs, favorites: new Set(favs.map((f) => f.mealId)),
      lastShownDaysAgo: new Map(), shownCount: new Map(), exclude: used, personalised: true, usePantry: true, limit: 1,
    }).recommendations[0];
    const best = pick(SEED_MEALS.filter((m) => !main(m.id).some((f) => eaten.has(f)))) ?? pick(SEED_MEALS);
    filled.add(meal);
    if (!best) continue;
    used.add(best.meal.id);
    for (const f of main(best.meal.id)) eaten.add(f);
    have = sumMacros([have, best.scaled]);
    docs.push({ userId: user.id, date, meal, source: 'recipe', refId: best.meal.id, name: best.meal.name, servings: best.servings, ...best.scaled, kcal: Math.round(best.scaled.kcal), expiresAt });
  }
  if (!docs.length) throw new HttpError(400, 'No recipe fits your diet, allergy and budget settings. Loosen one of them or add meals yourself.');
  for (const d of docs) await MealPlanModel.create(d);
  res.status(201).json({ added: docs.length, ...(await windowOf(req)) });
});

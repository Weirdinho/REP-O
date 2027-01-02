import { afterNutritionLog } from '../services/engagement.ts';
import { SEED_MEALS, SEED_MEALS_BY_ID } from '../../data/meals.ts';
import { ALLERGENS, DIET_OPTIONS } from '../../types/meals.ts';
import type { Allergen, DietTag, Meal, MealPreferences, MealRecommendationResponse } from '../../types/meals.ts';
import type { MealType } from '../../types/nutrition.ts';
import { MEAL_TYPES } from '../../types/nutrition.ts';
import { DEFAULT_PREFERENCES, isEligible, recommendMeals, type MealGoal } from '../../utils/mealRecommender.ts';
import { sumMacros } from '../../utils/nutritionMath.ts';
import { dayDiff } from '../../utils/tz.ts';
import type { AuthedRequest } from '../auth.ts';
import { FoodEntryModel, MealFavoriteModel, MealPreferenceModel, MealShownModel, NutritionGoalModel } from '../models/index.ts';
import { planLimits } from '../services/entitlements.ts';
import { addToDiary } from '../services/diary.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';
import { entryOut, validDate } from './nutritionController.ts';

const DIET_IDS = new Set<string>(DIET_OPTIONS.map((d) => d.id));
const ALLERGEN_IDS = new Set<string>(ALLERGENS.map((a) => a.id));
const round1 = (n: number) => Math.round(n * 10) / 10;

export async function loadPrefs(userId: string): Promise<MealPreferences> {
  const doc = await MealPreferenceModel.findById(userId).lean();
  if (!doc) return { ...DEFAULT_PREFERENCES };
  return {
    diets: (doc.diets ?? []) as DietTag[],
    allergens: (doc.allergens ?? []) as Allergen[],
    dislikes: doc.dislikes ?? [],
    pantry: doc.pantry ?? [],
    maxCostTier: (doc.maxCostTier ?? 3) as 1 | 2 | 3,
  };
}

const list = (v: unknown, max: number, each: number): string[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => text(x, each).toLowerCase()).filter(Boolean))].slice(0, max) : [];

export const getMealPreferences = route(async (req: AuthedRequest, res) => {
  res.json({ preferences: await loadPrefs(req.authUser!.id) });
});

export const saveMealPreferences = route(async (req: AuthedRequest, res) => {
  const b = req.body ?? {};
  const set: Record<string, unknown> = { updatedAt: new Date() };
  if (b.diets !== undefined) set.diets = (Array.isArray(b.diets) ? b.diets : []).filter((d: string) => DIET_IDS.has(d));
  if (b.allergens !== undefined) set.allergens = (Array.isArray(b.allergens) ? b.allergens : []).filter((a: string) => ALLERGEN_IDS.has(a));
  if (b.dislikes !== undefined) set.dislikes = list(b.dislikes, 30, 40);
  if (b.pantry !== undefined) set.pantry = list(b.pantry, 40, 40);
  if (b.maxCostTier !== undefined) set.maxCostTier = Math.round(numberInRange(b.maxCostTier, 1, 3, 'Budget level'));
  await MealPreferenceModel.updateOne({ _id: req.authUser!.id }, { $set: set }, { upsert: true, runValidators: true });
  res.json({ preferences: await loadPrefs(req.authUser!.id) });
});

async function favoriteIds(userId: string): Promise<Set<string>> {
  return new Set((await MealFavoriteModel.find({ userId }).select('mealId').lean()).map((f) => f.mealId));
}

export const getMealFavorites = route(async (req: AuthedRequest, res) => {
  const ids = await MealFavoriteModel.find({ userId: req.authUser!.id }).sort({ createdAt: -1 }).limit(500).select('mealId').lean();
  res.json({ meals: ids.map((f) => SEED_MEALS_BY_ID.get(f.mealId)).filter(Boolean) });
});

export const setMealFavorite = route(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (!SEED_MEALS_BY_ID.has(id)) throw new HttpError(404, 'That meal could not be found.');
  const on = req.body?.favorite !== false;
  if (on) await MealFavoriteModel.updateOne({ userId: req.authUser!.id, mealId: id }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  else await MealFavoriteModel.deleteOne({ userId: req.authUser!.id, mealId: id });
  res.json({ mealId: id, favorite: on });
});

export const browseMeals = route(async (req: AuthedRequest, res) => {
  const prefs = await loadPrefs(req.authUser!.id);
  const mealType = MEAL_TYPES.includes(req.query.mealType as MealType) ? (req.query.mealType as MealType) : undefined;
  const q = text(req.query.q, 60).toLowerCase();
  const diet = DIET_IDS.has(String(req.query.diet)) ? (String(req.query.diet) as DietTag) : undefined;
  const maxCost = Math.min(prefs.maxCostTier, Math.max(1, Number(req.query.maxCost) || 3));
  const meals = SEED_MEALS.filter(
    (m) =>
      isEligible(m, { ...prefs, maxCostTier: maxCost as 1 | 2 | 3 }, mealType) &&
      (!diet || m.diets.includes(diet)) &&
      (!q || `${m.name} ${m.summary} ${m.ingredients.map((i) => i.name).join(' ')}`.toLowerCase().includes(q)),
  );
  res.json({ meals });
});

export const getMeal = route(async (req: AuthedRequest, res) => {
  const meal = SEED_MEALS_BY_ID.get(String(req.params.id));
  if (!meal) throw new HttpError(404, 'That meal could not be found.');
  res.json({ meal });
});

export function goalFrom(objective: string | undefined, profileGoal: string): MealGoal {
  if (objective === 'lose' || objective === 'gain' || objective === 'maintain') return objective;
  if (profileGoal === 'Fat loss') return 'lose';
  if (profileGoal === 'Muscle building' || profileGoal === 'Strength') return 'gain';
  return 'maintain';
}

export const getRecommendations = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const isPro = user.planTier === 'pro';
  const mealType = oneOf(req.query.mealType ?? 'lunch', MEAL_TYPES, 'meal type');
  const date = validDate(req.query.date);
  const limit = Math.min(isPro ? planLimits.mealIdeas.pro : planLimits.mealIdeas.free, Math.max(1, Number(req.query.limit) || planLimits.mealIdeas.free));
  const exclude = new Set(String(req.query.exclude ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 60));

  const [prefs, favorites, goalsDoc, shown] = await Promise.all([
    loadPrefs(user.id),
    favoriteIds(user.id),
    NutritionGoalModel.findById(user.id).lean(),
    MealShownModel.find({ userId: user.id, date: { $lt: date } }).select('mealId date').lean(),
  ]);
  const dayEntries = (await FoodEntryModel.find({ userId: user.id, date })).map(entryOut);
  const totals = sumMacros(dayEntries);

  const hasGoals = Boolean(goalsDoc);
  const remaining = goalsDoc
    ? {
        kcal: Math.max(0, goalsDoc.calorieTarget - totals.kcal),
        proteinG: Math.max(0, goalsDoc.proteinG - totals.proteinG),
        carbsG: Math.max(0, goalsDoc.carbsG - totals.carbsG),
        fatG: Math.max(0, goalsDoc.fatG - totals.fatG),
      }
    : null;

  const lastShownDaysAgo = new Map<string, number>();
  const shownCount = new Map<string, number>();
  for (const s of shown) {
    const ago = dayDiff(s.date, date);
    if (ago < 1 || ago > 30) continue;
    lastShownDaysAgo.set(s.mealId, Math.min(lastShownDaysAgo.get(s.mealId) ?? 99, ago));
    shownCount.set(s.mealId, (shownCount.get(s.mealId) ?? 0) + 1);
  }

  const { recommendations, target } = recommendMeals({
    meals: SEED_MEALS,
    mealType,
    date,
    goal: goalFrom(goalsDoc?.objective, user.profile.goal),
    remaining,
    loggedTypes: [...new Set(dayEntries.map((e) => e.meal))],
    prefs,
    favorites,
    lastShownDaysAgo,
    shownCount,
    exclude,
    personalised: true,
    usePantry: isPro,
    limit,
  });

  if (recommendations.length) {
    await MealShownModel.bulkWrite(
      recommendations.map((r) => ({ updateOne: { filter: { userId: user.id, mealId: r.meal.id, date }, update: { $setOnInsert: { createdAt: new Date() } }, upsert: true } })),
      { ordered: false },
    ).catch(() => undefined);
  }
  const out: MealRecommendationResponse = {
    mealType,
    date,
    personalised: true,
    pantryMatching: isPro,
    remaining: remaining ? { ...remaining, hasGoals } : null,
    slotTarget: target,
    recommendations,
    preferences: prefs,
  };
  res.json(out);
});

/** Logs a recommended meal as one food-log entry (editable like any other entry). Free, like the rest of basic food logging. */
export const logMeal = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const meal: Meal | undefined = SEED_MEALS_BY_ID.get(String(req.params.id));
  if (!meal) throw new HttpError(404, 'That meal could not be found.');
  const b = req.body ?? {};
  const date = validDate(b.date);
  const mealType = oneOf(b.meal, MEAL_TYPES, 'meal');
  const servings = numberInRange(b.servings ?? 1, 0.25, 10, 'Servings');
  const gramsPer = meal.ingredients.reduce((s, i) => s + i.grams, 0);
  const [entry] = await addToDiary(user.id, date, [{
    meal: mealType,
    name: meal.name.slice(0, 120),
    servingLabel: meal.servingLabel.slice(0, 80),
    servingGrams: Math.max(1, round1(gramsPer)),
    quantity: servings,
    grams: round1(Math.max(1, gramsPer) * servings),
    kcal: Math.round(meal.perServing.kcal * servings),
    proteinG: round1(meal.perServing.proteinG * servings),
    carbsG: round1(meal.perServing.carbsG * servings),
    fatG: round1(meal.perServing.fatG * servings),
  }]);
  const docs = await FoodEntryModel.find({ userId: user.id, date }).sort({ createdAt: 1 });
  const entries = docs.map(entryOut);
  void afterNutritionLog(user.id);
  res.status(201).json({ entry: entryOut(entry), date, entries, totals: sumMacros(entries) });
});

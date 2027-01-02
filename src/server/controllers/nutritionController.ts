import { isYmd } from '../../utils/tz.ts';
import { afterNutritionLog } from '../services/engagement.ts';
import type {
  Food,
  FoodEntry,
  Macros,
  MealType,
  NutritionGoals,
  NutritionInsight,
  NutritionSummary,
  NutritionSummaryDay,
  SavedMeal,
} from '../../types/nutrition.ts';
import { MEAL_TYPES, OIL_LEVELS, type OilLevel } from '../../types/nutrition.ts';
import { SEED_FOODS, searchFoods } from '../../data/foods.ts';
import { adjustForOil, calculateTargets, macrosForPortion, shiftDate, sumMacros } from '../../utils/nutritionMath.ts';
import type { AuthedRequest } from '../auth.ts';
import {
  CustomFoodModel,
  FoodEntryModel,
  NutritionGoalModel,
  SavedMealModel,
  WaterLogModel,
  newId,
  toPlain,
} from '../models/index.ts';
import { listUserMeasurements, listUserSessions } from '../repository.ts';
import { applySuggestion, getAdaptive, noteManualChange, snoozeSuggestion, undoLastChange } from '../services/adaptiveNutrition.ts';
import { addToDiary } from '../services/diary.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';
import { today } from './helpers.ts';

const SEED_BY_ID = new Map(SEED_FOODS.map((f) => [f.id, f]));
const round1 = (n: number) => Math.round(n * 10) / 10;

export function validDate(value: unknown, allowFuture = false): string {
  const d = typeof value === 'string' && value ? value : today();
  if (!isYmd(d)) throw new HttpError(400, 'Please choose a valid date.');
  // Clients send their local date, which can be a day ahead of the server's UTC date.
  if (!allowFuture && d > shiftDate(today(), 1)) throw new HttpError(400, 'You cannot log food for a future date.');
  return d;
}

const mealOf = (v: unknown): MealType => oneOf(v, MEAL_TYPES, 'meal');

export function entryOut(doc: unknown): FoodEntry {
  const e = toPlain<FoodEntry & { createdAt?: unknown }>(doc);
  const { createdAt, ...rest } = e;
  return rest as FoodEntry;
}

export function customFoodOut(doc: any): Food {
  const p = toPlain<any>(doc);
  return {
    id: p.id,
    name: p.name,
    category: 'My foods',
    region: 'international',
    per100g: { kcal: p.per100g.kcal, proteinG: p.per100g.proteinG, carbsG: p.per100g.carbsG, fatG: p.per100g.fatG },
    servings: [
      { label: `${p.servingLabel}`, grams: p.servingGrams },
      { label: '100 g', grams: 100 },
    ],
    defaultServing: 0,
    isCustom: true,
    source: 'Added by you',
  };
}

export async function findFood(userId: string, foodId: unknown): Promise<Food> {
  const id = text(foodId, 80);
  const seed = SEED_BY_ID.get(id);
  if (seed) return seed;
  const custom = await CustomFoodModel.findOne({ _id: id, userId });
  if (!custom) throw new HttpError(404, 'That food could not be found.');
  return customFoodOut(custom);
}

export async function dayLog(userId: string, date: string) {
  const docs = await FoodEntryModel.find({ userId, date }).sort({ createdAt: 1 }).limit(500);
  const entries = docs.map(entryOut);
  return { date, entries, totals: sumMacros(entries) };
}

const goalsOut = (doc: unknown): NutritionGoals | null => {
  if (!doc) return null;
  const { id, updatedAt, ...rest } = toPlain<Record<string, any>>(doc);
  return { ...rest, updatedAt: new Date(updatedAt).toISOString() } as NutritionGoals;
};
const getGoals = async (userId: string) => goalsOut(await NutritionGoalModel.findById(userId));

// ---------- GOALS ----------
export const getNutritionGoals = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const goals = await getGoals(user.id);
  const measurements = await listUserMeasurements(user.id);
  const latest = measurements.at(-1);
  res.json({
    goals,
    suggestion: {
      age: user.profile.age || undefined,
      heightCm: user.profile.heightCm || undefined,
      weightKg: latest?.weightKg ?? (user.profile.weightKg || undefined),
    },
  });
});

function parseGoalInput(body: any) {
  return {
    sex: oneOf(body.sex, ['male', 'female'] as const, 'sex'),
    age: numberInRange(body.age, 14, 100, 'Age'),
    heightCm: numberInRange(body.heightCm, 100, 250, 'Height (cm)'),
    weightKg: numberInRange(body.weightKg, 25, 350, 'Weight (kg)'),
    activity: oneOf(body.activity, ['sedentary', 'light', 'moderate', 'active', 'very_active'] as const, 'activity level'),
    objective: oneOf(body.objective, ['lose', 'maintain', 'gain'] as const, 'objective'),
  };
}

export const previewNutritionGoals = route(async (req: AuthedRequest, res) => {
  res.json({ targets: calculateTargets(parseGoalInput(req.body ?? {})) });
});

export const saveNutritionGoals = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const input = parseGoalInput(body);
  const calc = calculateTargets(input);
  let targets = { calorieTarget: calc.calorieTarget, proteinG: calc.proteinG, carbsG: calc.carbsG, fatG: calc.fatG };
  let manual = false;
  if (body.manual && typeof body.manual === 'object') {
    manual = true;
    targets = {
      calorieTarget: Math.round(numberInRange(body.manual.calorieTarget, 800, 8000, 'Calorie target')),
      proteinG: Math.round(numberInRange(body.manual.proteinG, 0, 600, 'Protein (g)')),
      carbsG: Math.round(numberInRange(body.manual.carbsG, 0, 1200, 'Carbohydrate (g)')),
      fatG: Math.round(numberInRange(body.manual.fatG, 0, 500, 'Fat (g)')),
    };
  }
  const previous = await NutritionGoalModel.findById(user.id).select('calorieTarget').lean<{ calorieTarget: number }>();
  const saved = await NutritionGoalModel.findOneAndUpdate(
    { _id: user.id },
    { $set: { ...input, ...targets, manual, bmr: calc.bmr, tdee: calc.tdee, updatedAt: new Date() } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );
  if (previous && previous.calorieTarget !== targets.calorieTarget) await noteManualChange(user.id, previous.calorieTarget, targets.calorieTarget);
  res.json({ goals: goalsOut(await NutritionGoalModel.findById(user.id)) });
});

// ---------- ADAPTIVE TARGET ----------
export const getAdaptiveTarget = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  res.json(await getAdaptive(user.id, user.profile?.targetWeightKg));
});
export const applyAdaptiveTarget = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  await applySuggestion(user.id, req.body?.newTarget);
  res.json(await getAdaptive(user.id, user.profile?.targetWeightKg));
});
export const snoozeAdaptiveTarget = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  await snoozeSuggestion(user.id);
  res.json(await getAdaptive(user.id, user.profile?.targetWeightKg));
});
export const undoAdaptiveTarget = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  await undoLastChange(user.id);
  res.json(await getAdaptive(user.id, user.profile?.targetWeightKg));
});

// ---------- FOODS ----------
export const searchNutritionFoods = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const q = text(req.query.q, 80);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
  const customs = (await CustomFoodModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(500)).map(customFoodOut);
  const pool = [...customs, ...SEED_FOODS];
  res.json({ foods: searchFoods(pool, q, limit) });
});

export const recentNutritionFoods = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const recent = await FoodEntryModel.find({ userId: user.id, foodId: { $exists: true, $ne: null } })
    .sort({ createdAt: -1 })
    .limit(80)
    .select('foodId');
  const ids = [...new Set(recent.map((r) => String(r.foodId)))].slice(0, 15);
  const foods: Food[] = [];
  const customIds = ids.filter((id) => !SEED_BY_ID.has(id));
  const customs = new Map(
    (await CustomFoodModel.find({ userId: user.id, _id: { $in: customIds } })).map((c) => [String(c._id), customFoodOut(c)]),
  );
  for (const id of ids) {
    const f = SEED_BY_ID.get(id) ?? customs.get(id);
    if (f) foods.push(f);
  }
  res.json({ foods });
});

export const createCustomFood = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const name = text(body.name, 80);
  if (name.length < 2) throw new HttpError(400, 'Please give the food a name.');
  if ((await CustomFoodModel.countDocuments({ userId: user.id })) >= 300) {
    throw new HttpError(400, 'You have reached the limit of 300 custom foods. Delete some to add more.');
  }
  const servingGrams = numberInRange(body.servingGrams, 1, 5000, 'Serving size (g)');
  const per = {
    kcal: numberInRange(body.kcal, 0, 5000, 'Calories'),
    proteinG: numberInRange(body.proteinG ?? 0, 0, 500, 'Protein (g)'),
    carbsG: numberInRange(body.carbsG ?? 0, 0, 1000, 'Carbohydrate (g)'),
    fatG: numberInRange(body.fatG ?? 0, 0, 500, 'Fat (g)'),
  };
  const f = 100 / servingGrams;
  const doc = await CustomFoodModel.create({
    userId: user.id,
    name,
    servingLabel: text(body.servingLabel, 60) || `1 serving (${servingGrams} g)`,
    servingGrams,
    per100g: {
      kcal: round1(per.kcal * f),
      proteinG: round1(per.proteinG * f),
      carbsG: round1(per.carbsG * f),
      fatG: round1(per.fatG * f),
    },
  });
  res.status(201).json({ food: customFoodOut(doc) });
});

export const deleteCustomFood = route(async (req: AuthedRequest, res) => {
  const result = await CustomFoodModel.deleteOne({ _id: String(req.params.id), userId: req.authUser!.id });
  if (!result.deletedCount) throw new HttpError(404, 'Custom food not found.');
  res.json({ ok: true });
});

// ---------- DIARY ----------
export const getNutritionLog = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const date = validDate(req.query.date, true);
  res.json({ ...(await dayLog(user.id, date)), goals: await getGoals(user.id) });
});

/** 'less' or 'more', and only for dishes where it applies. */
function oilOf(v: unknown, food: Food): Exclude<OilLevel, 'usual'> | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const level = oneOf(v, OIL_LEVELS, 'oil amount');
  return level === 'usual' || !food.oilVaries ? undefined : level;
}

async function portionFromBody(userId: string, body: any, existingFood?: Food) {
  const food = existingFood ?? (await findFood(userId, body.foodId));
  const servingGrams = numberInRange(body.servingGrams, 0.1, 10000, 'Serving size (g)');
  const quantity = numberInRange(body.quantity ?? 1, 0.05, 100, 'Quantity');
  return {
    food,
    servingGrams,
    quantity,
    servingLabel: text(body.servingLabel, 80) || `${servingGrams} g`,
    oil: oilOf(body.oil, food),
    macros: macrosForPortion(adjustForOil(food, oilOf(body.oil, food)), servingGrams, quantity),
  };
}

export const addNutritionEntry = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const date = validDate(body.date);
  const meal = mealOf(body.meal);
  const p = await portionFromBody(user.id, body);
  const [entry] = await addToDiary(user.id, date, [{
    meal,
    foodId: p.food.id,
    name: p.food.name,
    servingLabel: p.servingLabel,
    servingGrams: p.servingGrams,
    quantity: p.quantity,
    grams: round1(p.servingGrams * p.quantity),
    ...(p.oil ? { oil: p.oil } : {}),
    ...p.macros,
  }]);
  void afterNutritionLog(user.id);
  res.status(201).json({ entry: entryOut(entry), ...(await dayLog(user.id, date)) });
});

export const updateNutritionEntry = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const entry = await FoodEntryModel.findOne({ _id: String(req.params.id), userId: user.id });
  if (!entry) throw new HttpError(404, 'That entry could not be found.');
  if (body.meal !== undefined) entry.meal = mealOf(body.meal);
  const servingGrams = body.servingGrams !== undefined ? numberInRange(body.servingGrams, 0.1, 10000, 'Serving size (g)') : entry.servingGrams;
  const quantity = body.quantity !== undefined ? numberInRange(body.quantity, 0.05, 100, 'Quantity') : entry.quantity;
  if (body.servingLabel !== undefined) entry.servingLabel = text(body.servingLabel, 80) || entry.servingLabel;
  const seedFood = entry.foodId ? SEED_BY_ID.get(entry.foodId) : undefined;
  const oil = body.oil !== undefined && seedFood ? oilOf(body.oil, seedFood) : entry.oil ?? undefined;
  const oilChanged = (oil ?? null) !== (entry.oil ?? null);
  if (servingGrams !== entry.servingGrams || quantity !== entry.quantity || oilChanged) {
    entry.oil = oil;
    let per100: Macros | null = null;
    if (seedFood) per100 = adjustForOil(seedFood, oil).per100g;
    else if (entry.foodId) {
      const c = await CustomFoodModel.findOne({ _id: entry.foodId, userId: user.id });
      if (c) per100 = customFoodOut(c).per100g;
    }
    if (!per100 && entry.grams > 0) {
      // Food no longer exists (deleted custom food): scale from the saved entry.
      const k = 100 / entry.grams;
      per100 = { kcal: entry.kcal * k, proteinG: entry.proteinG * k, carbsG: entry.carbsG * k, fatG: entry.fatG * k };
    }
    const m = macrosForPortion({ per100g: per100! }, servingGrams, quantity);
    entry.servingGrams = servingGrams;
    entry.quantity = quantity;
    entry.grams = round1(servingGrams * quantity);
    entry.kcal = m.kcal;
    entry.proteinG = m.proteinG;
    entry.carbsG = m.carbsG;
    entry.fatG = m.fatG;
  }
  await entry.save();
  res.json({ entry: entryOut(entry), ...(await dayLog(user.id, entry.date)) });
});

export const deleteNutritionEntry = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const entry = await FoodEntryModel.findOneAndDelete({ _id: String(req.params.id), userId: user.id });
  if (!entry) throw new HttpError(404, 'That entry could not be found.');
  res.json(await dayLog(user.id, entry.date));
});

export const copyNutritionEntries = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const fromDate = validDate(body.fromDate, true);
  const toDate = validDate(body.toDate);
  if (fromDate === toDate) throw new HttpError(400, 'Choose another day to copy from.');
  const filter: Record<string, unknown> = { userId: user.id, date: fromDate };
  if (body.meal) filter.meal = mealOf(body.meal);
  const source = await FoodEntryModel.find(filter).sort({ createdAt: 1 });
  if (!source.length) throw new HttpError(400, 'There is nothing to copy from that day.');
  await addToDiary(
    user.id,
    toDate,
    source.map((e) => ({
      meal: e.meal,
      foodId: e.foodId,
      name: e.name,
      servingLabel: e.servingLabel,
      servingGrams: e.servingGrams,
      quantity: e.quantity,
      grams: e.grams,
      ...(e.oil ? { oil: e.oil } : {}),
      kcal: e.kcal,
      proteinG: e.proteinG,
      carbsG: e.carbsG,
      fatG: e.fatG,
    })),
  );
  void afterNutritionLog(user.id);
  res.status(201).json(await dayLog(user.id, toDate));
});

// ---------- SAVED MEALS ----------
const mealOut = (doc: unknown): SavedMeal => {
  const m = toPlain<any>(doc);
  const items = (m.items ?? []).map((i: any) => ({
    foodId: i.foodId,
    name: i.name,
    servingLabel: i.servingLabel,
    servingGrams: i.servingGrams,
    quantity: i.quantity,
    kcal: i.kcal,
    proteinG: i.proteinG,
    carbsG: i.carbsG,
    fatG: i.fatG,
  }));
  return { id: m.id, name: m.name, items, totals: sumMacros(items) };
};
const listMeals = async (userId: string) =>
  (await SavedMealModel.find({ userId }).sort({ createdAt: -1 }).limit(200)).map(mealOut);

export const getSavedMeals = route(async (req: AuthedRequest, res) => {
  res.json({ meals: await listMeals(req.authUser!.id) });
});

export const createSavedMeal = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const name = text(body.name, 60);
  if (name.length < 2) throw new HttpError(400, 'Please name your meal.');
  if ((await SavedMealModel.countDocuments({ userId: user.id })) >= 60) {
    throw new HttpError(400, 'You can save up to 60 meals. Delete one to add another.');
  }
  const entries = await FoodEntryModel.find({ userId: user.id, date: validDate(body.date, true), meal: mealOf(body.meal) });
  if (!entries.length) throw new HttpError(400, 'Log some food in that meal first, then save it.');
  const doc = await SavedMealModel.create({
    userId: user.id,
    name,
    items: entries.map((e) => ({
      foodId: e.foodId,
      name: e.name,
      servingLabel: e.servingLabel,
      servingGrams: e.servingGrams,
      quantity: e.quantity,
      kcal: e.kcal,
      proteinG: e.proteinG,
      carbsG: e.carbsG,
      fatG: e.fatG,
    })),
  });
  res.status(201).json({ meal: mealOut(doc), meals: await listMeals(user.id) });
});

export const deleteSavedMeal = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const r = await SavedMealModel.deleteOne({ _id: String(req.params.id), userId: user.id });
  if (!r.deletedCount) throw new HttpError(404, 'Saved meal not found.');
  res.json({ meals: await listMeals(user.id) });
});

export const logSavedMeal = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const date = validDate(body.date);
  const meal = mealOf(body.meal);
  const saved = await SavedMealModel.findOne({ _id: String(req.params.id), userId: user.id });
  if (!saved) throw new HttpError(404, 'Saved meal not found.');
  await addToDiary(
    user.id,
    date,
    saved.items.map((i) => ({
      meal,
      foodId: i.foodId,
      name: i.name,
      servingLabel: i.servingLabel,
      servingGrams: i.servingGrams,
      quantity: i.quantity,
      grams: round1(i.servingGrams * i.quantity),
      kcal: i.kcal,
      proteinG: i.proteinG,
      carbsG: i.carbsG,
      fatG: i.fatG,
    })),
  );
  void afterNutritionLog(user.id);
  res.status(201).json(await dayLog(user.id, date));
});

// ---------- SUMMARY & INSIGHTS ----------
export const getNutritionSummary = route(async (req: AuthedRequest, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 7;
  res.json(await buildNutritionSummary(req.authUser!, days, validDate(req.query.end, true)));
});

export async function buildNutritionSummary(user: { id: string }, days: number, end: string): Promise<NutritionSummary> {
  const start = shiftDate(end, -(days - 1));

  const [entryDocs, measurements, sessions, goals] = await Promise.all([
    FoodEntryModel.find({ userId: user.id, date: { $gte: start, $lte: end } }),
    listUserMeasurements(user.id),
    // Only the requested range (one day of slack for time zones), never the whole history.
    listUserSessions(user.id, { since: new Date(Date.parse(`${start}T00:00:00Z`) - 86_400_000), limit: 1000 }),
    getGoals(user.id),
  ]);

  const byDate = new Map<string, NutritionSummaryDay>();
  for (let i = 0; i < days; i++) {
    const date = shiftDate(start, i);
    byDate.set(date, { date, kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, entryCount: 0, workouts: 0, workoutMinutes: 0 });
  }
  for (const e of entryDocs) {
    const d = byDate.get(e.date)!;
    d.kcal += e.kcal;
    d.proteinG += e.proteinG;
    d.carbsG += e.carbsG;
    d.fatG += e.fatG;
    d.entryCount += 1;
  }
  for (const m of measurements) {
    const d = byDate.get(m.date);
    if (d) d.weightKg = m.weightKg;
  }
  let workoutsInRange = 0;
  for (const s of sessions) {
    const d = byDate.get(String(s.completedAt).slice(0, 10));
    if (d) {
      d.workouts += 1;
      d.workoutMinutes += Math.round(s.durationSec / 60);
      workoutsInRange += 1;
    }
  }
  const list = [...byDate.values()].map((d) => ({
    ...d,
    kcal: Math.round(d.kcal),
    proteinG: round1(d.proteinG),
    carbsG: round1(d.carbsG),
    fatG: round1(d.fatG),
  }));
  const logged = list.filter((d) => d.entryCount > 0);
  const avg = sumMacros(logged);
  const n = logged.length || 1;
  const averages = {
    kcal: Math.round(avg.kcal / n),
    proteinG: round1(avg.proteinG / n),
    carbsG: round1(avg.carbsG / n),
    fatG: round1(avg.fatG / n),
    loggedDays: logged.length,
  };
  const weights = list.filter((d) => d.weightKg !== undefined);
  const weightChangeKg =
    weights.length >= 2 ? round1(weights[weights.length - 1].weightKg! - weights[0].weightKg!) : null;

  const summary: NutritionSummary = {
    days: list,
    goals,
    averages,
    weightChangeKg,
    workoutsInRange,
    insights: buildInsights({ goals, averages, weightChangeKg, workoutsInRange, rangeDays: days, weights: weights.length }),
  };
  return summary;
}

function buildInsights(a: {
  goals: NutritionGoals | null;
  averages: Macros & { loggedDays: number };
  weightChangeKg: number | null;
  workoutsInRange: number;
  rangeDays: number;
  weights: number;
}): NutritionInsight[] {
  const out: NutritionInsight[] = [];
  const { goals, averages: av } = a;
  if (!goals) {
    out.push({
      tone: 'info',
      title: 'Set your nutrition goals',
      body: 'Add your age, height, weight and goal to get a personal calorie and protein target and insights that match your training.',
    });
    return out;
  }
  if (av.loggedDays < 3) {
    out.push({
      tone: 'info',
      title: 'Log a few more days',
      body: `You have logged ${av.loggedDays} day${av.loggedDays === 1 ? '' : 's'} in this period. Three or more days of logging gives much more reliable averages.`,
    });
    return out;
  }
  const diff = av.kcal - goals.tdee; // + surplus / - deficit vs maintenance
  const perKg = av.proteinG / goals.weightKg;
  const vsTarget = Math.round(((av.kcal - goals.calorieTarget) / goals.calorieTarget) * 100);

  if (Math.abs(vsTarget) <= 8) {
    out.push({ tone: 'good', title: 'On target', body: `Your average of ${av.kcal} kcal/day is within ${Math.abs(vsTarget)}% of your ${goals.calorieTarget} kcal target.` });
  } else if (vsTarget > 0) {
    out.push({ tone: goals.objective === 'gain' ? 'info' : 'warning', title: 'Above your calorie target', body: `You are averaging ${av.kcal} kcal/day, ${vsTarget}% above your ${goals.calorieTarget} kcal target.` });
  } else {
    out.push({ tone: goals.objective === 'lose' ? 'info' : 'warning', title: 'Below your calorie target', body: `You are averaging ${av.kcal} kcal/day, ${Math.abs(vsTarget)}% below your ${goals.calorieTarget} kcal target.` });
  }

  if (goals.objective === 'lose') {
    if (diff > -100) out.push({ tone: 'warning', title: 'Not in a calorie deficit yet', body: `Your average intake is about ${Math.abs(Math.round(diff))} kcal ${diff >= 0 ? 'above' : 'below'} your estimated maintenance (${goals.tdee} kcal). Fat loss needs a steady deficit, usually 300–500 kcal/day.` });
    else if (diff < -1000) out.push({ tone: 'warning', title: 'Deficit may be too aggressive', body: `You are about ${Math.abs(Math.round(diff))} kcal under maintenance. Very large deficits risk muscle loss, low energy and poor recovery; consider eating a little more.` });
    else out.push({ tone: 'good', title: 'Healthy calorie deficit', body: `You are about ${Math.abs(Math.round(diff))} kcal/day under maintenance, a sustainable range for fat loss.` });
  } else if (goals.objective === 'gain') {
    if (diff < 0) out.push({ tone: 'warning', title: 'Not eating enough to build muscle', body: `Your average intake is about ${Math.abs(Math.round(diff))} kcal below maintenance. Muscle growth is much slower without a modest surplus (roughly +200–300 kcal/day).` });
    else if (diff > 700) out.push({ tone: 'warning', title: 'Surplus may be too large', body: `You are about ${Math.round(diff)} kcal over maintenance. Beyond roughly +300–500 kcal, extra calories mostly add body fat.` });
    else out.push({ tone: 'good', title: 'Surplus supports muscle growth', body: `You are about ${Math.round(diff)} kcal/day over maintenance, a good range for lean gains.` });
  }

  if (goals.proteinG > 0 && av.proteinG < goals.proteinG * 0.85) {
    out.push({ tone: 'warning', title: 'Protein is below target', body: `You average ${av.proteinG} g protein (${perKg.toFixed(1)} g/kg) vs a ${goals.proteinG} g target. Eggs, fish, chicken, beans/moi moi, milk and yoghurt are easy ways to close the gap.` });
  } else if (goals.proteinG > 0) {
    out.push({ tone: 'good', title: 'Protein on track', body: `${av.proteinG} g/day (${perKg.toFixed(1)} g/kg) supports training and recovery.` });
  }

  if (a.weightChangeKg !== null && a.rangeDays >= 7) {
    const perWeek = (a.weightChangeKg / a.rangeDays) * 7;
    const w = `${a.weightChangeKg > 0 ? '+' : ''}${a.weightChangeKg} kg over ${a.rangeDays} days`;
    if (goals.objective === 'lose') out.push(perWeek < -0.05 ? { tone: 'good', title: 'Weight is trending down', body: `${w}, in line with your fat-loss goal.${perWeek < -1 ? ' That is quite fast; make sure you are eating enough protein.' : ''}` } : { tone: 'info', title: 'Weight is not falling yet', body: `${w}. Weight fluctuates day to day; judge by the weekly trend and your calorie deficit.` });
    else if (goals.objective === 'gain') out.push(perWeek > 0.05 ? { tone: 'good', title: 'Weight is trending up', body: `${w}. A gain of roughly 0.25–0.5 kg per week is a good pace for muscle.` } : { tone: 'info', title: 'Weight is not rising yet', body: `${w}. If you want to build muscle, add 200–300 kcal/day and keep training progressively.` });
    else out.push({ tone: Math.abs(perWeek) <= 0.3 ? 'good' : 'info', title: 'Weight trend', body: `${w}.` });
  } else if (a.weights < 2 && a.rangeDays >= 7) {
    out.push({ tone: 'info', title: 'Log your weight', body: 'Add a weigh-in in Progress to compare weight against calories.' });
  }

  const perWeekWorkouts = (a.workoutsInRange / a.rangeDays) * 7;
  if (a.workoutsInRange === 0) out.push({ tone: 'info', title: 'No workouts logged', body: 'Pairing training with your nutrition is what drives results. Start a workout to see how eating and training line up.' });
  else if (goals.objective === 'gain' && perWeekWorkouts < 2) out.push({ tone: 'info', title: 'Train to turn calories into muscle', body: `You are averaging ${perWeekWorkouts.toFixed(1)} workouts a week. Two to four resistance sessions give extra calories a reason to become muscle.` });
  else out.push({ tone: 'good', title: 'Training and nutrition together', body: `${a.workoutsInRange} workout${a.workoutsInRange === 1 ? '' : 's'} logged in this period alongside ${av.loggedDays} days of food logs.` });
  return out;
}

void newId;

/**
 * Plain-text digest of a Pro member's nutrition data for the AI Coach. Only ever called after
 * the caller has verified an active Pro plan. Returns null when there is nothing logged or set.
 */
export async function buildCoachNutritionContext(user: { id: string }): Promise<string | null> {
  const end = today();
  const [summary, todayLog, recent] = await Promise.all([
    buildNutritionSummary(user, 7, end),
    dayLog(user.id, end),
    FoodEntryModel.find({ userId: user.id, date: { $gte: shiftDate(end, -13) } }).select('name'),
  ]);
  const { goals, averages: av } = summary;
  if (!goals && av.loggedDays === 0) return null;
  const counts = new Map<string, number>();
  for (const e of recent) counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
  const topFoods = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n);
  const lines: string[] = [];
  if (goals) {
    lines.push(
      `- Objective: ${goals.objective}; daily targets: ${goals.calorieTarget} kcal, protein ${goals.proteinG} g, carbs ${goals.carbsG} g, fat ${goals.fatG} g (estimated maintenance ${goals.tdee} kcal, body weight ${goals.weightKg} kg).`,
    );
  }
  lines.push(
    `- Today so far (${end}): ${todayLog.totals.kcal} kcal, protein ${todayLog.totals.proteinG} g, carbs ${todayLog.totals.carbsG} g, fat ${todayLog.totals.fatG} g across ${todayLog.entries.length} logged items.`,
  );
  if (av.loggedDays > 0) {
    lines.push(
      `- Last 7 days (${av.loggedDays} days logged) averages: ${av.kcal} kcal, protein ${av.proteinG} g, carbs ${av.carbsG} g, fat ${av.fatG} g per logged day.`,
    );
  }
  lines.push(
    `- Daily kcal last 7 days: ${summary.days.map((d) => `${d.date.slice(5)}:${d.entryCount ? d.kcal : '-'}`).join(', ')}.`,
  );
  if (summary.weightChangeKg !== null) lines.push(`- Weight change over the period: ${summary.weightChangeKg} kg.`);
  lines.push(`- Workouts in the last 7 days: ${summary.workoutsInRange}.`);
  if (topFoods.length) lines.push(`- Most-logged foods recently: ${topFoods.join(', ')}.`);
  if (summary.insights.length) lines.push(`- System insights: ${summary.insights.map((i) => `${i.title} — ${i.body}`).join(' | ')}`);
  return lines.join('\n');
}


// ---------- water intake ----------
const waterGoalMl = (weightKg: number) => Math.round(Math.min(5000, Math.max(1500, weightKg * 35)) / 50) * 50;

export async function waterDay(user: { id: string; profile: { weightKg: number } }, date: string) {
  const doc = await WaterLogModel.findOne({ userId: user.id, date }).lean();
  return { date, ml: doc?.ml ?? 0, goalMl: waterGoalMl(user.profile.weightKg) };
}

export const getWater = route(async (req: AuthedRequest, res) => {
  res.json(await waterDay(req.authUser!, validDate(req.query.date, true)));
});

/** Add (or subtract, with a negative `deltaMl`) water for a day, or set it exactly with `ml`. */
export const updateWater = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const date = validDate(body.date);
  // A change is added inside the database, so two glasses logged at the same moment (two devices, two quick taps) are both counted.
  const ml =
    body.ml !== undefined
      ? Math.round(numberInRange(body.ml, 0, 10000, 'Water (ml)'))
      : { $min: [10000, { $max: [0, { $add: [{ $ifNull: ['$ml', 0] }, Math.round(numberInRange(body.deltaMl, -5000, 5000, 'Water change (ml)'))] }] }] };
  const save = () => WaterLogModel.updateOne({ userId: user.id, date }, [{ $set: { ml, updatedAt: '$$NOW' } }], { upsert: true, updatePipeline: true });
  await save().catch((e) => { if ((e as { code?: number }).code !== 11000) throw e; return save(); }); // both tried to create the day: the second adds to it
  res.json(await waterDay(user, date));
});

/**
 * Logs several items from one photo in a single request (a plate recognised as rice, stew and plantain).
 * An item is either a known food (foodId, resolved on the server) or an inline estimate {name, per100g}; inline items are
 * saved without a foodId and carry "(photo estimate)" in their label so they are never mistaken for database values.
 */
export const addNutritionBatch = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const date = validDate(body.date);
  const meal = mealOf(body.meal);
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 12) throw new HttpError(400, 'Choose between 1 and 12 items to log.');
  const docs = [];
  for (const it of body.items) {
    const grams = numberInRange(it?.grams, 1, 5000, 'Amount (g)');
    if (it?.foodId) {
      const food = await findFood(user.id, String(it.foodId));
      const macros = macrosForPortion(food, grams, 1);
      docs.push({ userId: user.id, date, meal, foodId: food.id, name: food.name, servingLabel: text(it.servingLabel, 80) || `${grams} g`, servingGrams: grams, quantity: 1, grams: round1(grams), ...macros });
      continue;
    }
    const name = text(it?.name, 80);
    if (!name) throw new HttpError(400, 'Every item needs a name.');
    const per = it?.per100g ?? {};
    const per100g: Macros = {
      kcal: numberInRange(per.kcal, 0, 900, 'Calories per 100 g'),
      proteinG: numberInRange(per.proteinG, 0, 100, 'Protein per 100 g'),
      carbsG: numberInRange(per.carbsG, 0, 100, 'Carbohydrate per 100 g'),
      fatG: numberInRange(per.fatG, 0, 100, 'Fat per 100 g'),
    };
    if (per100g.proteinG + per100g.carbsG + per100g.fatG > 105) throw new HttpError(400, `The values for ${name} add up to more than 100 g per 100 g.`);
    const macros = macrosForPortion({ per100g } as Food, grams, 1);
    docs.push({ userId: user.id, date, meal, name, servingLabel: text(it.servingLabel, 80) || `~${Math.round(grams)} g (photo estimate)`, servingGrams: grams, quantity: 1, grams: round1(grams), ...macros });
  }
  const entries = await addToDiary(user.id, date, docs);
  void afterNutritionLog(user.id);
  res.status(201).json({ added: entries.map(entryOut), ...(await dayLog(user.id, date)) });
});

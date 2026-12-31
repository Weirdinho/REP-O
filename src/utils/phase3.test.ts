import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_EXERCISES } from '../data/exercises.ts';
import { SEED_FOODS, searchFoods } from '../data/foods.ts';
import { SEED_MEALS, SEED_MEALS_BY_ID } from '../data/meals.ts';
import { DEFAULT_FILTERS, filterExercises, patternOptions } from './exerciseFilters.ts';
import { MOVEMENT_PATTERNS, movementPattern } from './movementPattern.ts';
import { adjustForOil, macrosForPortion } from './nutritionMath.ts';
import { dayOf, dayVerdict, expectedTotals, shoppingList, type PlannedMeal } from './mealPlan.ts';
import { dayRows, daysInARow, fatigueSigns, muscleRecovery, restAdvice, weekRows } from './recoveryOverview.ts';
import { addDays } from './tz.ts';

const TODAY = '2026-12-31', back = (n: number) => addDays(TODAY, -n);
const find = (query: string, over = {}) => filterExercises(SEED_EXERCISES, { ...DEFAULT_FILTERS, query, ...over }).map((e) => e.name);

test('library: complete records, no duplicate names or aliases, every exercise has a movement pattern', () => {
  const seen = new Map<string, string>();
  for (const e of SEED_EXERCISES) {
    assert.ok(movementPattern(e), `pattern for ${e.name}`);
    assert.ok(e.movementSequence.length >= 2 && e.commonMistakes.length && e.muscles!.primary.length && e.poses.length && e.recommendedReps && e.equipment, `complete ${e.name}`);
    for (const n of [e.name, ...(e.aliases ?? [])]) { const k = n.toLowerCase().replace(/[^a-z0-9]/g, ''); assert.ok(!seen.has(k) || seen.get(k) === e.id, `duplicate ${n}`); seen.set(k, e.id); }
  }
  assert.equal(patternOptions(SEED_EXERCISES).length, MOVEMENT_PATTERNS.length);
});
test('search: best name first, hyphens and shorthand do not matter', () => {
  assert.equal(find('bench press')[0], 'Barbell Bench Press'); assert.equal(find('db rdl')[0], 'Dumbbell Romanian Deadlift');
  assert.deepEqual(find('pull up'), find('pull-up')); assert.ok(find('pushup').includes('Diamond Push-Up')); assert.equal(find('zzz').length, 0);
  assert.equal(find('').length, SEED_EXERCISES.length);
});
test('filters: movement pattern and own equipment', () => {
  assert.ok(find('', { pattern: 'Vertical pull' }).includes('Lat Pulldown') && !find('', { pattern: 'Vertical pull' }).includes('Seated Cable Row'));
  const home = filterExercises(SEED_EXERCISES, { ...DEFAULT_FILTERS, query: '', owned: new Set(['Bodyweight', 'Dumbbell']) });
  assert.ok(home.length > 40 && !home.some((e) => /cable|machine|barbell/i.test(e.equipment)));
});

test('foods: every food named in the brief can be found, with its assumption', () => {
  for (const q of ['jollof rice', 'white rice', 'tuwo shinkafa', 'beans', 'moi moi', 'akara', 'masa', 'suya', 'yam', 'eba', 'fufu', 'pounded yam', 'egusi soup', 'ogbono soup', 'chicken', 'fish', 'egg']) assert.ok(searchFoods(SEED_FOODS, q, 5).length, q);
  for (const id of ['jollof-rice', 'egusi-soup', 'eba-garri', 'masa', 'akara']) assert.ok(SEED_FOODS.find((f) => f.id === `food-${id}`)!.prepNote, id);
  for (const f of SEED_FOODS) { const m = f.per100g, k = m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9; assert.ok(Math.abs(k - m.kcal) <= Math.max(20, m.kcal * 0.16), `${f.name}: ${m.kcal} vs ${k}`); }
});
test('oil: one tablespoon per 300 g plate, never below half of the listed fat, only where it applies', () => {
  const j = SEED_FOODS.find((f) => f.id === 'food-jollof-rice')!, rice = SEED_FOODS.find((f) => f.id === 'food-white-rice-cooked')!;
  const at = (o: any) => macrosForPortion(adjustForOil(j, o), 300, 1);
  assert.equal(at('more').kcal - at('usual').kcal, 123); assert.equal(at('less').fatG, 6); assert.equal(at('less').carbsG, at('usual').carbsG); assert.equal(at('less').proteinG, at('usual').proteinG);
  assert.equal(adjustForOil(rice, 'more'), rice); assert.equal(adjustForOil(j, undefined), j);
});

const load = (muscle: any, daysSince: number | null, last: number, avgRpe: number | null = null) => ({ muscle, daysSince, recentHardSets: last, lastSessionHardSets: last, avgRpe });
test('muscle recovery: rest time follows the last session, soreness extends it, untouched muscles are not called rested', () => {
  const s = (l: any, sore: any = null) => muscleRecovery([l], sore)[0];
  assert.deepEqual([s(load('Chest', 0, 5)).state, s(load('Chest', 1, 5)).state, s(load('Chest', 2, 5)).state], ['recovering', 'almost', 'rested']);
  assert.equal(s(load('Chest', 2, 9)).daysLeft, 1); assert.equal(s(load('Chest', 2, 5, 9.5)).daysLeft, 1); assert.equal(s(load('Biceps', 1, 2)).state, 'rested');
  assert.equal(s(load('Chest', 4, 5), { Chest: 2 }).state, 'almost'); assert.equal(s(load('Calves', null, 0)).state, 'not_trained');
});
const rows = (over: (d: number) => any) => dayRows({ from: back(34), to: TODAY, ...(() => { const sets: any[] = [], trainedDays: string[] = [], checkIns: any[] = []; for (let d = 34; d >= 0; d--) { const o = over(d) ?? {}; if (o.sets) { trainedDays.push(back(d)); for (let i = 0; i < o.sets; i++) sets.push({ date: back(d), hard: true, rpe: o.rpe ?? null }); } if (o.fatigue) checkIns.push({ date: back(d), fatigue: o.fatigue, sleepHours: o.sleep, soreness: {} }); } return { sets, trainedDays, checkIns }; })() });
test('fatigue signs: calm weeks raise nothing; a long run, a jump and tiredness do', () => {
  const calm = fatigueSigns(rows((d) => (d % 2 ? { sets: 10, rpe: 7 } : null)), TODAY); assert.ok(calm.length >= 3 && calm.every((s) => !s.watch), JSON.stringify(calm));
  const busy = fatigueSigns(rows((d) => (d < 7 ? { sets: 12, rpe: 9.2, fatigue: 4, sleep: 5.5 } : d % 2 ? { sets: 10, rpe: 7 } : null)), TODAY);
  assert.deepEqual(busy.filter((s) => s.watch).map((s) => s.id), ['streak', 'load', 'effort', 'fatigue', 'sleep']);
  assert.equal(busy.find((s) => s.id === 'streak')!.kind, 'logged'); assert.equal(busy.find((s) => s.id === 'sleep')!.kind, 'reported');
  assert.deepEqual(fatigueSigns(rows(() => null), TODAY), []);
});
test('days in a row count to today or yesterday; weeks and gaps stay honest', () => {
  assert.equal(daysInARow(new Set([back(1), back(2)]), TODAY), 2); assert.equal(daysInARow(new Set([back(2)]), TODAY), 0);
  const w = weekRows(rows((d) => (d === 1 ? { sets: 4 } : null)), TODAY, 2); assert.equal(w[1].sets, 4); assert.equal(w[1].fatigue, null); assert.equal(w[0].avgRpe, null);
});
test('rest advice: readiness wins, more signs mean more rest, nothing known says so', () => {
  const sign = (id: any, watch = true) => ({ id, kind: 'logged' as const, label: id, value: '1', note: '', watch }), ok = { status: 'ready', reasons: [] };
  assert.equal(restAdvice([], { status: 'rest_suggested', reasons: ['Severe soreness'] }, true).level, 'rest');
  assert.equal(restAdvice([sign('streak'), sign('load')], ok, true).level, 'rest'); assert.equal(restAdvice([sign('load'), sign('sleep')], ok, true).level, 'ease');
  assert.equal(restAdvice([sign('streak')], ok, true).level, 'plan'); assert.equal(restAdvice([], { status: 'caution', reasons: ['No check-in for this day', 'Chest is sore'] }, true).level, 'ease'); assert.deepEqual(restAdvice([], { status: 'caution', reasons: ['No check-in for this day', 'Chest is sore'] }, true).reasons, ['Chest is sore']); assert.equal(restAdvice([sign('load', false)], ok, true).level, 'none'); assert.match(restAdvice([], ok, true).title, /Not enough/);
});

const pm = (id: string, over: Partial<PlannedMeal> = {}): PlannedMeal => { const m = SEED_MEALS_BY_ID.get(id)!; return { id: 'p' + id, date: TODAY, meal: 'lunch', source: 'recipe', refId: id, name: m.name, servings: 1, ...m.perServing, ...over }; };
test('meal plan: totals never count an eaten meal twice, shopping list adds up and skips what it cannot know', () => {
  const [a, b] = SEED_MEALS, day = dayOf(TODAY, [pm(a.id, { loggedAt: 'x' }), pm(b.id)], a.perServing);
  assert.equal(expectedTotals(day).kcal, a.perServing.kcal + b.perServing.kcal);
  const l = shoppingList([pm(a.id, { servings: 2 }), pm(a.id), pm(b.id, { loggedAt: 'x' }), pm(a.id, { source: 'saved' })], (id) => SEED_MEALS_BY_ID.get(id));
  assert.equal(l.skipped, 1); assert.equal(l.items.length, a.ingredients.length); assert.equal(l.items.find((i) => i.name === a.ingredients[0].name)!.grams, a.ingredients[0].grams * 3);
  assert.match(dayVerdict(dayOf(TODAY, [], a.perServing), null), /Nothing planned/); assert.match(dayVerdict(day, { calorieTarget: 5000, proteinG: 300, carbsG: 1, fatG: 1 }), /kcal still open, \d+ g protein to go/);
});

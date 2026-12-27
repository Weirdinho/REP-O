import assert from 'node:assert/strict';
import test from 'node:test';
import { MEAL_TYPES } from '../types/nutrition.ts';
import { SEED_FOODS } from './foods.ts';
import { SEED_MEALS, SEED_MEALS_BY_ID } from './meals.ts';

const foodIds = new Set(SEED_FOODS.map((f) => f.id));
const segs = (id: string) => id.replace(/^food-/, '').split('-');
const hasSeg = (id: string, ...words: string[]) => segs(id).some((s) => words.includes(s));

const isMeatFish = (id: string) =>
  hasSeg(id, 'chicken', 'beef', 'goat', 'suya', 'kilishi', 'asun', 'ponmo', 'bacon', 'ham', 'pork', 'turkey', 'steak', 'mince', 'fish', 'tilapia', 'catfish', 'stockfish', 'sardines', 'tuna', 'salmon', 'shrimp', 'gizdodo', 'nkwobi', 'isi', 'jollof', 'soup', 'ayamase');
const isEgg = (id: string) => hasSeg(id, 'egg', 'omelette') && !id.includes('garden-egg');
const isDairy = (id: string) =>
  (hasSeg(id, 'milk', 'yoghurt', 'cheese', 'butter', 'nono') && !/soy-milk|almond-milk|peanut-butter|coconut/.test(id)) || id.includes('whey');
const isHoney = (id: string) => id === 'food-honey';

test('ids are unique and the by-id map matches', () => {
  const ids = SEED_MEALS.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(SEED_MEALS_BY_ID.size, ids.length);
  for (const id of ids) assert.match(id, /^meal-[a-z0-9-]+$/);
});

test('every ingredient references a real food', () => {
  for (const m of SEED_MEALS) {
    assert.ok(m.ingredients.length > 0, m.id);
    for (const i of m.ingredients) {
      assert.ok(foodIds.has(i.foodId), `${m.id}: unknown food ${i.foodId}`);
      assert.ok(i.grams > 0 && i.keywords.length > 0, `${m.id}: bad ingredient ${i.foodId}`);
    }
  }
});

test('macros are plausible and energy-consistent', () => {
  for (const m of SEED_MEALS) {
    const { kcal, proteinG, carbsG, fatG } = m.perServing;
    assert.ok(kcal >= 150 && kcal <= 1100, `${m.id} kcal ${kcal}`);
    assert.ok(proteinG >= 0 && carbsG >= 0 && fatG >= 0, m.id);
    const e = 4 * proteinG + 4 * carbsG + 9 * fatG;
    assert.ok(Math.abs(e - kcal) / kcal <= 0.3, `${m.id} energy ${e} vs ${kcal}`);
    assert.equal(m.isEstimate, true);
  }
});

test('each meal type has at least 8 meals', () => {
  for (const t of MEAL_TYPES) {
    assert.ok(SEED_MEALS.filter((m) => m.mealTypes.includes(t)).length >= 8, t);
  }
});

test('at least 25 Nigerian / West African meals', () => {
  const n = SEED_MEALS.filter((m) => m.region === 'nigerian' || m.region === 'west_african').length;
  assert.ok(n >= 25, `only ${n}`);
});

test('steps count is 4 to 8', () => {
  for (const m of SEED_MEALS) assert.ok(m.steps.length >= 4 && m.steps.length <= 8, `${m.id}: ${m.steps.length}`);
});

test('vegetarian / vegan / pescatarian tags are consistent with ingredients', () => {
  for (const m of SEED_MEALS) {
    const ids = m.ingredients.map((i) => i.foodId);
    if (m.diets.includes('vegan')) {
      assert.ok(m.diets.includes('vegetarian') && m.diets.includes('pescatarian'), `${m.id} vegan implies others`);
      for (const id of ids) assert.ok(!isEgg(id) && !isDairy(id) && !isHoney(id), `${m.id}: vegan has ${id}`);
    }
    if (m.diets.includes('vegetarian')) {
      for (const id of ids) assert.ok(!isMeatFish(id), `${m.id}: vegetarian has ${id}`);
    }
    if (m.diets.includes('pescatarian')) {
      for (const id of ids) assert.ok(!hasSeg(id, 'chicken', 'beef', 'goat', 'suya', 'kilishi', 'asun', 'bacon', 'ham', 'pork', 'turkey', 'steak', 'mince'), `${m.id}: pescatarian has ${id}`);
    }
  }
});

test('allergen tags cover obvious ingredients', () => {
  const rules: Array<[string, (id: string) => boolean]> = [
    ['egg', isEgg],
    ['dairy', isDairy],
    ['gluten', (id) => hasSeg(id, 'bread', 'pasta', 'spaghetti', 'indomie', 'semo')],
    ['peanut', (id) => hasSeg(id, 'groundnut', 'groundnuts', 'peanut') || id === 'food-kuli-kuli'],
    ['shellfish', (id) => hasSeg(id, 'shrimp')],
    ['fish', (id) => hasSeg(id, 'fish', 'tilapia', 'catfish', 'sardines', 'tuna', 'salmon')],
    ['soy', (id) => hasSeg(id, 'tofu', 'soy', 'tempeh')],
  ];
  for (const m of SEED_MEALS) {
    for (const i of m.ingredients) {
      for (const [allergen, test] of rules) {
        if (test(i.foodId)) assert.ok((m.allergens as string[]).includes(allergen), `${m.id}: ${i.foodId} needs ${allergen}`);
      }
    }
  }
});

test('halal meals contain no pork, bacon or ham', () => {
  for (const m of SEED_MEALS) {
    if (!m.diets.includes('halal')) continue;
    for (const i of m.ingredients) assert.ok(!hasSeg(i.foodId, 'pork', 'bacon', 'ham'), `${m.id}: ${i.foodId}`);
  }
});

test('derived tags: high_protein, budget, quick', () => {
  for (const m of SEED_MEALS) {
    assert.equal(m.diets.includes('high_protein'), m.perServing.proteinG >= 30, m.id);
    assert.equal(m.diets.includes('budget'), m.costTier === 1, m.id);
    assert.equal(m.diets.includes('quick'), m.prepMinutes <= 20, m.id);
  }
});

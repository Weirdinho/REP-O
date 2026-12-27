import type { Allergen, DietTag, Meal, MealIngredient } from '../types/meals.ts';
import type { MealType } from '../types/nutrition.ts';
import { SEED_FOODS } from './foods.ts';

/**
 * Seed meal catalogue for meal recommendations. Each meal lists its ingredients (grams for ONE
 * serving) by food id; per-serving macros are COMPUTED from SEED_FOODS (never typed by hand).
 * Diet and allergen tags are derived from the ingredient food ids (plus per-meal extras), erring on
 * the conservative side: prepared soups, jollof and fried rice are treated as containing meat/fish
 * stock and crayfish. Everything is an estimate; people must still check their own ingredients.
 */

const FOODS = new Map(SEED_FOODS.map((f) => [f.id, f]));

const B = 'breakfast';
const L = 'lunch';
const D = 'dinner';
const S = 'snack';
type Reg = Meal['region'];
type Ing = [slug: string, grams: number, desc: string, keywords: string, name?: string];
type Row = [
  slug: string,
  name: string,
  summary: string,
  types: MealType[],
  region: Reg,
  cost: 1 | 2 | 3,
  prep: number,
  serving: string,
  ingredients: Ing[],
  steps: string,
  note: string,
  extraAllergens?: Allergen[],
];

const set = (s: string) => new Set(s.split(' ').map((x) => `food-${x}`));
const MEAT = set(
  'jollof-rice fried-rice-nigerian spaghetti-jollof ofada-rice-ayamase egusi-soup efo-riro ogbono-soup okra-soup vegetable-soup edikang-ikong afang-soup bitterleaf-soup banga-soup ofe-nsala gbegiri pepper-soup-goat pepper-soup-catfish suya-beef kilishi asun chicken-grilled-nigerian chicken-fried-nigerian beef-boiled goat-meat-cooked ponmo gizdodo nkwobi isi-ewu chicken-breast-cooked chicken-thigh-cooked turkey-breast-cooked beef-mince-cooked steak-sirloin pork-loin-cooked bacon-cooked ham-sliced',
);
const PORK = set('pork-loin-cooked bacon-cooked ham-sliced');
const FISH = set(
  'shrimp-cooked fish-stew pepper-soup-catfish fried-fish catfish-grilled tilapia-grilled smoked-fish stockfish abacha salmon-cooked tuna-canned-water tuna-canned-oil sardines-canned edikang-ikong afang-soup egusi-soup efo-riro ogbono-soup okra-soup vegetable-soup bitterleaf-soup banga-soup ofe-nsala',
);
const FISH_ALLERGEN = set(
  'fish-stew pepper-soup-catfish fried-fish catfish-grilled tilapia-grilled smoked-fish stockfish abacha salmon-cooked tuna-canned-water tuna-canned-oil sardines-canned edikang-ikong afang-soup egusi-soup efo-riro ogbono-soup okra-soup vegetable-soup bitterleaf-soup banga-soup ofe-nsala',
);
const SHELLFISH = set('shrimp-cooked egusi-soup efo-riro ogbono-soup okra-soup vegetable-soup edikang-ikong afang-soup bitterleaf-soup banga-soup ofe-nsala abacha');
const EGG = set('egg-boiled egg-fried omelette egg-white yam-egg-sauce indomie-egg nigerian-salad');
const DAIRY = set(
  'milk-whole milk-skimmed yoghurt-plain greek-yoghurt-0 greek-yoghurt-whole cheddar-cheese mozzarella cottage-cheese butter garri-milk pap-ogi-milk fura-da-nono butter-bread tea-milk-sugar whey-protein-powder',
);
const HONEY = set('honey');
const GLUTEN = set(
  'bread-white bread-whole-wheat agege-bread butter-bread semo-semolina pasta-cooked spaghetti-jollof indomie-cooked indomie-egg oats-cooked oats-dry granola couscous-cooked tortilla-wrap bagel cornflakes pancakes',
);
const PEANUT = set('groundnuts-roasted kuli-kuli peanut-butter garri-groundnut suya-beef');
const SOY = set('tofu-firm tempeh soy-milk');
const SESAME = set('hummus');
const TREE = set('almonds cashews walnuts');

function build(rows: Row[]): Meal[] {
  return rows.map((r) => {
    const [slug, name, summary, mealTypes, region, costTier, prepMinutes, servingLabel, ings, steps, note, extra] = r;
    const ingredients: MealIngredient[] = ings.map(([fs, grams, desc, kw, nm]) => {
      const food = FOODS.get(`food-${fs}`);
      if (!food) throw new Error(`meals: unknown food ${fs} in ${slug}`);
      return {
        foodId: food.id,
        name: nm ?? food.name,
        grams,
        amount: desc ? `${desc} (${grams} g)` : `${grams} g`,
        keywords: kw.split(',').map((k) => k.trim()).filter(Boolean),
      };
    });
    let kcal = 0;
    let p = 0;
    let c = 0;
    let f = 0;
    for (const ing of ingredients) {
      const m = FOODS.get(ing.foodId)!.per100g;
      const k = ing.grams / 100;
      kcal += m.kcal * k;
      p += m.proteinG * k;
      c += m.carbsG * k;
      f += m.fatG * k;
    }
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const perServing = { kcal: Math.round(kcal / 5) * 5, proteinG: r1(p), carbsG: r1(c), fatG: r1(f) };

    const ids = ingredients.map((i) => i.foodId);
    const has = (s: Set<string>) => ids.some((i) => s.has(i));
    const meat = has(MEAT);
    const fish = has(FISH);
    const animalFree = !meat && !fish;
    const noEggDairy = !has(EGG) && !has(DAIRY) && !has(HONEY);
    const diets: DietTag[] = [];
    if (animalFree && noEggDairy) diets.push('vegan');
    if (animalFree) diets.push('vegetarian');
    if (!meat) diets.push('pescatarian');
    if (!has(PORK)) diets.push('halal');
    if (perServing.proteinG >= 30) diets.push('high_protein');
    if (costTier === 1) diets.push('budget');
    if (prepMinutes <= 20) diets.push('quick');

    const allergens = new Set<Allergen>(extra ?? []);
    if (has(GLUTEN)) allergens.add('gluten');
    if (has(DAIRY)) allergens.add('dairy');
    if (has(EGG)) allergens.add('egg');
    if (has(FISH_ALLERGEN)) allergens.add('fish');
    if (has(SHELLFISH)) allergens.add('shellfish');
    if (has(PEANUT)) allergens.add('peanut');
    if (has(TREE)) allergens.add('tree_nut');
    if (has(SOY)) allergens.add('soy');
    if (has(SESAME)) allergens.add('sesame');

    return {
      id: `meal-${slug}`,
      name,
      summary,
      mealTypes,
      region,
      diets,
      allergens: [...allergens],
      costTier,
      prepMinutes,
      ingredients,
      steps: steps.split('|').map((s) => s.trim()),
      perServing,
      servingLabel,
      isEstimate: true,
      ...(note ? { estimateNote: note } : {}),
    };
  });
}

const N: Reg = 'nigerian';
const W: Reg = 'west_african';
const I: Reg = 'international';

const ROWS: Row[] = [
  // ---------------- Breakfast ----------------
  ['akara-pap', 'Akara with pap and milk', 'Crispy bean fritters with smooth pap, a cheap and filling classic.', [B], N, 1, 30, '4 akara balls + 1 bowl pap',
    [['akara', 100, '4 balls', 'akara,beans'], ['pap-ogi-milk', 300, '1 bowl', 'pap,ogi,milk']],
    'Soak and peel brown or white beans, then blend with a little water, onion and pepper into a thick paste.|Whisk the batter hard for 2 minutes, add salt.|Drop spoonfuls into medium-hot oil and fry about 3 minutes per side until golden; drain on paper.|Stir pap smooth in cold water, pour in boiling water while stirring until it thickens, then add a splash of milk.|Serve the akara hot beside the pap.',
    'Frying oil absorbed by the akara varies; use less oil for fewer calories.'],
  ['oats-banana-groundnut', 'Oats with banana and groundnuts', 'Creamy oats topped with sliced banana and roasted groundnuts.', [B, S], I, 1, 10, '1 bowl',
    [['oats-dry', 50, '1/2 cup dry', 'oats'], ['milk-whole', 150, '3/4 cup', 'milk'], ['banana', 100, '1 medium', 'banana'], ['groundnuts-roasted', 20, '2 tbsp', 'groundnut,groundnuts,peanuts']],
    'Bring the milk and 100 ml water to a gentle boil.|Stir in the oats and simmer 4-5 minutes, stirring, until thick.|Slice the banana and crush the groundnuts.|Top the oats with banana and groundnuts; sweeten with a little honey or sugar if needed.',
    'Oats are treated as containing gluten (cross-contact).'],
  ['boiled-yam-egg-sauce', 'Boiled yam with egg sauce', 'Soft boiled yam with scrambled egg in a tomato and onion sauce.', [B, L], N, 2, 35, '1 plate',
    [['boiled-yam', 200, '3-4 slices', 'yam'], ['egg-fried', 100, '2 eggs', 'egg,eggs'], ['tomato-stew', 60, '3 tbsp', 'tomato,stew']],
    'Peel the yam, cut into slices, wash and boil in salted water for 15-20 minutes until a fork goes in easily.|Fry sliced onion and pepper in 1 tsp oil for 2 minutes.|Add the tomato stew and simmer 3 minutes.|Beat the eggs with salt, pour in and stir until just set.|Serve the yam with the egg sauce.',
    'Oil in the sauce changes the fat.'],
  ['moi-moi-pap', 'Moi moi with pap', 'Steamed bean pudding served with warm, smooth pap.', [B, L], N, 1, 60, '1 wrap/slice + 1 bowl pap',
    [['moi-moi', 200, '1 large wrap', 'moi moi,beans'], ['pap-ogi-sugar', 300, '1 bowl', 'pap,ogi']],
    'Soak and peel beans, then blend with pepper, onion and a little water to a thick smooth paste.|Stir in salt, 1 tbsp oil and seasoning; add water to a pourable thickness.|Pour into foil, leaf or ramekins and steam about 40 minutes until firm.|Cook the pap by stirring ogi paste in cold water, then pouring in boiling water while stirring.|Serve moi moi with the pap.',
    'Made without egg or fish here; adding egg or fish raises protein and removes vegan status.'],
  ['pap-milk-groundnut', 'Pap and milk with groundnut', 'Warm pap with milk and a handful of roasted groundnuts for protein.', [B, S], N, 1, 10, '1 bowl + groundnuts',
    [['pap-ogi-milk', 350, '1 large bowl', 'pap,ogi,milk'], ['groundnuts-roasted', 30, '1 handful', 'groundnut,groundnuts,peanuts']],
    'Mix the ogi paste with cold water until smooth.|Pour in boiling water while stirring fast until it thickens.|Stir in milk and sugar to taste.|Serve with the roasted groundnuts on the side.',
    'Sugar and milk amounts vary.'],
  ['plantain-egg-stew', 'Boiled plantain with egg stew', 'Boiled plantain with boiled eggs in a light tomato stew.', [B, L], N, 1, 30, '1 plate',
    [['plantain-boiled', 200, '1 large', 'plantain'], ['egg-boiled', 100, '2 eggs', 'egg,eggs'], ['tomato-stew', 80, '4 tbsp', 'tomato,stew']],
    'Peel the plantain, cut in chunks and boil in salted water 15 minutes until tender.|Boil the eggs for 9 minutes, cool and peel.|Warm the tomato stew with a little water and season with salt and pepper.|Add the eggs and simmer 3 minutes.|Serve over or beside the plantain.',
    'Stew oil content varies.'],
  ['indomie-egg-veg', 'Indomie with egg and vegetables', 'Budget noodles bulked up with egg, spinach and tomato.', [B, L], N, 1, 15, '1 large bowl',
    [['indomie-egg', 280, '1 pack + 1 egg', 'indomie,noodles,egg,eggs'], ['spinach-cooked', 80, '2 handfuls', 'spinach,ugwu,vegetables'], ['tomato-raw', 60, '1 small', 'tomato']],
    'Boil the noodles 2 minutes in a little water, then drain most of it.|Add the seasoning sachet, chopped tomato and onion.|Add the greens and cook 1 minute.|Make a well, crack in the egg and stir or poach 2 minutes.|Serve hot.',
    'Seasoning sachet and oil vary; use half the sachet to cut salt.'],
  ['omelette-whole-wheat', 'Vegetable omelette with whole-wheat bread', 'A 3-egg omelette with tomato and onion on whole-wheat toast.', [B], I, 2, 15, '1 omelette + 2 slices',
    [['omelette', 150, '3 eggs', 'egg,eggs'], ['bread-whole-wheat', 70, '2 slices', 'bread'], ['tomato-raw', 80, '1 medium', 'tomato']],
    'Beat the eggs with salt, pepper, chopped onion and tomato.|Heat 1 tsp oil in a non-stick pan on medium heat.|Pour in the eggs, cook 2 minutes, fold, and cook 1 more minute.|Toast the bread and serve with the omelette.',
    'Cooking oil affects fat.'],
  ['greek-yoghurt-granola-fruit', 'Greek yoghurt with granola and fruit', 'Thick high-protein yoghurt with crunchy granola and banana.', [B, S], I, 2, 5, '1 bowl',
    [['greek-yoghurt-0', 200, '1 cup', 'yoghurt,yogurt'], ['granola', 35, '3 tbsp', 'granola'], ['banana', 100, '1 medium', 'banana']],
    'Spoon the yoghurt into a bowl.|Slice the banana over it.|Sprinkle on the granola just before eating so it stays crisp.|Add a pinch of cinnamon or a few chopped nuts if you like, and eat right away.',
    'Granola brands vary a lot in sugar and fat.'],
  ['pb-banana-toast', 'Peanut butter banana toast', 'Whole-wheat toast with peanut butter and sliced banana.', [B, S], I, 1, 5, '2 slices',
    [['bread-whole-wheat', 70, '2 slices', 'bread'], ['peanut-butter', 25, '1 1/2 tbsp', 'peanut butter,groundnut'], ['banana', 100, '1 medium', 'banana']],
    'Toast the bread.|Spread the peanut butter thinly while warm.|Top with banana slices.|Add a pinch of cinnamon if you have it.',
    'Peanut butter portion drives calories.'],
  ['agege-bread-egg-tea', 'Agege bread, fried egg and tea', 'Soft Agege bread with a fried egg and milky tea.', [B], N, 1, 15, '1 plate',
    [['agege-bread', 120, '1/3 loaf', 'bread,agege'], ['egg-fried', 100, '2 eggs', 'egg,eggs'], ['tea-milk-sugar', 200, '1 mug', 'tea,milk']],
    'Heat 1 tsp oil in a pan and fry sliced onion and pepper 1 minute.|Crack in the eggs, add salt, and fry until the whites are set.|Brew the tea and add milk and sugar.|Serve the eggs with the bread and tea.',
    'Oil and sugar in the tea vary.'],
  ['oats-akara', 'Oats with akara', 'Savoury-sweet pairing of warm oats and fried bean cakes.', [B], N, 1, 25, '1 bowl + 3 akara',
    [['oats-cooked', 250, '1 bowl', 'oats'], ['akara', 80, '3 balls', 'akara,beans']],
    'Cook the oats in water or milk for 5 minutes until thick.|Fry or reheat the akara in a hot pan until crisp.|Serve together; season the oats lightly with salt or a little sugar.|Add sliced pepper or a little stew on the akara if you want it savoury.',
    'Akara oil absorption varies.'],
  ['garri-milk-groundnut', 'Garri soaked with milk and groundnut', 'Quick cold-soaked garri with milk and roasted groundnuts.', [B, S], N, 1, 5, '1 bowl',
    [['garri-milk', 300, '1 bowl', 'garri,milk'], ['groundnuts-roasted', 30, '1 handful', 'groundnut,groundnuts,peanuts']],
    'Put a cup of garri in a bowl and add cold water; stir and let it swell 1 minute.|Pour off excess water.|Stir in milk and a little sugar.|Add the groundnuts on top and eat immediately.',
    'Garri amount is a large driver of calories.'],
  ['fura-da-nono-dates', 'Fura da nono with dates', 'Northern Nigerian millet and fermented milk drink with a few dates.', [B, S], W, 1, 10, '1 large cup + dates',
    [['fura-da-nono', 400, '1 large cup', 'fura,nono,milk'], ['dates', 30, '3 dates', 'dates']],
    'Mix the fura balls with nono (fermented milk) in a bowl or cup.|Mash gently with a spoon.|Add a little cold water and sugar to taste.|Eat with the dates.',
    'Sweetness and milk fat vary.'],
  ['sardines-on-bread', 'Sardines on bread with tomato', 'Canned sardines mashed on bread with tomato and onion.', [B, L, S], I, 1, 5, '2 slices',
    [['bread-white', 80, '2-3 slices', 'bread'], ['sardines-canned', 90, '1 small tin', 'sardines,fish'], ['tomato-raw', 60, '1 small', 'tomato']],
    'Drain the sardines and mash with a fork, onion, pepper and a squeeze of lemon.|Toast the bread lightly.|Spread the sardines on the bread.|Top with tomato slices and a pinch of salt.',
    'Brine/oil in tinned sardines affects fat.'],

  // ---------------- Lunch / Dinner: Nigerian rice ----------------
  ['jollof-rice-grilled-chicken', 'Jollof rice with grilled chicken', 'Smoky party-style jollof with a grilled chicken piece and fried plantain.', [L, D], N, 3, 60, '1 plate',
    [['jollof-rice', 250, '1 plate', 'rice,jollof'], ['chicken-grilled-nigerian', 130, '1 big piece', 'chicken'], ['plantain-fried-dodo', 60, '3 slices', 'plantain,dodo'], ['cabbage-raw', 50, '1 side', 'cabbage,salad']],
    'Blend tomatoes, red pepper and onion; boil down in 3 tbsp oil for 20 minutes until thick.|Add thyme, curry, stock cube and salt, then wash parboiled rice and stir into the sauce with enough water to just cover.|Cover tightly and cook on low heat 25-30 minutes, stirring once.|Season the chicken with pepper, garlic and salt and grill 25 minutes, turning, until cooked through.|Fry plantain slices in a little oil until golden.|Serve rice with chicken, plantain and cabbage.',
    'Oil in the rice, chicken size and skin change the numbers.'],
  ['fried-rice-fish', 'Fried rice with fish', 'Nigerian fried rice with mixed vegetables and fried fish.', [L, D], N, 3, 50, '1 plate',
    [['fried-rice-nigerian', 300, '1 plate', 'rice,fried rice'], ['fried-fish', 120, '1 medium fillet', 'fish']],
    'Parboil rice with curry, thyme and a stock cube until nearly done; drain.|Stir-fry diced carrot, green beans, peas and onion in 2 tbsp oil for 3 minutes.|Add the rice, soy sauce or seasoning, and salt; toss on low heat 5 minutes.|Season the fish with pepper, garlic and salt and shallow-fry 4 minutes per side.|Serve the rice with the fish.',
    'Frying oil and fish size matter.'],
  ['white-rice-stew-egg', 'White rice and stew with boiled egg', 'Everyday white rice with tomato stew and two boiled eggs.', [L, D], N, 1, 40, '1 plate',
    [['white-rice-cooked', 250, '1 plate', 'rice'], ['tomato-stew', 120, '5 tbsp', 'tomato,stew'], ['egg-boiled', 100, '2 eggs', 'egg,eggs']],
    'Rinse the rice and boil in salted water 15 minutes until tender; drain.|Boil the eggs 9 minutes, cool, peel.|Fry onions in a little oil, add blended tomato and pepper and simmer 20 minutes until the oil floats.|Season with salt and a stock cube, add the eggs for 2 minutes.|Serve rice with stew and eggs.',
    'Stew oil amount varies widely.'],
  ['white-rice-beef-stew', 'White rice with beef stew', 'White rice with tomato stew and boiled beef.', [L, D], N, 2, 45, '1 plate',
    [['white-rice-cooked', 250, '1 plate', 'rice'], ['tomato-stew', 120, '5 tbsp', 'tomato,stew'], ['beef-boiled', 100, '3 pieces', 'beef']],
    'Season beef with onion, salt and a stock cube and boil 30 minutes until tender.|Cook rice in salted water for 15 minutes and drain.|Fry onions, add blended tomato and pepper and simmer 20 minutes.|Add the beef and a little stock; simmer 5 minutes.|Serve over the rice.',
    'Beef cut and fat drive the numbers.'],
  ['ofada-rice-ayamase', 'Ofada rice with ayamase', 'Local ofada rice with spicy green pepper ayamase sauce and beef.', [L, D], N, 2, 60, '1 plate',
    [['ofada-rice-ayamase', 350, '1 plate', 'rice,ofada'], ['beef-boiled', 80, '2 pieces', 'beef'], ['egg-boiled', 50, '1 egg', 'egg']],
    'Boil ofada rice in plenty of water for 30-35 minutes until soft; drain.|Blend green bell pepper, scotch bonnet and onion coarsely.|Heat palm oil until it just darkens, then fry onion and locust beans.|Add the blended pepper and cook 20-25 minutes until the oil separates; season with salt.|Add boiled beef and a halved egg; serve with the rice.',
    'Palm oil quantity varies and drives fat.'],
  ['coconut-rice-chicken', 'Coconut rice with chicken', 'Fragrant coconut rice with a grilled chicken piece.', [L, D], N, 3, 45, '1 plate',
    [['coconut-rice', 300, '1 plate', 'rice,coconut'], ['chicken-grilled-nigerian', 120, '1 piece', 'chicken'], ['cabbage-raw', 50, '1 side', 'cabbage']],
    'Cook rice in coconut milk and water with onion, salt and thyme until tender.|Season the chicken and grill 25 minutes.|Shred cabbage for a side.|Serve the rice with the chicken and cabbage.',
    'Coconut milk richness varies.'],
  ['rice-and-beans-plantain', 'Rice and beans with fried plantain', 'One-pot rice and beans with plantain, a filling vegan lunch.', [L, D], N, 1, 60, '1 plate',
    [['rice-and-beans', 300, '1 plate', 'rice,beans'], ['plantain-fried-dodo', 100, '4-5 slices', 'plantain,dodo']],
    'Boil beans 30 minutes until half cooked.|Add washed rice, enough water, onion, pepper, 1 tbsp palm or vegetable oil and salt.|Cover and cook on low heat 25 minutes until both are soft.|Fry plantain slices in a little oil until golden.|Serve together.',
    'Made without fish or meat stock; check seasoning cubes.'],

  // ---------------- Swallows and soups ----------------
  ['eba-egusi', 'Eba and egusi soup', 'Garri swallow with rich melon-seed soup.', [L, D], N, 2, 50, '1 plate',
    [['eba-garri', 250, '1 medium wrap', 'eba,garri,cassava'], ['egusi-soup', 200, '1 serving', 'egusi,melon']],
    'Boil assorted meat/fish with salt and stock until tender.|Heat palm oil, fry onion, then add ground egusi mixed with a little water and fry until it clumps, 10 minutes.|Add stock, pepper, crayfish and greens; simmer 10 minutes.|Pour hot water on garri, stir hard until smooth to make eba.|Serve the eba with the soup.',
    'Oil and meat quantity make this vary a lot.'],
  ['pounded-yam-efo-riro', 'Pounded yam with efo riro', 'Smooth pounded yam with a rich spinach stew.', [L, D], N, 2, 60, '1 plate',
    [['pounded-yam', 250, '1 medium ball', 'yam,pounded yam'], ['efo-riro', 250, '1 bowl', 'efo,spinach,vegetable']],
    'Boil peeled yam until soft, then pound or blend with a little hot water to a smooth stretchy dough.|Fry onions and blended pepper in palm oil for 10 minutes.|Add locust beans, crayfish, stock and cooked meat or fish.|Stir in chopped spinach and simmer 5 minutes.|Serve the pounded yam with the efo riro.',
    'Palm oil in efo riro varies.'],
  ['amala-ewedu-gbegiri', 'Amala with ewedu and gbegiri', 'Yoruba trio: yam-flour amala, jute-leaf ewedu and bean gbegiri.', [L, D], N, 2, 60, '1 plate',
    [['amala', 250, '1 ball', 'amala,yam flour'], ['gbegiri', 150, '1 ladle', 'gbegiri,beans'], ['spinach-cooked', 100, '3 tbsp', 'ewedu,jute,spinach', 'Ewedu (jute leaves, estimated as cooked greens)'], ['beef-boiled', 60, '2 pieces', 'beef']],
    'Boil peeled beans until very soft, blend smooth and simmer with palm oil, pepper and salt for gbegiri.|Boil ewedu leaves with a pinch of potash/baking soda, then whisk or blend until slimy.|Stir amala flour into boiling water until smooth and stiff.|Warm stew and beef.|Serve the amala with gbegiri, ewedu and beef.',
    'Ewedu is estimated from cooked green vegetables.'],
  ['okra-soup-semo', 'Okra soup with semo', 'Light, quick-cooking okra soup with semolina swallow.', [L, D], N, 2, 40, '1 plate',
    [['okra-soup', 250, '1 bowl', 'okra,soup'], ['semo-semolina', 250, '1 ball', 'semo,semolina']],
    'Boil meat or fish with onion and salt until tender.|Grate or chop okra, add to the stock with pepper, crayfish and 1 tbsp palm oil.|Simmer 5-7 minutes only so it stays green.|Stir semo into boiling water until smooth, turn and cover 2 minutes.|Serve.',
    'Meat/fish chosen changes protein.'],
  ['ogbono-fufu', 'Ogbono soup with fufu', 'Draw soup from ground ogbono seeds served with fufu.', [D], N, 3, 55, '1 plate',
    [['ogbono-soup', 250, '1 bowl', 'ogbono'], ['fufu-cassava', 250, '1 ball', 'fufu,cassava']],
    'Boil assorted meat with stock cubes and onion.|Mix ground ogbono with warm palm oil until it thickens.|Add stock a little at a time, stirring, then pepper, crayfish and greens.|Simmer 10 minutes; add salt to taste.|Serve with fufu.',
    'Palm oil and meat quantity vary.'],
  ['edikang-ikong-pounded-yam', 'Edikang ikong with pounded yam', 'Efik vegetable soup with ugu and waterleaf, with a piece of stockfish.', [D], N, 3, 60, '1 plate',
    [['edikang-ikong', 250, '1 bowl', 'edikang,ugu,waterleaf'], ['pounded-yam', 200, '1 small ball', 'yam'], ['stockfish', 60, '1 piece', 'stockfish,fish']],
    'Boil meat and stockfish with onion and salt until tender.|Heat palm oil and add the stock, pepper and crayfish.|Add chopped waterleaf and cook 3 minutes, then ugu leaves for 2 more minutes; do not add water.|Adjust salt.|Serve with pounded yam.',
    'Stockfish is dried; weight shown is cooked.'],
  ['afang-eba', 'Afang soup with eba', 'Rich afang leaf soup with garri.', [L, D], N, 3, 60, '1 plate',
    [['afang-soup', 250, '1 bowl', 'afang,okazi'], ['eba-garri', 250, '1 ball', 'eba,garri']],
    'Boil assorted meat and stockfish until tender.|Add palm oil, pepper and crayfish to the pot.|Stir in ground afang leaf and waterleaf and simmer 10 minutes.|Season to taste.|Swallow with eba made by stirring garri into hot water.',
    'Oil and meat amounts vary.'],
  ['tuwo-vegetable-soup-goat', 'Tuwo shinkafa with vegetable soup and goat meat', 'Northern-style rice swallow with leafy soup and goat.', [L, D], N, 3, 60, '1 plate',
    [['tuwo-shinkafa', 250, '1 ball', 'tuwo,rice'], ['vegetable-soup', 200, '1 bowl', 'soup,vegetable'], ['goat-meat-cooked', 80, '3 pieces', 'goat,meat']],
    'Boil goat meat with onion, salt and spices until tender.|Fry onion, pepper and palm oil, add stock, crayfish and chopped greens.|Simmer 7 minutes.|Cook soft rice in plenty of water, mash and stir over heat into a smooth dough.|Mould and serve with the soup and goat.',
    'Meat portion matters.'],
  ['ewa-agoyin-agege-bread', 'Ewa agoyin with Agege bread', 'Mashed beans with spicy dark pepper sauce and soft bread.', [B, L, D], N, 1, 60, '1 plate',
    [['ewa-agoyin', 300, '1 plate', 'beans,ewa'], ['agege-bread', 120, '1/3 loaf', 'bread,agege']],
    'Boil beans until very soft; drain and lightly mash.|Fry sliced onions in palm oil until almost burnt and dark.|Add dried pepper and blended chilli; cook down 10 minutes into a rich sauce.|Spoon over the beans and season.|Serve with sliced bread.',
    'Palm oil in the sauce varies.'],
  ['beans-fried-plantain', 'Beans and fried plantain', 'Simple stewed beans with ripe plantain, vegan and cheap.', [L, D], N, 1, 60, '1 plate',
    [['beans-stewed', 300, '1 plate', 'beans'], ['plantain-fried-dodo', 100, '4-5 slices', 'plantain,dodo']],
    'Pick, rinse and boil beans 40-50 minutes until soft.|Add sliced onion, pepper, 1 tbsp palm oil, salt and a little crayfish-free seasoning.|Simmer 10 minutes until creamy.|Fry plantain slices in a little oil until golden.|Serve together.',
    'Oil in the beans varies.'],

  // ---------------- Soups & proteins ----------------
  ['goat-pepper-soup-yam', 'Goat pepper soup with boiled yam', 'Spicy goat pepper soup with boiled yam.', [L, D], N, 3, 60, '1 bowl + yam',
    [['pepper-soup-goat', 350, '1 large bowl', 'goat,pepper soup'], ['boiled-yam', 200, '3 slices', 'yam']],
    'Season goat meat with onion, salt and stock cube; boil 30-40 minutes until tender.|Add pepper soup spice mix, uziza and scent leaf or basil.|Simmer 10 minutes more.|Boil peeled yam in salted water 15-20 minutes.|Serve the hot soup with the yam.',
    'Goat meat amount in the bowl drives protein.'],
  ['catfish-pepper-soup-plantain', 'Catfish pepper soup with boiled plantain', 'Peppery catfish soup with boiled unripe plantain.', [L, D], N, 3, 45, '1 bowl + plantain',
    [['pepper-soup-catfish', 400, '1 large bowl', 'catfish,fish,pepper soup'], ['plantain-boiled', 200, '1 large', 'plantain']],
    'Clean the catfish with salt and lime or hot water.|Boil water with onion, pepper soup spice, salt and stock cube for 10 minutes.|Add the catfish and simmer 10-12 minutes; add scent leaf at the end.|Boil plantain 15 minutes until tender.|Serve together.',
    'Fish portion drives protein.'],
  ['suya-salad', 'Suya with fresh salad', 'Spicy grilled beef suya with onion, tomato, cabbage and cucumber.', [L, D, S], N, 3, 30, '1 portion',
    [['suya-beef', 150, '6-8 sticks', 'suya,beef'], ['tomato-raw', 80, '1 medium', 'tomato'], ['onion-raw', 40, '1/2 onion', 'onion'], ['cabbage-raw', 60, '1 handful', 'cabbage'], ['cucumber', 80, '1/3', 'cucumber']],
    'Slice beef thin and coat with suya spice (contains ground groundnut), a little oil and salt.|Thread on skewers and rest 20 minutes.|Grill over medium heat 6-8 minutes, turning, until cooked.|Slice tomato, onion, cabbage and cucumber.|Serve the suya on the salad with extra spice.',
    'Beef fattiness and spice mix vary.', ['peanut']],
  ['grilled-catfish-yam', 'Grilled catfish with boiled yam', 'Peppery grilled catfish with boiled yam and tomato stew.', [L, D], N, 3, 45, '1 plate',
    [['catfish-grilled', 200, '1 medium', 'catfish,fish'], ['boiled-yam', 250, '4 slices', 'yam'], ['tomato-stew', 80, '4 tbsp', 'tomato,stew']],
    'Clean the catfish and rub with ground pepper, onion, garlic, salt and a little oil.|Grill 10-12 minutes per side until done.|Peel yam, boil 15-20 minutes in salted water.|Warm the stew.|Serve the fish with yam and stew.',
    'Oil used for grilling changes fat.'],
  ['grilled-tilapia-plantain', 'Grilled tilapia with roasted plantain', 'Lean grilled tilapia, roasted plantain (boli) and fresh salad.', [L, D], N, 2, 40, '1 plate',
    [['tilapia-grilled', 200, '1 medium fish', 'tilapia,fish'], ['plantain-roasted-boli', 200, '1 large', 'plantain,boli'], ['tomato-raw', 80, '1 medium', 'tomato'], ['cabbage-raw', 50, '1 side', 'cabbage']],
    'Score the tilapia and rub with pepper, ginger, garlic, onion and salt.|Grill 8-10 minutes per side.|Roast peeled plantain over charcoal or in the oven at 200°C for 20 minutes.|Slice tomato and cabbage for a salad.|Serve together.',
    'Fish size drives protein.'],
  ['nigerian-salad-egg-chicken', 'Nigerian salad with egg and chicken', 'Creamy mixed salad with boiled egg and grilled chicken.', [L, D], N, 2, 25, '1 plate',
    [['nigerian-salad', 250, '1 large bowl', 'salad,vegetables'], ['egg-boiled', 100, '2 eggs', 'egg,eggs'], ['chicken-grilled-nigerian', 100, '1 piece', 'chicken']],
    'Boil eggs 9 minutes, cool, peel.|Chop lettuce, cabbage, cucumber, tomato and carrot.|Mix with a modest amount of salad cream and the sweetcorn or peas.|Grill or reheat the chicken piece.|Serve the salad topped with eggs and chicken.',
    'Salad cream amount is the main variable.'],
  ['abacha-smoked-fish', 'Abacha with smoked fish', 'Igbo African salad of shredded cassava with palm-oil sauce and fish.', [L, D], N, 2, 30, '1 plate',
    [['abacha', 300, '1 plate', 'abacha,cassava'], ['smoked-fish', 50, '1 piece', 'smoked fish,fish']],
    'Soak dried abacha in warm water 2 minutes and drain.|Mix palm oil with potash (akaun) to a creamy yellow sauce; add pepper, crayfish and ground seasoning.|Toss in the abacha with sliced onion and ugba.|Add flaked smoked fish and garden egg leaves.|Serve at room temperature.',
    'Palm oil amount and ugba drive the numbers.'],

  // ---------------- Vegetarian/vegan ----------------
  ['yam-garden-egg-sauce', 'Boiled yam with garden egg sauce', 'Boiled yam with a vegan garden-egg and tomato sauce.', [L, D], N, 1, 40, '1 plate',
    [['boiled-yam', 300, '5 slices', 'yam'], ['garden-egg', 150, '4 small', 'garden egg,eggplant'], ['tomato-raw', 100, '1 large', 'tomato'], ['palm-oil', 10, '2 tsp', 'palm oil']],
    'Peel yam, cut in slices and boil in salted water 15-20 minutes.|Boil garden eggs 5 minutes, then mash roughly.|Heat palm oil, fry onion, then add blended tomato and pepper and cook 10 minutes.|Stir in the garden eggs, salt and simmer 5 minutes.|Serve over or beside the yam.',
    'Vegan with vegetable seasoning; skip stock cubes.'],
  ['lentil-rice-bowl', 'Lentil and brown rice bowl', 'Lentils with brown rice, spinach and tomato, rich in fibre.', [L, D], I, 1, 30, '1 bowl',
    [['lentils-cooked', 250, '1 large cup', 'lentils'], ['rice-brown-cooked', 120, '3/4 cup', 'rice,brown rice'], ['spinach-cooked', 80, '2 handfuls', 'spinach,ugwu'], ['tomato-raw', 60, '1 small', 'tomato'], ['olive-oil', 8, '2 tsp', 'olive oil,oil']],
    'Rinse lentils and boil 20 minutes until soft; drain.|Fry onion, garlic and tomato in the oil 5 minutes with cumin or curry powder.|Stir in lentils and spinach; cook 3 minutes.|Season with salt and pepper.|Serve over the brown rice.',
    'Cooking oil is the variable.'],
  ['tofu-stir-fry-rice', 'Tofu and vegetable stir-fry with rice', 'Pan-fried tofu with broccoli, carrot and peppers over rice.', [L, D], I, 2, 25, '1 plate',
    [['tofu-firm', 150, '1 block', 'tofu'], ['white-rice-cooked', 200, '1 cup', 'rice'], ['broccoli-cooked', 100, '1 cup', 'broccoli'], ['carrot-raw', 60, '1 small', 'carrot'], ['bell-pepper-red', 60, '1/2', 'pepper,bell pepper'], ['coconut-oil', 10, '2 tsp', 'oil']],
    'Press the tofu 10 minutes and cut into cubes.|Fry the tofu in 1 tsp oil until golden on all sides; set aside.|Stir-fry sliced vegetables in the rest of the oil 4 minutes with garlic and ginger.|Return the tofu, add soy sauce and a splash of water, toss 1 minute.|Serve over the rice.',
    'Soy sauce also adds gluten and salt.', ['soy']],
  ['chickpea-curry-bowl', 'Chickpea curry-style bowl', 'Chickpeas simmered in tomato, onion and curry spices over rice.', [L, D], I, 1, 30, '1 bowl',
    [['chickpeas-cooked', 250, '1 large cup', 'chickpeas'], ['tomato-raw', 100, '1 large', 'tomato'], ['onion-raw', 50, '1/2', 'onion'], ['coconut-oil', 8, '2 tsp', 'oil'], ['white-rice-cooked', 180, '1 cup', 'rice']],
    'Fry sliced onion in the oil until soft, 4 minutes.|Add garlic, ginger, curry powder and cook 1 minute.|Add blended tomato and simmer 8 minutes.|Add chickpeas and a cup of water; simmer 10 minutes until thick.|Serve over rice.',
    'Chickpeas count dominates calories.'],
  ['moi-moi-and-plantain', 'Moi moi with boiled plantain', 'Steamed bean pudding with boiled plantain, vegan and filling.', [L, D], N, 1, 60, '1 plate',
    [['moi-moi', 250, '1 large wrap', 'moi moi,beans'], ['plantain-boiled', 150, '1 medium', 'plantain']],
    'Blend peeled soaked beans with pepper, onion and water to a thick paste.|Add salt, a little palm or vegetable oil and seasoning.|Pour into foil or leaves and steam 40 minutes.|Boil plantain 15 minutes.|Serve together.',
    'Egg or fish added to moi moi would change the tags.'],
  ['chicken-rice-broccoli', 'Chicken breast with rice and broccoli', 'Classic lean meal: grilled chicken breast, rice and steamed broccoli.', [L, D], I, 2, 30, '1 plate',
    [['chicken-breast-cooked', 150, '1 breast', 'chicken'], ['white-rice-cooked', 200, '1 cup', 'rice'], ['broccoli-cooked', 120, '1 cup', 'broccoli'], ['olive-oil', 8, '2 tsp', 'olive oil,oil']],
    'Season the chicken with salt, pepper, garlic and paprika.|Cook in 1 tsp oil over medium heat 6-7 minutes per side until no pink remains.|Boil rice in salted water until tender.|Steam broccoli 4 minutes.|Slice the chicken and serve with the rice, broccoli and remaining oil.',
    'Cooked weights; raw chicken is about 30% heavier.'],
  ['tuna-salad-wheat', 'Tuna salad with whole-wheat bread', 'Tuna with lettuce, tomato and cucumber, dressed with olive oil.', [L], I, 2, 10, '1 bowl + 2 slices',
    [['tuna-canned-water', 120, '1 tin', 'tuna,fish'], ['lettuce', 60, '2 handfuls', 'lettuce'], ['tomato-raw', 80, '1 medium', 'tomato'], ['cucumber', 80, '1/3', 'cucumber'], ['olive-oil', 10, '2 tsp', 'olive oil,oil'], ['bread-whole-wheat', 70, '2 slices', 'bread']],
    'Drain the tuna well.|Chop lettuce, tomato and cucumber into a bowl.|Add the tuna and dress with olive oil, lemon or vinegar, salt and pepper.|Toast the bread and serve alongside.',
    'Oil dressing is the swing factor.'],
  ['salmon-sweet-potato-greens', 'Baked salmon with sweet potato and green beans', 'Omega-3 rich salmon with roast sweet potato and beans.', [D], I, 3, 35, '1 plate',
    [['salmon-cooked', 150, '1 fillet', 'salmon,fish'], ['sweet-potato-baked', 200, '1 large', 'sweet potato'], ['green-beans-cooked', 120, '1 cup', 'green beans'], ['olive-oil', 8, '2 tsp', 'olive oil,oil']],
    'Heat the oven to 200°C and bake the sweet potato 25 minutes.|Season the salmon with salt, pepper, lemon and garlic.|Bake the salmon 12-15 minutes.|Boil the green beans 4 minutes.|Plate and drizzle with the oil.',
    'Fillet size and oil vary.'],
  ['beef-mince-pasta', 'Spaghetti with beef mince sauce', 'Hearty pasta with tomato and minced beef sauce.', [L, D], I, 2, 30, '1 plate',
    [['pasta-cooked', 250, '1 plate', 'pasta,spaghetti'], ['beef-mince-cooked', 100, '1 cup', 'beef,mince'], ['tomato-stew', 100, '4 tbsp', 'tomato,stew']],
    'Boil the pasta in salted water 9-10 minutes and drain.|Brown the mince with onion and garlic in a dry pan.|Add tomato stew or passata, thyme and salt; simmer 12 minutes.|Toss with the pasta and serve.',
    'Beef fat and oil in the sauce vary.'],
  ['turkey-sweet-potato', 'Grilled turkey with sweet potato and cabbage', 'Lean turkey breast with roasted sweet potato and cabbage.', [L, D], I, 3, 35, '1 plate',
    [['turkey-breast-cooked', 150, '1 portion', 'turkey'], ['sweet-potato-baked', 200, '1 large', 'sweet potato'], ['cabbage-raw', 100, '1 cup', 'cabbage'], ['olive-oil', 8, '2 tsp', 'oil']],
    'Rub the turkey with salt, pepper, garlic and thyme.|Grill or pan-cook 6 minutes per side until cooked through.|Bake the sweet potato 25 minutes at 200°C.|Stir-fry sliced cabbage in the oil 3 minutes.|Serve together.',
    'Cooked weights.'],
  ['shrimp-rice-veg', 'Shrimp and vegetable rice', 'Quick pan-fried shrimp with rice and peppers.', [L, D], I, 3, 25, '1 plate',
    [['shrimp-cooked', 150, '1 cup', 'shrimp,prawns'], ['white-rice-cooked', 220, '1 cup', 'rice'], ['bell-pepper-red', 80, '1/2', 'pepper'], ['onion-raw', 40, '1/2', 'onion'], ['olive-oil', 10, '2 tsp', 'oil']],
    'Heat the oil and fry sliced onion and pepper 3 minutes.|Add garlic and shrimp with salt, pepper and paprika; cook 3 minutes.|Stir in the cooked rice and warm through.|Squeeze lemon over before serving.',
    'Shrimp are shellfish; check allergies.'],
  ['quinoa-egg-bowl', 'Quinoa and egg veggie bowl', 'Quinoa with boiled eggs, spinach and tomato.', [L], I, 2, 20, '1 bowl',
    [['quinoa-cooked', 200, '1 cup', 'quinoa'], ['egg-boiled', 100, '2 eggs', 'egg,eggs'], ['spinach-cooked', 80, '2 handfuls', 'spinach'], ['tomato-raw', 80, '1 medium', 'tomato'], ['avocado', 50, '1/4', 'avocado']],
    'Rinse quinoa and simmer in twice its volume of water 12-15 minutes.|Boil eggs 9 minutes and halve.|Wilt the spinach in a hot pan with garlic.|Combine in a bowl with tomato and avocado, and season with salt and lemon.',
    'Avocado size varies.'],
  ['whey-oats-shake', 'Protein oats with milk', 'High-protein breakfast oats with whey and milk.', [B], I, 2, 10, '1 bowl',
    [['oats-dry', 60, '2/3 cup', 'oats'], ['milk-whole', 200, '1 cup', 'milk'], ['whey-protein-powder', 30, '1 scoop', 'whey,protein powder'], ['banana', 100, '1 medium', 'banana']],
    'Cook the oats in the milk for 4 minutes until thick.|Cool for 1 minute so the whey does not clump.|Stir in the whey powder.|Top with sliced banana.',
    'Scoop size and product vary.', ['dairy']],
  ['beef-steak-potato', 'Pan-seared steak with potatoes and salad', 'Lean sirloin with boiled potatoes and tomato salad for muscle gain.', [D], I, 3, 30, '1 plate',
    [['steak-sirloin', 180, '1 steak', 'beef,steak'], ['potato-boiled', 300, '3 medium', 'potato,irish potato'], ['tomato-raw', 80, '1 medium', 'tomato'], ['lettuce', 50, '1 side', 'lettuce'], ['olive-oil', 10, '2 tsp', 'oil']],
    'Boil potatoes 15 minutes in salted water and drain.|Season the steak with salt and pepper.|Sear in a very hot pan with half the oil 3-4 minutes per side, then rest 3 minutes.|Toss tomato and lettuce with the remaining oil and salt.|Slice the steak and serve.',
    'Cooked weights.'],
  ['chicken-wrap-veg', 'Chicken wrap with salad', 'Tortilla wrap with grilled chicken, lettuce and tomato.', [L], I, 2, 15, '1 large wrap',
    [['tortilla-wrap', 100, '1 large', 'wrap,tortilla'], ['chicken-breast-cooked', 120, '1 breast', 'chicken'], ['lettuce', 40, '1 handful', 'lettuce'], ['tomato-raw', 60, '1 small', 'tomato'], ['yoghurt-plain', 40, '2 tbsp', 'yoghurt']],
    'Slice the cooked chicken.|Warm the wrap in a dry pan 20 seconds per side.|Layer lettuce, tomato and chicken.|Spoon on the yoghurt, add salt and pepper, fold and roll tightly.',
    'Wrap size varies.'],

  // ---------------- More Nigerian high energy ----------------
  ['jollof-spaghetti-egg', 'Spaghetti jollof with boiled egg', 'Pasta cooked in jollof sauce with a boiled egg.', [L, D], N, 1, 35, '1 plate',
    [['spaghetti-jollof', 300, '1 plate', 'spaghetti,pasta'], ['egg-boiled', 100, '2 eggs', 'egg,eggs']],
    'Break spaghetti and boil 8 minutes in salted water; drain.|Fry onion and blended tomato and pepper in a little oil 15 minutes.|Add curry, thyme, stock cube and salt; add the spaghetti and stir 3 minutes.|Boil the eggs 9 minutes, peel and halve.|Serve topped with the eggs.',
    'Oil used varies.'],
  ['yam-porridge-fish', 'Yam porridge with fish', 'Yam pottage cooked in palm oil with flaked fish.', [L, D], N, 2, 45, '1 plate',
    [['yam-porridge', 350, '1 plate', 'yam,porridge'], ['smoked-fish', 60, '1 piece', 'smoked fish,fish']],
    'Cut yam into cubes and rinse.|Fry onion, pepper and blended tomato in palm oil 5 minutes.|Add yam, water to barely cover, stock cube and salt.|Simmer 15 minutes, add flaked smoked fish and greens.|Cook 5 minutes more until thick.',
    'Palm oil quantity varies.'],
  ['gizdodo-yam', 'Gizdodo with boiled yam', 'Gizzard and ripe plantain stir-fry with boiled yam.', [D], N, 3, 40, '1 plate',
    [['gizdodo', 250, '1 bowl', 'gizzard,plantain'], ['boiled-yam', 200, '3 slices', 'yam']],
    'Boil gizzards with onion, salt and spices 25 minutes until tender.|Dice plantain and fry until golden.|Fry onion, bell pepper and tomato; add the gizzards and plantain.|Toss 3 minutes and serve with the yam.',
    'Frying oil used.'],
  ['beans-and-rice-egg', 'Beans, rice and fried egg', 'Budget plate of rice and beans with a fried egg.', [L, D], N, 1, 45, '1 plate',
    [['rice-and-beans', 300, '1 plate', 'rice,beans'], ['egg-fried', 50, '1 egg', 'egg,eggs']],
    'Cook the rice and beans together with onion, pepper and a little palm oil until soft.|Season with salt and a pinch of crayfish-free spice.|Fry the egg in 1 tsp oil.|Top the rice and beans with the egg.',
    'Oil used.'],
  ['kilishi-bread-snack', 'Kilishi with bread and tomato', 'Dried spiced beef jerky as a high-protein quick plate.', [S, L], N, 3, 5, '1 portion',
    [['kilishi', 50, '1 handful', 'kilishi,beef'], ['agege-bread', 60, '2 slices', 'bread'], ['tomato-raw', 80, '1 medium', 'tomato']],
    'Slice the tomato and onion.|Tear the kilishi into strips.|Eat with the bread and tomato.|Wash it down with water or unsweetened tea.',
    'Kilishi spice contains groundnut.', ['peanut']],
  ['asun-fried-plantain', 'Asun with fried plantain', 'Peppered grilled goat (asun) with fried plantain.', [D, S], N, 3, 40, '1 plate',
    [['asun', 150, '1 portion', 'goat,asun'], ['plantain-fried-dodo', 100, '4-5 slices', 'plantain,dodo']],
    'Marinate chopped goat with pepper, onion, salt and stock cube; boil until nearly tender.|Grill or fry until browned.|Toss with chopped scotch bonnet, onion and a little oil.|Fry plantain slices until golden and serve.',
    'Peppering oil varies.'],

  // ---------------- Snacks ----------------
  ['roasted-plantain-groundnut', 'Roasted plantain (boli) with groundnuts', 'Classic roadside snack of roasted plantain and groundnuts.', [S], N, 1, 20, '1 plantain + groundnuts',
    [['plantain-roasted-boli', 150, '1 medium', 'plantain,boli'], ['groundnuts-roasted', 30, '1 handful', 'groundnut,groundnuts,peanuts']],
    'Peel the plantain and brush with a little oil.|Roast over charcoal or at 200°C for 20 minutes, turning.|Serve hot with the roasted groundnuts.|Eat while the plantain is still warm.',
    'Groundnut portion drives calories.'],
  ['kuli-kuli-kunu', 'Kuli-kuli with kunu', 'Crunchy groundnut cake with a cold millet drink.', [S], N, 1, 5, '1 portion',
    [['kuli-kuli', 30, '1 handful', 'kuli kuli,groundnut'], ['kunu', 300, '1 cup', 'kunu']],
    'Break the kuli-kuli into pieces.|Chill the kunu or serve at room temperature.|Eat together.|Drink the kunu within a day of buying it, since it spoils quickly.',
    'Brands vary.'],
  ['akara-snack', 'Akara balls', 'Quick fried bean cakes as a savoury snack.', [S], N, 1, 25, '4 balls',
    [['akara', 100, '4 balls', 'akara,beans']],
    'Blend peeled beans with onion and pepper and whisk the batter.|Season with salt.|Fry spoonfuls in hot oil 3 minutes per side.|Drain on paper and eat warm.',
    'Absorbed oil varies.'],
  ['moi-moi-snack', 'Moi moi (small wrap)', 'A small steamed bean pudding as a light, vegan snack.', [S], N, 1, 55, '1 wrap',
    [['moi-moi', 200, '1 wrap', 'moi moi,beans']],
    'Blend soaked, peeled beans with pepper and onion.|Season with salt and a little oil.|Pour into foil and steam 40 minutes.|Unwrap and eat warm.',
    'Egg or fish added changes the tags.'],
  ['boiled-egg-veg', 'Boiled eggs with cucumber and tomato', 'Light protein snack: 2 boiled eggs with crunchy veg.', [S], I, 1, 12, '2 eggs + veg',
    [['egg-boiled', 100, '2 eggs', 'egg,eggs'], ['cucumber', 80, '1/3', 'cucumber'], ['tomato-raw', 80, '1 medium', 'tomato'], ['bread-whole-wheat', 35, '1 slice', 'bread']],
    'Boil the eggs 9 minutes, cool in cold water and peel.|Slice cucumber and tomato.|Sprinkle with salt and pepper Sprinkle with salt and pepper and eat with the bread.|Add a little pepper or chilli flakes if you like heat.',
    'Portion of bread is optional.'],
  ['apple-peanut-butter', 'Apple with peanut butter', 'Crisp apple slices with peanut butter.', [S], I, 1, 5, '1 apple + 2 tbsp',
    [['apple', 180, '1 medium', 'apple'], ['peanut-butter', 30, '2 tbsp', 'peanut butter,groundnut']],
    'Wash and slice the apple.|Spread or dip the slices in peanut butter.|Measure the peanut butter so it stays a snack.|Squeeze a little lime on the apple to keep it from browning.',
    'Peanut butter portion matters.'],
  ['hummus-veg-sticks', 'Hummus with carrot and cucumber', 'Plant-based dip with raw vegetable sticks and bread.', [S], I, 2, 10, '1 portion',
    [['hummus', 70, '4 tbsp', 'hummus,chickpeas'], ['carrot-raw', 100, '1 medium', 'carrot'], ['cucumber', 80, '1/3', 'cucumber'], ['bread-whole-wheat', 35, '1 slice', 'bread']],
    'Cut carrot and cucumber into sticks.|Toast the bread and cut into strips.|Dip in the hummus.|Keep leftovers in the fridge and eat within 3 days.',
    'Store-bought hummus varies.'],
  ['cottage-cheese-pawpaw', 'Cottage cheese with pawpaw', 'Creamy high-protein cheese with sweet pawpaw.', [S, B], I, 2, 5, '1 bowl',
    [['cottage-cheese', 150, '2/3 cup', 'cottage cheese,cheese'], ['pawpaw', 150, '1 cup', 'pawpaw,papaya']],
    'Cube the pawpaw.|Spoon the cottage cheese into a bowl.|Top with the pawpaw and a little black pepper or lime.|Eat straight away while the pawpaw is cold.',
    'Cheese brand varies.'],
];

export const SEED_MEALS: Meal[] = build(ROWS);
export const SEED_MEALS_BY_ID: Map<string, Meal> = new Map(SEED_MEALS.map((m) => [m.id, m]));

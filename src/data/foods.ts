import type { Food, FoodServing } from '../types/nutrition.ts';

/**
 * Seed food catalogue. All values are per 100 g of the food AS EATEN
 * (cooked/prepared for cooked foods); drinks are per 100 ml treated as 100 g.
 * International basics follow USDA FoodData Central (rounded). Nigerian dishes use
 * published West African / FAO-INFOODS style values and recipe-based estimates; prepared
 * dishes vary a lot with recipe (oil, meat, portion), so treat them as typical estimates.
 */

type SourceCode = 'nc' | 'nt' | 'nw' | 'nl' | 'nu' | 'iu' | 'ib';

const SOURCES: Record<SourceCode, string> = {
  nc: 'Typical home-cooked estimate (varies by recipe)',
  nt: 'West African food composition tables / FAO-INFOODS (approx.)',
  nw: 'West African Food Composition Table, FAO/INFOODS 2019',
  nl: 'Laboratory analysis in a published study',
  nu: 'USDA FoodData Central (approx.)',
  iu: 'USDA FoodData Central (approx.)',
  ib: 'Typical commercial/prepared values (varies by brand)',
};

type Row = [
  code: SourceCode,
  slug: string,
  name: string,
  category: string,
  kcal: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
  servings: Array<[string, number]>,
  defaultServing: number,
  aliases?: string[],
];

function build(rows: Row[]): Food[] {
  return rows.map((r) => {
    const [code, slug, name, category, kcal, proteinG, carbsG, fatG, svs, defaultServing, aliases] = r;
    const servings: FoodServing[] = svs.map(([label, grams]) => ({ label, grams }));
    if (!servings.some((s) => s.label === '100 g')) servings.push({ label: '100 g', grams: 100 });
    const food: Food = {
      id: `food-${slug}`,
      name,
      category,
      region: code[0] === 'n' ? 'nigerian' : 'international',
      per100g: { kcal, proteinG, carbsG, fatG },
      servings,
      defaultServing,
      source: SOURCES[code],
    };
    if (aliases && aliases.length) food.aliases = aliases;
    if (PREP_NOTES[slug]) food.prepNote = PREP_NOTES[slug];
    if (OIL_VARIES.has(slug)) food.oilVaries = true;
    return food;
  });
}

const RD = 'Rice dishes';
const NS = 'Nigerian staples';
const SS = 'Soups & stews';
const PR = 'Proteins';
const SN = 'Snacks & street food';
const DR = 'Drinks';
const FR = 'Fruit';
const VG = 'Vegetables';
const GB = 'Grains & bread';
const DE = 'Dairy & eggs';
const FN = 'Fats & nuts';
const FS = 'Fast food & sweets';
const SU = 'Supplements';

/** What a number assumes, in plain words. Shown when someone picks a portion. */
const PREP_NOTES: Record<string, string> = {
  'jollof-rice': 'Counts the rice only. Party jollof often has more oil than home-cooked.',
  'fried-rice-nigerian': 'Counts the rice and vegetables, without the meat or fish beside it.',
  'white-rice-cooked': 'Plain rice cooked in water. Softer rice holds more water, so it has fewer calories for the same weight.',
  'ofada-rice-ayamase': 'Rice and sauce together. Ayamase is oily, so the oil makes the biggest difference.',
  'coconut-rice': 'Rice cooked in coconut milk. Thicker coconut milk means more fat.',
  'rice-and-stew': 'About three parts rice to one part stew, without the meat.',
  'spaghetti-jollof': 'Counts the pasta and sauce, without the meat or fish beside it.',
  'tuwo-shinkafa': 'Counts the tuwo only. Log the soup separately.',
  'tuwo-masara': 'Counts the tuwo only. Log the soup separately.',
  'eba-garri': 'Counts the eba only. A stiffer eba has less water, so it has more calories for the same size.',
  'fufu-cassava': 'Counts the fufu only. Log the soup separately.',
  'pounded-yam': 'Counts the pounded yam only. Log the soup separately.',
  'amala': 'Counts the amala only. Log the soup separately.',
  'semo-semolina': 'Counts the semo only. Log the soup separately.',
  'egusi-soup': 'Soup with some meat or fish in it, without the swallow. Much of the fat comes from the melon seeds, so less oil only helps so far.',
  'efo-riro': 'Vegetable soup with palm oil and some meat or fish, without the swallow.',
  'ogbono-soup': 'Soup with some meat or fish, without the swallow. The ogbono seeds are high in fat themselves. One lab study measured a thicker, meatier version at 133 kcal per 100 g.',
  'okra-soup': 'Soup with some meat or fish, without the swallow. One lab study measured a similar soup at 88 kcal per 100 g.',
  'vegetable-soup': 'Soup with palm oil and some meat or fish, without the swallow.',
  'edikang-ikong': 'Soup with palm oil, meat and fish, without the swallow.',
  'afang-soup': 'Soup with palm oil, meat and fish, without the swallow.',
  'bitterleaf-soup': 'Soup with palm oil, meat and fish, without the swallow.',
  'banga-soup': 'The fat comes from the palm fruit itself, so it stays high even without added oil.',
  'tomato-stew': 'The sauce only, without the meat or fish. Fried stews can hold much more oil.',
  'fish-stew': 'Sauce with fish. Log rice or yam separately.',
  'beans-stewed': 'Beans cooked with palm oil. Without oil, use boiled beans.',
  'ewa-agoyin': 'Mashed beans with the fried pepper sauce. The sauce holds most of the oil.',
  'moi-moi': 'Steamed, with a little oil. Egg, fish or corned beef inside adds protein and calories.',
  'akara': 'Deep-fried. How much oil it soaks up depends on how hot the oil is.',
  'fried-yam': 'Deep-fried. The West African table lists 262 kcal per 100 g for yam fried longer.',
  'yam-porridge': 'Yam cooked with palm oil and pepper. Fish or meat is extra.',
  'plantain-fried-dodo': 'Shallow-fried ripe plantain. The West African table lists well-fried plantain at 375 kcal per 100 g, so choose more oil if yours is dark and oily.',
  'suya-beef': 'Grilled beef with groundnut spice and oil brushed on. Fatty cuts are higher.',
  'chicken-fried-nigerian': 'Fried with the skin on. Taking the skin off removes much of the fat.',
  'fried-fish': 'Fried whole or in pieces. Oily fish such as titus are higher.',
  'masa': 'Lab value for rice masa, measured without honey, suya or soup. Oil from the pan adds more.',
  'miyan-kuka': 'Lab value for the soup only. More meat or oil raises it.',
  'ewedu': 'Lab value for plain ewedu. Log gbegiri, stew and meat separately.',
  'fura': 'The millet dough on its own. For fura with milk, use Fura da nono.',
  'pap-plain': 'No sugar or milk. Log those separately, or use the sweetened version.',
  'beef-boiled': 'Average stewing cuts. Lean beef is lower and fatty beef is higher.',
};
/** Dishes where the cook's oil changes the total most. People can pick less or more, see adjustForOil(). */
const OIL_VARIES = new Set(
  'jollof-rice fried-rice-nigerian ofada-rice-ayamase coconut-rice rice-and-stew spaghetti-jollof egusi-soup efo-riro ogbono-soup okra-soup vegetable-soup edikang-ikong afang-soup bitterleaf-soup tomato-stew fish-stew beans-stewed ewa-agoyin moi-moi akara fried-yam yam-porridge yam-egg-sauce plantain-fried-dodo chicken-fried-nigerian fried-fish masa miyan-kuka gizdodo asun indomie-egg egg-fried omelette'.split(' '),
);

const ROWS: Row[] = [
  // ---------- Nigerian: rice dishes ----------
  ['nc', 'jollof-rice', 'Jollof rice', RD, 160, 3, 28, 4, [['1 plate (300 g)', 300], ['1 serving spoon (120 g)', 120], ['1 cup (180 g)', 180]], 0, ['party jollof', 'jollof']],
  ['nc', 'fried-rice-nigerian', 'Fried rice (Nigerian)', RD, 170, 4, 27, 5, [['1 plate (300 g)', 300], ['1 serving spoon (120 g)', 120], ['1 cup (180 g)', 180]], 0, ['fried rice', 'nigerian fried rice']],
  ['nu', 'white-rice-cooked', 'White rice (cooked)', RD, 130, 2.7, 28, 0.3, [['1 plate (300 g)', 300], ['1 cup (cooked, 160 g)', 160], ['1 serving spoon (100 g)', 100]], 1, ['boiled rice', 'plain rice', 'steamed rice']],
  ['nc', 'ofada-rice-ayamase', 'Ofada rice with ayamase sauce', RD, 180, 5, 22, 8, [['1 plate (350 g)', 350], ['1 small plate (250 g)', 250]], 0, ['ofada', 'ofada stew', 'ayamase', 'designer stew', 'green pepper stew']],
  ['nc', 'coconut-rice', 'Coconut rice', RD, 175, 3, 27, 6, [['1 plate (300 g)', 300], ['1 cup (180 g)', 180]], 0, []],
  ['nc', 'rice-and-stew', 'Rice and tomato stew', RD, 155, 3.5, 25, 4.5, [['1 plate (300 g)', 300], ['1 cup (180 g)', 180]], 0, ['white rice and stew', 'rice and sauce', 'rice stew']],
  ['nc', 'rice-and-beans', 'Rice and beans', RD, 150, 5, 25, 3, [['1 plate (300 g)', 300], ['1 cup (180 g)', 180]], 0, ['waka', 'waakye', 'rice beans']],
  ['nc', 'spaghetti-jollof', 'Spaghetti jollof', RD, 165, 4, 27, 4.5, [['1 plate (300 g)', 300], ['1 cup (170 g)', 170]], 0, ['jollof spaghetti', 'jollof pasta', 'nigerian spaghetti']],
  ['nt', 'tuwo-shinkafa', 'Tuwo shinkafa (rice swallow)', NS, 130, 2.5, 29, 0.3, [['1 medium ball (250 g)', 250], ['1 small ball (150 g)', 150]], 0, ['tuwo', 'rice tuwo', 'swallow']],
  ['nw', 'tuwo-masara', 'Tuwo masara (maize swallow)', NS, 130, 2.3, 26.8, 1.1, [['1 medium ball (250 g)', 250], ['1 small ball (150 g)', 150]], 0, ['tuwo masara', 'maize tuwo', 'corn swallow', 'swallow']],

  // ---------- Nigerian: swallows ----------
  ['nt', 'eba-garri', 'Eba (garri)', NS, 145, 0.5, 35, 0.2, [['1 tennis-ball-size ball (250 g)', 250], ['1 small ball (150 g)', 150], ['1 large wrap (350 g)', 350]], 0, ['eba', 'garri', 'gari', 'swallow', 'cassava swallow']],
  ['nt', 'fufu-cassava', 'Fufu (cassava)', NS, 150, 0.6, 36, 0.2, [['1 medium ball (250 g)', 250], ['1 small ball (150 g)', 150]], 0, ['fufu', 'akpu', 'foofoo', 'swallow']],
  ['nt', 'pounded-yam', 'Pounded yam', NS, 130, 1.8, 30, 0.2, [['1 medium ball (250 g)', 250], ['1 small ball (150 g)', 150], ['1 large wrap (350 g)', 350]], 0, ['iyan', 'pounded iyan', 'swallow']],
  ['nt', 'amala', 'Amala (yam flour)', NS, 125, 1.7, 29, 0.2, [['1 medium ball (250 g)', 250], ['1 small ball (150 g)', 150]], 0, ['amala isu', 'yam flour swallow', 'elubo', 'swallow']],
  ['nt', 'semo-semolina', 'Semo (semolina swallow)', NS, 110, 3.5, 22, 0.4, [['1 medium ball (250 g)', 250], ['1 small ball (150 g)', 150]], 0, ['semo', 'semovita', 'semolina', 'swallow']],

  // ---------- Nigerian: soups & stews ----------
  ['nc', 'egusi-soup', 'Egusi soup (with meat/fish)', SS, 190, 9, 4, 16, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['egusi', 'melon seed soup']],
  ['nc', 'efo-riro', 'Efo riro', SS, 130, 7, 4, 10, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['efo', 'spinach stew', 'vegetable stew', 'efo elegusi']],
  ['nc', 'ogbono-soup', 'Ogbono soup', SS, 170, 8, 5, 14, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['ogbono', 'draw soup', 'apon']],
  ['nc', 'okra-soup', 'Okra soup', SS, 80, 6, 5, 4, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['okro soup', 'okro', 'okra', 'ila alasepo']],
  ['nc', 'vegetable-soup', 'Vegetable soup (ugwu/pumpkin leaf)', SS, 110, 8, 3, 8, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['efo soup', 'ugu soup', 'ugwu soup', 'edi soup']],
  ['nc', 'edikang-ikong', 'Edikang ikong', SS, 120, 9, 3, 8, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['edikaikong', 'edikan ikong', 'vegetable soup calabar']],
  ['nc', 'afang-soup', 'Afang soup', SS, 140, 9, 4, 10, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['afang', 'okazi soup']],
  ['nc', 'bitterleaf-soup', 'Bitterleaf soup (onugbu)', SS, 140, 10, 3, 10, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['onugbu', 'ofe onugbu', 'bitter leaf soup', 'bitterleaf']],
  ['nc', 'banga-soup', 'Banga soup (ofe akwu)', SS, 190, 6, 5, 16, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['banga', 'ofe akwu', 'palm nut soup', 'abak']],
  ['nc', 'ofe-nsala', 'Ofe nsala (white soup)', SS, 110, 9, 3, 7, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['nsala', 'white soup', 'ofe nsala']],
  ['nc', 'gbegiri', 'Gbegiri (bean soup)', SS, 90, 5, 10, 3, [['1 serving (200 g)', 200], ['1 ladle (120 g)', 120]], 0, ['beans soup', 'abula']],
  ['nc', 'pepper-soup-goat', 'Pepper soup (goat meat)', SS, 60, 8, 1.5, 2.5, [['1 bowl (350 g)', 350], ['1 cup (240 g)', 240]], 0, ['goat pepper soup', 'isi ewu soup', 'pepper soup']],
  ['nc', 'pepper-soup-catfish', 'Pepper soup (catfish)', SS, 65, 9, 1, 2.8, [['1 bowl (350 g)', 350], ['1 cup (240 g)', 240]], 0, ['catfish pepper soup', 'point and kill', 'pepper soup']],
  ['nc', 'tomato-stew', 'Nigerian tomato stew/sauce', SS, 110, 2, 6, 9, [['1 serving spoon (80 g)', 80], ['1 ladle (150 g)', 150]], 0, ['stew', 'obe ata', 'red stew', 'pepper sauce', 'ata dindin', 'sauce']],
  ['nc', 'fish-stew', 'Fish stew', SS, 120, 8, 5, 8, [['1 serving (200 g)', 200], ['1 ladle (150 g)', 150]], 0, ['fish sauce', 'stew with fish']],

  // ---------- Nigerian: beans, yam, plantain ----------
  ['nc', 'beans-stewed', 'Stewed beans (with palm oil)', NS, 150, 7, 20, 5, [['1 plate (300 g)', 300], ['1 serving spoon (150 g)', 150]], 0, ['beans', 'ewa riro', 'honey beans', 'ewa', 'porridge beans']],
  ['nw', 'beans-boiled', 'Beans (boiled, plain)', NS, 122, 8.9, 17.6, 0.7, [['1 cup (170 g)', 170], ['1 plate (300 g)', 300]], 0, ['boiled beans', 'black-eyed peas', 'brown beans', 'ewa']],
  ['nc', 'ewa-agoyin', 'Ewa agoyin (mashed beans & pepper sauce)', NS, 160, 6, 19, 7, [['1 plate (300 g)', 300], ['1 small portion (200 g)', 200]], 0, ['agoyin', 'ewa aganyin', 'mashed beans', 'ewa agonyin']],
  ['nc', 'moi-moi', 'Moi moi', NS, 150, 9, 15, 6, [['1 wrap (200 g)', 200], ['1 small wrap (120 g)', 120]], 0, ['moin moin', 'moimoi', 'moin-moin', 'bean pudding', 'steamed bean cake']],
  ['nc', 'akara', 'Akara (bean fritters)', SN, 260, 9, 22, 15, [['1 ball (40 g)', 40], ['3 balls (120 g)', 120], ['5 balls (200 g)', 200]], 1, ['bean cake', 'kosai', 'koose', 'accra', 'bean fritters']],
  ['nc', 'okpa', 'Okpa (bambara nut pudding)', SN, 210, 8, 26, 8, [['1 wrap (150 g)', 150], ['1 small wrap (100 g)', 100]], 0, ['okpa wawa', 'bambara pudding']],
  ['nw', 'boiled-yam', 'Boiled yam', NS, 136, 1.9, 28.7, 0.2, [['3 medium slices (250 g)', 250], ['1 slice (80 g)', 80]], 0, ['yam', 'isu', 'ji', 'white yam']],
  ['nc', 'fried-yam', 'Fried yam', SN, 205, 2, 31, 8.5, [['4 pieces (200 g)', 200], ['1 piece (50 g)', 50]], 0, ['dundun', 'yam chips', 'yam fries', 'fried yam']],
  ['nc', 'yam-porridge', 'Yam porridge (asaro)', NS, 140, 2, 22, 5, [['1 plate (350 g)', 350], ['1 bowl (250 g)', 250]], 0, ['asaro', 'yam pottage', 'porridge yam', 'ebe']],
  ['nc', 'yam-egg-sauce', 'Boiled yam with egg sauce', NS, 170, 6, 20, 7, [['1 plate (350 g)', 350], ['1 small plate (250 g)', 250]], 0, ['yam and egg', 'yam & egg sauce', 'yam and egg sauce', 'yam egg']],
  ['nt', 'boiled-cassava', 'Boiled cassava', NS, 160, 1.4, 38, 0.3, [['1 portion (200 g)', 200], ['1 piece (100 g)', 100]], 0, ['cassava', 'manioc', 'yuca']],
  ['nw', 'plantain-boiled', 'Plantain (boiled)', NS, 151, 1.4, 34.6, 0.2, [['1 medium plantain (200 g)', 200], ['½ plantain (100 g)', 100]], 0, ['boiled plantain', 'plantain']],
  ['nc', 'plantain-fried-dodo', 'Fried plantain (dodo)', SN, 220, 1.5, 36, 8, [['5 slices (100 g)', 100], ['1 plate / 1 plantain (180 g)', 180]], 0, ['dodo', 'fried plantain', 'plantain']],
  ['nt', 'plantain-roasted-boli', 'Roasted plantain (boli)', SN, 155, 1.5, 37, 0.6, [['1 medium plantain (200 g)', 200], ['½ plantain (100 g)', 100]], 0, ['boli', 'bole', 'roasted plantain', 'plantain']],

  // ---------- Nigerian: northern dishes and plain staples ----------
  ['nl', 'masa', 'Masa / waina (rice cake)', NS, 245, 5.6, 54.1, 0.7, [['3 pieces (150 g)', 150], ['1 piece (50 g)', 50], ['5 pieces (250 g)', 250]], 0, ['masa', 'waina', 'rice cake', 'hausa masa']],
  ['nl', 'miyan-kuka', 'Miyan kuka (baobab leaf soup)', SS, 86, 8.8, 7.4, 2.3, [['1 serving (250 g)', 250], ['1 ladle (150 g)', 150]], 0, ['kuka', 'miyar kuka', 'baobab soup', 'luru']],
  ['nl', 'ewedu', 'Ewedu (jute leaf soup)', SS, 34, 6, 1.1, 1.1, [['1 ladle (150 g)', 150], ['1 serving (250 g)', 250]], 0, ['jute leaves', 'ayoyo', 'abula', 'draw soup']],
  ['nw', 'fura', 'Fura (millet dough, no milk)', NS, 175, 3.8, 33.2, 2.3, [['1 ball (100 g)', 100], ['2 balls (200 g)', 200]], 0, ['fura', 'millet balls', 'dawo']],
  ['nw', 'pap-plain', 'Pap / ogi / akamu (plain)', DR, 52, 1.1, 8.8, 1, [['1 bowl (300 g)', 300], ['1 cup (240 g)', 240]], 0, ['akamu', 'ogi', 'koko', 'pap without sugar']],
  ['nw', 'plantain-unripe-boiled', 'Unripe plantain (boiled)', NS, 151, 1.8, 30.3, 1.1, [['1 medium plantain (200 g)', 200], ['½ plantain (100 g)', 100]], 0, ['green plantain', 'unripe plantain']],
  ['nw', 'mackerel-grilled', 'Mackerel / titus (grilled)', PR, 150, 24.5, 0, 5.8, [['1 medium fish (150 g)', 150], ['1 piece (80 g)', 80]], 0, ['titus', 'grilled fish', 'eja titus']],
  ['nw', 'beef-fatty-boiled', 'Beef (boiled, with fat)', PR, 320, 31, 0, 21.7, [['1 piece (60 g)', 60], ['1 portion (120 g)', 120]], 0, ['beef', 'fatty beef', 'meat']],
  ['nw', 'chicken-boiled-skin', 'Chicken (boiled, dark meat with skin)', PR, 268, 22, 0, 20, [['1 drumstick/thigh (120 g)', 120], ['2 pieces (240 g)', 240]], 0, ['boiled chicken', 'stew chicken', 'chicken with skin']],

  // ---------- Nigerian: proteins ----------
  ['nc', 'suya-beef', 'Suya (beef)', PR, 270, 26, 6, 16, [['1 stick (50 g)', 50], ['1 pack (150 g)', 150]], 1, ['suya', 'tsire', 'beef suya', 'yaji beef']],
  ['nc', 'kilishi', 'Kilishi (dried spiced beef)', PR, 400, 50, 12, 17, [['1 handful (30 g)', 30], ['1 pack (100 g)', 100]], 0, ['kilishi', 'dried suya', 'beef jerky nigerian']],
  ['nc', 'asun', 'Asun (spicy grilled goat meat)', PR, 230, 25, 3, 13, [['1 portion (150 g)', 150], ['1 small portion (100 g)', 100]], 0, ['peppered goat', 'smoked goat meat', 'asun']],
  ['nc', 'chicken-grilled-nigerian', 'Grilled chicken (skin on)', PR, 215, 26, 0, 12, [['1 drumstick/thigh (120 g)', 120], ['1 quarter (200 g)', 200]], 0, ['grilled chicken', 'roast chicken', 'barbecue chicken', 'bbq chicken']],
  ['nc', 'chicken-fried-nigerian', 'Fried chicken (Nigerian style)', PR, 260, 24, 8, 15, [['1 piece (120 g)', 120], ['2 pieces (240 g)', 240]], 0, ['fried chicken', 'chicken and chips']],
  ['nc', 'fried-fish', 'Fried fish', PR, 220, 22, 5, 12, [['1 medium fish (150 g)', 150], ['1 piece (80 g)', 80]], 0, ['fish', 'fried tilapia', 'fried titus', 'fried mackerel']],
  ['nw', 'catfish-grilled', 'Catfish (grilled/steamed)', PR, 121, 19.9, 0, 4.6, [['1 piece (150 g)', 150], ['1 small fish (100 g)', 100]], 0, ['catfish', 'point and kill', 'fresh fish']],
  ['nw', 'tilapia-grilled', 'Grilled tilapia', PR, 112, 23.6, 0, 1.9, [['1 medium fish (200 g)', 200], ['1 small fish (120 g)', 120]], 0, ['tilapia', 'roasted fish', 'grilled fish', 'barbecue fish']],
  ['nt', 'smoked-fish', 'Smoked fish (catfish/mackerel)', PR, 200, 30, 0, 9, [['1 piece (60 g)', 60], ['1 big piece (120 g)', 120]], 0, ['dried fish', 'panla', 'smoked catfish', 'titus', 'mackerel']],
  ['nt', 'stockfish', 'Stockfish (soaked/boiled)', PR, 120, 27, 0, 1, [['1 piece (60 g)', 60], ['1 big piece (120 g)', 120]], 0, ['okporoko', 'panla stockfish', 'dried cod']],
  ['nt', 'ponmo', 'Ponmo (cow skin, boiled)', PR, 130, 28, 0, 2, [['1 piece (50 g)', 50], ['1 portion (100 g)', 100]], 0, ['kpomo', 'cow skin', 'cow hide', 'kanda']],
  ['nt', 'beef-boiled', 'Beef (boiled, stewing cuts)', PR, 215, 28, 0, 11, [['1 piece (60 g)', 60], ['1 portion (120 g)', 120]], 0, ['beef', 'meat', 'cow meat', 'stew beef']],
  ['iu', 'goat-meat-cooked', 'Goat meat (cooked)', PR, 143, 27, 0, 3, [['1 piece (60 g)', 60], ['1 portion (120 g)', 120]], 0, ['goat', 'chevon', 'meat']],
  ['nc', 'gizdodo', 'Gizdodo (gizzard & plantain)', SN, 190, 12, 17, 9, [['1 plate (250 g)', 250], ['1 small plate (150 g)', 150]], 0, ['gizzard', 'gizzard and dodo', 'gizzdodo']],
  ['nc', 'nkwobi', 'Nkwobi (spiced cow foot)', SN, 190, 15, 2, 13, [['1 plate (250 g)', 250], ['1 small plate (150 g)', 150]], 0, ['cow foot', 'cow leg', 'nkwobi']],
  ['nc', 'isi-ewu', 'Isi ewu (spiced goat head)', SN, 220, 18, 1, 16, [['1 plate (250 g)', 250], ['1 small plate (150 g)', 150]], 0, ['goat head', 'isiewu']],

  // ---------- Nigerian: snacks, bread ----------
  ['nc', 'puff-puff', 'Puff-puff', SN, 330, 5, 42, 16, [['1 ball (35 g)', 35], ['5 balls (175 g)', 175], ['1 handful/bag (100 g)', 100]], 1, ['puff puff', 'puffpuff', 'bofrot', 'bofroto', 'togbei']],
  ['nc', 'chin-chin', 'Chin chin', SN, 480, 7, 60, 23, [['1 handful (30 g)', 30], ['1 small pack (80 g)', 80]], 0, ['chinchin', 'chin-chin']],
  ['nc', 'nigerian-buns', 'Nigerian buns', SN, 360, 6, 50, 15, [['1 bun (60 g)', 60], ['2 buns (120 g)', 120]], 0, ['buns', 'bun', 'fried bun']],
  ['ib', 'meat-pie', 'Meat pie', SN, 300, 8, 30, 17, [['1 pie (150 g)', 150], ['1 small pie (100 g)', 100]], 0, ['nigerian meat pie', 'pie', 'chicken pie', 'fish pie']],
  ['ib', 'sausage-roll', 'Sausage roll', SN, 330, 8, 26, 22, [['1 roll (90 g)', 90], ['1 large roll (130 g)', 130]], 0, ['sausage rolls']],
  ['ib', 'gala-sausage-roll', 'Gala sausage roll', SN, 340, 9, 25, 22, [['1 roll (75 g)', 75]], 0, ['gala', 'gala roll', 'gala sausage']],
  ['nc', 'agege-bread', 'Agege bread', GB, 270, 8, 52, 3, [['2 slices (100 g)', 100], ['1 thick slice (60 g)', 60], ['½ loaf (250 g)', 250]], 0, ['agege', 'nigerian bread', 'tinko', 'sugar bread']],
  ['nc', 'butter-bread', 'Butter bread', GB, 290, 8, 50, 6, [['2 slices (80 g)', 80], ['½ loaf (250 g)', 250]], 0, ['butter loaf', 'soft bread']],
  ['nc', 'indomie-cooked', 'Instant noodles (Indomie, cooked)', SN, 140, 3, 20, 5.5, [['1 pack cooked (280 g)', 280], ['1 jumbo pack cooked (400 g)', 400]], 0, ['indomie', 'noodles', 'instant noodles', 'indomie noodles', 'ramen']],
  ['nc', 'indomie-egg', 'Fried noodles with egg', SN, 190, 6, 24, 7.5, [['1 plate (300 g)', 300], ['1 small plate (200 g)', 200]], 0, ['indomie and egg', 'noodles and egg', 'fried indomie', 'indomie']],
  ['ib', 'shawarma-chicken', 'Chicken shawarma', SN, 230, 12, 22, 10, [['1 wrap (280 g)', 280], ['1 small wrap (200 g)', 200]], 0, ['shawarma', 'shawama', 'beef shawarma']],
  ['nc', 'nigerian-salad', 'Nigerian salad (with salad cream)', SN, 150, 2, 12, 10, [['1 plate (250 g)', 250], ['1 small bowl (150 g)', 150]], 0, ['salad', 'coleslaw', 'salad cream', 'mixed salad']],
  ['nc', 'abacha', 'Abacha (African salad)', SN, 190, 5, 24, 8, [['1 plate (300 g)', 300], ['1 small plate (200 g)', 200]], 0, ['african salad', 'ugba and abacha', 'abacha ncha']],
  ['nc', 'ugba', 'Ugba (oil bean, prepared)', SN, 190, 9, 10, 13, [['1 portion (100 g)', 100], ['1 handful (50 g)', 50]], 1, ['ukpaka', 'oil bean', 'ugba']],

  // ---------- Nigerian: drinks, pap ----------
  ['nt', 'pap-ogi-sugar', 'Pap / ogi / akamu (with sugar)', NS, 70, 1, 16, 0.2, [['1 bowl (300 g)', 300], ['1 cup (240 g)', 240]], 0, ['pap', 'ogi', 'akamu', 'koko', 'custard']],
  ['nc', 'pap-ogi-milk', 'Pap / ogi / akamu (with milk & sugar)', NS, 85, 2, 16, 1.5, [['1 bowl (300 g)', 300], ['1 cup (240 g)', 240]], 0, ['pap and milk', 'ogi and milk', 'akamu and milk', 'pap', 'ogi', 'akamu', 'koko']],
  ['nc', 'kunu', 'Kunu', DR, 60, 1, 13, 0.5, [['1 cup (250 ml)', 250], ['1 bottle (500 ml)', 500]], 0, ['kunu zaki', 'kunun zaki', 'kunun gyada']],
  ['nc', 'zobo', 'Zobo (sweetened hibiscus drink)', DR, 36, 0, 9, 0, [['1 glass (250 ml)', 250], ['1 bottle (500 ml)', 500]], 0, ['zobo drink', 'sobo', 'hibiscus', 'roselle', 'bissap']],
  ['nc', 'garri-groundnut', 'Garri soaked (with groundnut & sugar)', NS, 135, 3, 22, 4, [['1 bowl (350 g)', 350], ['1 medium bowl (250 g)', 250]], 0, ['garri and groundnut', 'gari and groundnut', 'garri soakings', 'soaked garri', 'garri']],
  ['nc', 'garri-milk', 'Garri soaked (with milk & sugar)', NS, 110, 2.5, 22, 1.5, [['1 bowl (350 g)', 350], ['1 medium bowl (250 g)', 250]], 0, ['garri and milk', 'gari and milk', 'garri soakings', 'soaked garri', 'garri']],
  ['nc', 'fura-da-nono', 'Fura da nono', DR, 85, 3, 13, 2, [['1 calabash (400 g)', 400], ['1 cup (250 g)', 250]], 1, ['fura', 'nono', 'fura de nono']],
  ['ib', 'malta-guinness', 'Malt drink (Malta Guinness)', DR, 45, 0.3, 10.5, 0, [['1 bottle (330 ml)', 330], ['1 can (330 ml)', 330]], 0, ['malta', 'malt drink', 'maltina', 'amstel malta']],
  ['nc', 'chapman', 'Chapman (non-alcoholic cocktail)', DR, 40, 0, 10, 0, [['1 glass (300 ml)', 300]], 0, []],

  // ---------- Nigerian: nuts, fats, fruit ----------
  ['nt', 'groundnuts-roasted', 'Groundnuts (roasted peanuts)', FN, 590, 26, 16, 50, [['1 handful (30 g)', 30], ['1 small cup (60 g)', 60]], 0, ['peanuts', 'groundnut', 'epa', 'epa roasted', 'nuts']],
  ['nt', 'kuli-kuli', 'Kuli-kuli', SN, 510, 27, 17, 38, [['1 piece (20 g)', 20], ['1 handful (40 g)', 40]], 1, ['kulikuli', 'groundnut cake']],
  ['nt', 'coconut-fresh', 'Coconut (fresh)', FN, 354, 3.3, 15, 33, [['1 piece (45 g)', 45], ['1 small wedge (30 g)', 30]], 0, ['coconut', 'agbon', 'coconut meat']],
  ['nt', 'tigernut', 'Tigernut (dried)', FN, 440, 5, 56, 22, [['1 handful (30 g)', 30], ['1 small cup (60 g)', 60]], 0, ['tiger nut', 'aya', 'ofio', 'ofi', 'tigernuts', 'kunun aya']],
  ['nt', 'palm-oil', 'Palm oil (red)', FN, 884, 0, 0, 100, [['1 tablespoon (14 g)', 14], ['1 teaspoon (5 g)', 5]], 0, ['red oil', 'epo pupa', 'mmanu nkwu']],
  ['nt', 'groundnut-oil', 'Groundnut oil', FN, 884, 0, 0, 100, [['1 tablespoon (14 g)', 14], ['1 teaspoon (5 g)', 5]], 0, ['peanut oil', 'vegetable oil', 'cooking oil']],
  ['nt', 'watermelon', 'Watermelon', FR, 30, 0.6, 7.6, 0.2, [['1 wedge (280 g)', 280], ['1 cup diced (150 g)', 150]], 0, ['elegede', 'melon', 'watermelon']],
  ['nt', 'pineapple', 'Pineapple', FR, 50, 0.5, 13, 0.1, [['1 slice (80 g)', 80], ['1 cup chunks (165 g)', 165]], 0, ['ope oyinbo', 'abacha ananas']],
  ['nt', 'pawpaw', 'Pawpaw (papaya)', FR, 43, 0.5, 11, 0.3, [['1 slice (150 g)', 150], ['1 cup cubes (140 g)', 140]], 0, ['papaya', 'ibepe', 'okwuru bekee']],
  ['nt', 'mango', 'Mango', FR, 60, 0.8, 15, 0.4, [['1 medium (200 g)', 200], ['1 cup sliced (165 g)', 165]], 0, ['mangoro', 'mangorō']],
  ['nt', 'orange', 'Orange', FR, 47, 0.9, 12, 0.1, [['1 medium (130 g)', 130], ['1 large (180 g)', 180]], 0, ['oranges', 'osan', 'tangerine']],
  ['nt', 'banana', 'Banana', FR, 89, 1.1, 23, 0.3, [['1 medium (118 g)', 118], ['1 small (90 g)', 90], ['1 large (136 g)', 136]], 0, ['ogede', 'bananas']],
  ['nt', 'agbalumo', 'Agbalumo (African star apple)', FR, 72, 0.7, 17, 0.3, [['1 fruit (50 g)', 50], ['5 fruits (250 g)', 250]], 0, ['udara', 'cherry', 'star apple', 'african star apple']],
  ['nt', 'garden-egg', 'Garden egg', FR, 28, 1, 6, 0.2, [['1 medium (80 g)', 80], ['3 pieces (200 g)', 200]], 0, ['igba', 'afufa', 'aubergine', 'eggplant', 'african eggplant']],

  // ---------- International: grains & bread ----------
  ['iu', 'oats-cooked', 'Oatmeal (cooked with water)', GB, 71, 2.5, 12, 1.5, [['1 bowl (250 g)', 250], ['1 cup (240 g)', 240]], 0, ['porridge', 'oats porridge', 'oatmeal', 'cooked oats']],
  ['iu', 'oats-dry', 'Rolled oats (dry)', GB, 379, 13.2, 67.7, 6.5, [['½ cup (40 g)', 40], ['1 cup (80 g)', 80]], 0, ['oats', 'quaker oats', 'rolled oats']],
  ['iu', 'bread-white', 'White bread', GB, 265, 9, 49, 3.2, [['1 slice (30 g)', 30], ['2 slices (60 g)', 60]], 1, ['sliced bread', 'toast', 'loaf']],
  ['iu', 'bread-whole-wheat', 'Whole wheat bread', GB, 252, 12.5, 43, 3.5, [['1 slice (35 g)', 35], ['2 slices (70 g)', 70]], 1, ['brown bread', 'wholemeal bread', 'wholegrain bread', 'toast']],
  ['iu', 'pasta-cooked', 'Pasta (cooked)', GB, 158, 5.8, 31, 0.9, [['1 cup (140 g)', 140], ['1 plate (250 g)', 250]], 0, ['spaghetti', 'macaroni', 'penne', 'noodles']],
  ['iu', 'rice-brown-cooked', 'Brown rice (cooked)', GB, 123, 2.7, 26, 1, [['1 cup (195 g)', 195], ['1 plate (250 g)', 250]], 0, ['brown rice', 'wholegrain rice']],
  ['iu', 'quinoa-cooked', 'Quinoa (cooked)', GB, 120, 4.4, 21.3, 1.9, [['1 cup (185 g)', 185], ['½ cup (90 g)', 90]], 0, ['quinoa']],
  ['iu', 'couscous-cooked', 'Couscous (cooked)', GB, 112, 3.8, 23.2, 0.2, [['1 cup (160 g)', 160], ['1 plate (250 g)', 250]], 0, ['couscous']],
  ['iu', 'cornflakes', 'Corn flakes', GB, 357, 7, 84, 0.4, [['1 bowl (30 g)', 30], ['1 large bowl (50 g)', 50]], 0, ['cereal', 'breakfast cereal', 'cornflakes']],
  ['iu', 'granola', 'Granola', GB, 471, 10, 64, 20, [['½ cup (50 g)', 50], ['1 bowl (80 g)', 80]], 0, ['muesli']],
  ['iu', 'bagel', 'Bagel', GB, 250, 10, 49, 1.5, [['1 bagel (90 g)', 90]], 0, ['bagels']],
  ['iu', 'tortilla-wrap', 'Flour tortilla / wrap', GB, 312, 8, 52, 8, [['1 medium wrap (60 g)', 60], ['1 large wrap (90 g)', 90]], 0, ['wrap', 'tortilla', 'chapati', 'flatbread']],
  ['iu', 'croissant', 'Croissant', GB, 406, 8, 46, 21, [['1 medium (60 g)', 60]], 0, ['croissants']],
  ['iu', 'pancakes', 'Pancakes', FS, 227, 6.4, 28, 10, [['1 pancake (50 g)', 50], ['3 pancakes (150 g)', 150]], 1, ['pancake', 'crepe']],
  ['iu', 'potato-boiled', 'Potatoes (boiled)', VG, 87, 1.9, 20, 0.1, [['1 medium (150 g)', 150], ['1 cup (160 g)', 160]], 0, ['irish potato', 'potato', 'boiled potato']],
  ['iu', 'potato-baked', 'Baked potato (with skin)', VG, 93, 2.5, 21, 0.1, [['1 medium (170 g)', 170], ['1 large (260 g)', 260]], 0, ['jacket potato', 'potato']],
  ['iu', 'sweet-potato-baked', 'Sweet potato (baked)', VG, 90, 2, 21, 0.2, [['1 medium (130 g)', 130], ['1 large (200 g)', 200]], 0, ['sweet potato', 'ànàmọ̀', 'boiled sweet potato', 'dankali']],

  // ---------- International: proteins ----------
  ['iu', 'chicken-breast-cooked', 'Chicken breast (cooked, skinless)', PR, 165, 31, 0, 3.6, [['1 breast (170 g)', 170], ['1 small fillet (100 g)', 100]], 0, ['chicken', 'grilled chicken breast', 'chicken fillet']],
  ['iu', 'chicken-thigh-cooked', 'Chicken thigh (cooked, skinless)', PR, 179, 25, 0, 8.2, [['1 thigh (110 g)', 110], ['2 thighs (220 g)', 220]], 0, ['chicken', 'chicken drumstick']],
  ['iu', 'turkey-breast-cooked', 'Turkey breast (roasted)', PR, 135, 30, 0, 0.7, [['1 portion (120 g)', 120]], 0, ['turkey']],
  ['iu', 'beef-mince-cooked', 'Lean beef mince (cooked)', PR, 217, 26, 0, 12, [['1 portion (120 g)', 120], ['1 patty (85 g)', 85]], 0, ['ground beef', 'minced beef', 'hamburger meat']],
  ['iu', 'steak-sirloin', 'Beef steak (sirloin, cooked)', PR, 183, 29, 0, 7.5, [['1 steak (170 g)', 170], ['1 small steak (115 g)', 115]], 0, ['steak', 'sirloin']],
  ['iu', 'pork-loin-cooked', 'Pork loin (cooked)', PR, 196, 29, 0, 8, [['1 chop (140 g)', 140]], 0, ['pork', 'pork chop']],
  ['iu', 'bacon-cooked', 'Bacon (cooked)', PR, 541, 37, 1.4, 42, [['1 slice (8 g)', 8], ['3 slices (25 g)', 25]], 1, ['bacon rashers']],
  ['iu', 'ham-sliced', 'Ham (sliced)', PR, 145, 21, 1.5, 5.5, [['1 slice (25 g)', 25], ['3 slices (75 g)', 75]], 0, ['deli ham', 'sliced ham']],
  ['iu', 'salmon-cooked', 'Salmon (cooked)', PR, 206, 22, 0, 12, [['1 fillet (150 g)', 150], ['1 small fillet (100 g)', 100]], 0, ['salmon fillet', 'baked salmon', 'grilled salmon']],
  ['iu', 'tuna-canned-water', 'Tuna (canned in water)', PR, 116, 26, 0, 0.8, [['1 can drained (110 g)', 110], ['½ can (55 g)', 55]], 0, ['tuna', 'canned tuna']],
  ['iu', 'tuna-canned-oil', 'Tuna (canned in oil, drained)', PR, 198, 29, 0, 8.2, [['1 can drained (110 g)', 110], ['½ can (55 g)', 55]], 0, ['tuna in oil', 'canned tuna']],
  ['iu', 'sardines-canned', 'Sardines (canned in oil, drained)', PR, 208, 25, 0, 11.5, [['1 can drained (90 g)', 90], ['½ can (45 g)', 45]], 0, ['sardine', 'canned sardine', 'geisha']],
  ['iu', 'shrimp-cooked', 'Shrimp / prawns (cooked)', PR, 99, 24, 0.2, 0.3, [['1 portion (100 g)', 100], ['6 large (90 g)', 90]], 0, ['prawns', 'shrimps']],
  ['iu', 'egg-boiled', 'Egg (boiled)', DE, 155, 12.6, 1.1, 10.6, [['1 large egg (50 g)', 50], ['2 eggs (100 g)', 100]], 0, ['boiled egg', 'hard boiled egg', 'eggs', 'egg']],
  ['iu', 'egg-fried', 'Egg (fried)', DE, 196, 13.6, 0.8, 14.8, [['1 large egg (46 g)', 46], ['2 eggs (92 g)', 92]], 0, ['fried egg', 'eggs', 'egg', 'sunny side up']],
  ['iu', 'omelette', 'Omelette (plain)', DE, 154, 10, 0.6, 12, [['2-egg omelette (130 g)', 130], ['3-egg omelette (195 g)', 195]], 0, ['omelet', 'scrambled eggs', 'eggs', 'egg']],
  ['iu', 'egg-white', 'Egg white (cooked)', DE, 52, 11, 0.7, 0.2, [['1 egg white (33 g)', 33], ['3 egg whites (100 g)', 100]], 0, ['egg whites']],
  ['iu', 'lentils-cooked', 'Lentils (cooked)', PR, 116, 9, 20, 0.4, [['1 cup (200 g)', 200], ['½ cup (100 g)', 100]], 0, ['lentil', 'dal', 'dhal']],
  ['iu', 'chickpeas-cooked', 'Chickpeas (cooked)', PR, 164, 8.9, 27.4, 2.6, [['1 cup (165 g)', 165], ['½ cup (80 g)', 80]], 0, ['garbanzo', 'garbanzo beans', 'chick peas']],
  ['iu', 'kidney-beans-cooked', 'Kidney beans (cooked)', PR, 127, 8.7, 22.8, 0.5, [['1 cup (180 g)', 180], ['½ cup (90 g)', 90]], 0, ['red beans', 'rajma']],
  ['iu', 'tofu-firm', 'Tofu (firm)', PR, 144, 15.8, 3.9, 8.7, [['1 portion (120 g)', 120], ['½ block (150 g)', 150]], 0, ['bean curd', 'soy tofu']],
  ['iu', 'tempeh', 'Tempeh', PR, 192, 20, 7.6, 11, [['1 portion (100 g)', 100]], 0, []],
  ['iu', 'hummus', 'Hummus', PR, 166, 8, 14, 9.6, [['2 tbsp (30 g)', 30], ['¼ cup (60 g)', 60]], 0, ['humus']],

  // ---------- International: dairy ----------
  ['iu', 'milk-whole', 'Milk (whole)', DE, 61, 3.2, 4.8, 3.3, [['1 glass (250 ml)', 250], ['1 cup (244 ml)', 244]], 0, ['full cream milk', 'cow milk', 'milk']],
  ['iu', 'milk-skimmed', 'Milk (skimmed)', DE, 34, 3.4, 5, 0.1, [['1 glass (250 ml)', 250]], 0, ['skim milk', 'fat free milk', 'milk']],
  ['iu', 'yoghurt-plain', 'Yoghurt (plain, whole milk)', DE, 61, 3.5, 4.7, 3.3, [['1 pot (150 g)', 150], ['1 cup (245 g)', 245]], 0, ['yogurt', 'plain yogurt', 'natural yoghurt']],
  ['iu', 'greek-yoghurt-0', 'Greek yoghurt (0% fat)', DE, 59, 10.2, 3.6, 0.4, [['1 pot (170 g)', 170], ['½ cup (115 g)', 115]], 0, ['greek yogurt', 'fat free greek yoghurt', 'yoghurt']],
  ['iu', 'greek-yoghurt-whole', 'Greek yoghurt (whole milk)', DE, 97, 9, 4, 5, [['1 pot (170 g)', 170], ['½ cup (115 g)', 115]], 0, ['greek yogurt', 'yoghurt']],
  ['iu', 'cheddar-cheese', 'Cheddar cheese', DE, 403, 25, 1.3, 33, [['1 slice (28 g)', 28], ['1 matchbox (30 g)', 30]], 0, ['cheese']],
  ['iu', 'mozzarella', 'Mozzarella', DE, 280, 28, 3.1, 17, [['1 portion (30 g)', 30], ['1 ball (125 g)', 125]], 0, ['cheese']],
  ['iu', 'cottage-cheese', 'Cottage cheese', DE, 98, 11, 3.4, 4.3, [['½ cup (110 g)', 110], ['1 pot (150 g)', 150]], 0, ['cheese']],
  ['iu', 'butter', 'Butter', FN, 717, 0.9, 0.1, 81, [['1 teaspoon (5 g)', 5], ['1 tablespoon (14 g)', 14]], 1, ['margarine', 'blue band']],

  // ---------- International: fats, nuts ----------
  ['iu', 'peanut-butter', 'Peanut butter', FN, 588, 25, 20, 50, [['1 tablespoon (16 g)', 16], ['2 tablespoons (32 g)', 32]], 0, ['groundnut paste', 'groundnut butter']],
  ['iu', 'almonds', 'Almonds', FN, 579, 21, 22, 50, [['1 handful (28 g)', 28], ['10 almonds (12 g)', 12]], 0, ['almond nuts', 'nuts']],
  ['iu', 'cashews', 'Cashew nuts', FN, 553, 18, 30, 44, [['1 handful (28 g)', 28]], 0, ['cashew', 'nuts']],
  ['iu', 'walnuts', 'Walnuts', FN, 654, 15, 14, 65, [['1 handful (28 g)', 28]], 0, ['walnut', 'nuts']],
  ['iu', 'chia-seeds', 'Chia seeds', FN, 486, 17, 42, 31, [['1 tablespoon (12 g)', 12], ['2 tablespoons (24 g)', 24]], 0, []],
  ['iu', 'avocado', 'Avocado', FN, 160, 2, 9, 15, [['½ avocado (100 g)', 100], ['1 medium (200 g)', 200]], 0, ['pear', 'avocado pear']],
  ['iu', 'olive-oil', 'Olive oil', FN, 884, 0, 0, 100, [['1 tablespoon (14 g)', 14], ['1 teaspoon (5 g)', 5]], 0, ['cooking oil', 'oil']],
  ['iu', 'coconut-oil', 'Coconut oil', FN, 862, 0, 0, 100, [['1 tablespoon (14 g)', 14], ['1 teaspoon (5 g)', 5]], 0, ['oil']],
  ['ib', 'mayonnaise', 'Mayonnaise', FN, 680, 1, 0.6, 75, [['1 tablespoon (14 g)', 14]], 0, ['mayo', 'salad cream']],

  // ---------- International: vegetables ----------
  ['iu', 'broccoli-cooked', 'Broccoli (cooked)', VG, 36, 2.4, 7.2, 0.4, [['1 cup (155 g)', 155], ['1 portion (80 g)', 80]], 0, ['broccoli']],
  ['iu', 'spinach-cooked', 'Spinach (cooked)', VG, 26, 3, 3.8, 0.3, [['1 cup (180 g)', 180], ['1 portion (80 g)', 80]], 0, ['spinach', 'efo', 'green leaves']],
  ['iu', 'carrot-raw', 'Carrots (raw)', VG, 41, 0.9, 9.6, 0.2, [['1 medium (60 g)', 60], ['1 cup chopped (130 g)', 130]], 0, ['carrot', 'carrots']],
  ['iu', 'tomato-raw', 'Tomatoes (raw)', VG, 18, 0.9, 3.9, 0.2, [['1 medium (120 g)', 120], ['1 cup chopped (180 g)', 180]], 0, ['tomato', 'tomatoes', 'tomatoe']],
  ['iu', 'cucumber', 'Cucumber', VG, 16, 0.7, 3.6, 0.1, [['½ cucumber (150 g)', 150], ['1 cup sliced (100 g)', 100]], 0, ['cucumbers']],
  ['iu', 'onion-raw', 'Onion (raw)', VG, 40, 1.1, 9.3, 0.1, [['1 medium (110 g)', 110], ['½ onion (55 g)', 55]], 0, ['onions', 'alubosa']],
  ['iu', 'cabbage-raw', 'Cabbage (raw)', VG, 26, 1.3, 5.8, 0.1, [['1 cup shredded (70 g)', 70], ['1 portion (100 g)', 100]], 0, ['cabbage']],
  ['iu', 'lettuce', 'Lettuce', VG, 17, 1.4, 2.9, 0.2, [['1 bowl (50 g)', 50], ['2 cups (100 g)', 100]], 0, ['salad leaves', 'green salad']],
  ['iu', 'bell-pepper-red', 'Bell pepper (red, raw)', VG, 31, 1, 6, 0.3, [['1 medium (120 g)', 120]], 0, ['tatashe', 'capsicum', 'pepper', 'paprika']],
  ['iu', 'green-beans-cooked', 'Green beans (cooked)', VG, 37, 1.9, 7.9, 0.3, [['1 cup (125 g)', 125], ['1 portion (80 g)', 80]], 0, ['string beans', 'french beans']],
  ['iu', 'peas-green-cooked', 'Green peas (cooked)', VG, 84, 5.4, 15.6, 0.2, [['½ cup (80 g)', 80], ['1 cup (160 g)', 160]], 0, ['peas', 'garden peas']],
  ['iu', 'okra-cooked', 'Okra (boiled)', VG, 25, 1.9, 4.5, 0.2, [['1 cup (160 g)', 160], ['1 portion (80 g)', 80]], 0, ['okro', 'ila']],
  ['iu', 'mushrooms-raw', 'Mushrooms', VG, 25, 3.1, 3.3, 0.3, [['1 cup sliced (70 g)', 70], ['1 portion (100 g)', 100]], 0, ['mushroom', 'button mushrooms']],
  ['iu', 'cauliflower-cooked', 'Cauliflower (cooked)', VG, 25, 1.8, 4.1, 0.5, [['1 cup (125 g)', 125]], 0, ['cauliflower']],

  // ---------- International: fruit ----------
  ['iu', 'apple', 'Apple', FR, 52, 0.3, 14, 0.2, [['1 medium (180 g)', 180], ['1 small (120 g)', 120]], 0, ['apples']],
  ['iu', 'pear', 'Pear', FR, 57, 0.4, 15.2, 0.1, [['1 medium (180 g)', 180]], 0, ['pears']],
  ['iu', 'grapes', 'Grapes', FR, 69, 0.7, 18, 0.2, [['1 cup (150 g)', 150], ['1 handful (80 g)', 80]], 0, ['grape']],
  ['iu', 'strawberries', 'Strawberries', FR, 32, 0.7, 7.7, 0.3, [['1 cup (150 g)', 150], ['5 medium (75 g)', 75]], 0, ['strawberry']],
  ['iu', 'blueberries', 'Blueberries', FR, 57, 0.7, 14.5, 0.3, [['1 cup (150 g)', 150], ['1 handful (50 g)', 50]], 0, ['blueberry']],
  ['iu', 'kiwi', 'Kiwi', FR, 61, 1.1, 14.7, 0.5, [['1 fruit (75 g)', 75], ['2 fruits (150 g)', 150]], 0, ['kiwifruit']],
  ['iu', 'dates', 'Dates (Medjool)', FR, 277, 1.8, 75, 0.2, [['1 date (24 g)', 24], ['3 dates (72 g)', 72]], 0, ['date', 'medjool']],
  ['iu', 'raisins', 'Raisins', FR, 299, 3.1, 79, 0.5, [['1 small box (14 g)', 14], ['¼ cup (36 g)', 36]], 0, ['sultanas', 'dried grapes']],

  // ---------- International: drinks ----------
  ['iu', 'cola-soda', 'Cola / soda (regular)', DR, 42, 0, 10.6, 0, [['1 can (330 ml)', 330], ['1 bottle (500 ml)', 500], ['1 small bottle (350 ml)', 350]], 0, ['coke', 'pepsi', 'fanta', 'sprite', 'soft drink', 'soda', 'mineral']],
  ['iu', 'orange-juice', 'Orange juice', DR, 45, 0.7, 10.4, 0.2, [['1 glass (250 ml)', 250], ['1 small carton (200 ml)', 200]], 0, ['juice', 'fruit juice']],
  ['iu', 'apple-juice', 'Apple juice', DR, 46, 0.1, 11.4, 0.1, [['1 glass (250 ml)', 250], ['1 small carton (200 ml)', 200]], 0, ['juice', 'fruit juice']],
  ['iu', 'coffee-black', 'Coffee (black, no sugar)', DR, 2, 0.1, 0, 0, [['1 cup (240 ml)', 240], ['1 mug (350 ml)', 350]], 0, ['black coffee', 'americano', 'nescafe']],
  ['ib', 'coffee-sugar', 'Coffee (with 2 tsp sugar)', DR, 30, 0.1, 7.5, 0, [['1 cup (240 ml)', 240], ['1 mug (350 ml)', 350]], 0, ['coffee with sugar', 'sweet coffee']],
  ['ib', 'tea-sugar', 'Tea (with 2 tsp sugar)', DR, 28, 0, 7, 0, [['1 cup (240 ml)', 240], ['1 mug (350 ml)', 350]], 0, ['tea with sugar', 'sweet tea', 'lipton']],
  ['ib', 'tea-milk-sugar', 'Tea (with milk & 2 tsp sugar)', DR, 40, 0.8, 7.5, 0.9, [['1 cup (240 ml)', 240], ['1 mug (350 ml)', 350]], 0, ['tea with milk', 'milk tea', 'lipton milk', 'tea']],
  ['ib', 'hot-chocolate', 'Hot chocolate (with milk)', DR, 77, 3.2, 11, 2.5, [['1 mug (250 ml)', 250]], 0, ['cocoa', 'milo', 'bournvita', 'chocolate drink']],
  ['ib', 'energy-drink', 'Energy drink', DR, 45, 0, 11, 0, [['1 can (250 ml)', 250], ['1 can (500 ml)', 500]], 0, ['red bull', 'monster']],
  ['ib', 'sports-drink', 'Sports drink', DR, 26, 0, 6.5, 0, [['1 bottle (500 ml)', 500]], 0, ['gatorade', 'powerade', 'lucozade sport']],
  ['iu', 'soy-milk', 'Soy milk (unsweetened)', DR, 54, 3.3, 6.3, 1.8, [['1 glass (250 ml)', 250]], 0, ['soya milk']],
  ['iu', 'almond-milk', 'Almond milk (unsweetened)', DR, 15, 0.6, 0.6, 1.2, [['1 glass (250 ml)', 250]], 0, []],
  ['iu', 'coconut-water', 'Coconut water', DR, 19, 0.7, 3.7, 0.2, [['1 glass (250 ml)', 250], ['1 coconut (300 ml)', 300]], 0, ['coconut drink']],

  // ---------- International: fast food & sweets ----------
  ['ib', 'burger-beef', 'Beef burger (with bun)', FS, 260, 13, 25, 12, [['1 burger (180 g)', 180], ['1 small burger (110 g)', 110]], 0, ['hamburger', 'burger']],
  ['ib', 'cheeseburger', 'Cheeseburger', FS, 303, 15, 30, 14, [['1 burger (200 g)', 200], ['1 small (120 g)', 120]], 0, ['burger', 'cheese burger']],
  ['ib', 'pizza-cheese', 'Pizza (cheese)', FS, 266, 11, 33, 10, [['1 slice (107 g)', 107], ['2 slices (214 g)', 214], ['½ medium pizza (300 g)', 300]], 0, ['pizza', 'margherita', 'pepperoni pizza']],
  ['ib', 'french-fries', 'French fries / chips', FS, 312, 3.4, 41, 15, [['1 medium portion (117 g)', 117], ['1 large portion (170 g)', 170]], 0, ['fries', 'chips', 'potato chips']],
  ['ib', 'hot-dog', 'Hot dog (with bun)', FS, 290, 10, 24, 17, [['1 hot dog (100 g)', 100]], 0, ['hotdog']],
  ['ib', 'chicken-nuggets', 'Chicken nuggets', FS, 296, 15, 17, 19, [['6 nuggets (100 g)', 100], ['10 nuggets (165 g)', 165]], 0, ['nuggets']],
  ['ib', 'mac-and-cheese', 'Macaroni and cheese', FS, 165, 6, 20, 6.8, [['1 cup (200 g)', 200], ['1 plate (300 g)', 300]], 0, ['mac and cheese', 'mac n cheese']],
  ['ib', 'doughnut', 'Doughnut (glazed)', FS, 421, 5, 49, 23, [['1 doughnut (60 g)', 60]], 0, ['donut', 'donuts', 'doughnuts']],
  ['ib', 'cake-sponge', 'Cake (vanilla sponge, iced)', FS, 350, 4.5, 52, 14, [['1 slice (80 g)', 80], ['1 large slice (120 g)', 120]], 0, ['birthday cake', 'cake', 'sponge cake']],
  ['ib', 'cookies-choc-chip', 'Chocolate chip cookies', FS, 488, 5, 64, 24, [['1 cookie (30 g)', 30], ['3 cookies (90 g)', 90]], 0, ['cookie', 'biscuit', 'biscuits']],
  ['ib', 'chocolate-milk', 'Milk chocolate', FS, 535, 7.7, 59, 30, [['1 small bar (45 g)', 45], ['4 squares (25 g)', 25]], 0, ['chocolate', 'chocolate bar']],
  ['ib', 'chocolate-dark', 'Dark chocolate (70-85%)', FS, 598, 7.8, 46, 43, [['3 squares (30 g)', 30], ['1 small bar (45 g)', 45]], 0, ['chocolate', 'dark choc']],
  ['ib', 'ice-cream-vanilla', 'Ice cream (vanilla)', FS, 207, 3.5, 24, 11, [['1 scoop (66 g)', 66], ['2 scoops (132 g)', 132]], 0, ['icecream', 'ice-cream']],
  ['ib', 'potato-crisps', 'Potato crisps', FS, 536, 7, 53, 35, [['1 small bag (25 g)', 25], ['1 large bag (50 g)', 50]], 0, ['chips', 'crisps', 'potato chips']],
  ['iu', 'popcorn-air-popped', 'Popcorn (air-popped)', FS, 387, 13, 78, 4.5, [['3 cups (24 g)', 24], ['1 large bowl (40 g)', 40]], 0, ['popcorn']],
  ['iu', 'sugar-white', 'Sugar (white)', FS, 387, 0, 100, 0, [['1 teaspoon (4 g)', 4], ['1 tablespoon (12 g)', 12], ['1 cube (3 g)', 3]], 0, ['granulated sugar', 'sugar']],
  ['iu', 'honey', 'Honey', FS, 304, 0.3, 82, 0, [['1 teaspoon (7 g)', 7], ['1 tablespoon (21 g)', 21]], 0, ['natural honey']],
  ['ib', 'jam', 'Jam / fruit preserve', FS, 250, 0.4, 65, 0.1, [['1 teaspoon (7 g)', 7], ['1 tablespoon (20 g)', 20]], 1, ['jelly', 'marmalade', 'fruit spread']],
  ['ib', 'chocolate-spread', 'Chocolate hazelnut spread', FS, 539, 6.3, 57.5, 30.9, [['1 tablespoon (19 g)', 19], ['2 tablespoons (38 g)', 38]], 0, ['nutella', 'choco spread', 'chocolate spread']],

  // ---------- International: supplements ----------
  ['ib', 'whey-protein-powder', 'Whey protein powder', SU, 400, 80, 8, 6, [['1 scoop (30 g)', 30], ['2 scoops (60 g)', 60]], 0, ['whey', 'protein powder', 'protein shake', 'whey isolate']],
  ['ib', 'protein-bar', 'Protein bar', SU, 380, 30, 35, 13, [['1 bar (60 g)', 60], ['1 small bar (45 g)', 45]], 0, ['protein bars', 'quest bar', 'gym bar']],
  ['ib', 'mass-gainer', 'Mass gainer powder', SU, 390, 25, 60, 6, [['1 scoop (100 g)', 100], ['½ scoop (50 g)', 50]], 0, ['weight gainer', 'gainer']],
];

export const SEED_FOODS: Food[] = build(ROWS);

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function startsWithWord(text: string, q: string): boolean {
  return text.startsWith(q) || text.includes(' ' + q);
}

/**
 * Case-insensitive search over names and aliases. Exact matches rank first, then prefix
 * matches, then word-prefix, then substring; every query word must be matched somewhere.
 * An empty query returns the first `limit` foods in catalogue order.
 */
export function searchFoods(foods: Food[], query: string, limit = 25): Food[] {
  const q = normalize(query || '');
  if (!q) return foods.slice(0, limit);
  const tokens = q.split(' ');
  const scored: Array<{ food: Food; score: number; idx: number }> = [];
  foods.forEach((food, idx) => {
    const name = normalize(food.name);
    const aliases = (food.aliases || []).map(normalize);
    let score = Infinity;
    if (name === q) score = 0;
    else if (aliases.includes(q)) score = 1;
    else if (name.startsWith(q)) score = 2;
    else if (aliases.some((a) => a.startsWith(q))) score = 3;
    else if (startsWithWord(name, q)) score = 4;
    else if (aliases.some((a) => startsWithWord(a, q))) score = 5;
    else if (name.includes(q)) score = 6;
    else if (aliases.some((a) => a.includes(q))) score = 7;
    else {
      const hay = [name, ...aliases];
      const all = tokens.every((t) => hay.some((h) => h.includes(t)));
      if (all) {
        const inName = tokens.every((t) => name.includes(t));
        score = inName ? 8 : 9;
      }
    }
    if (score !== Infinity) scored.push({ food, score, idx });
  });
  scored.sort((a, b) => a.score - b.score || a.food.name.length - b.food.name.length || a.idx - b.idx);
  return scored.slice(0, limit).map((s) => s.food);
}

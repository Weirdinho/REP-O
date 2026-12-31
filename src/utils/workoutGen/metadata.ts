/**
 * Programming metadata for every exercise: what it really needs, how hard it is, how it moves, what it stresses and what comes before
 * and after it. Derived from the library plus a curated table, so it cannot drift from the library and an exercise an administrator adds
 * still gets safe values (unknown equipment counts as gym-only).
 */
import type { Exercise, FitnessExperience } from '../../types/repwise.ts';
import { movementPattern, type MovementPattern } from '../movementPattern.ts';

export type EquipItem = 'dumbbell' | 'kettlebell' | 'band' | 'door_anchor' | 'pullup_bar' | 'bench' | 'incline_bench' | 'barbell' | 'rack' | 'ez_bar' | 'dip_bars' | 'ab_wheel' | 'box' | 'plates' | 'mat';
/** Ordinary household things. Only used when the exercise allows it, and always shown to the person. */
export type Surface = 'chair' | 'wall' | 'step' | 'sofa' | 'post';
export type Joint = 'knee' | 'lower_back' | 'shoulder' | 'wrist' | 'elbow' | 'hip' | 'ankle' | 'neck';
/** One way of setting the exercise up. `gym` marks equipment that only a gym has. */
export interface SetupOption { items: EquipItem[]; surface?: Surface; gym?: true }

/** Home equipment people can tick. `label` is also what is stored in the profile. */
export const HOME_EQUIPMENT: Array<{ id: EquipItem; label: string; match: RegExp; gives: EquipItem[] }> = [
  { id: 'dumbbell', label: 'Dumbbells', match: /dumbbell/i, gives: ['dumbbell'] },
  { id: 'band', label: 'Resistance Bands', match: /\bband|\btube/i, gives: ['band'] },
  { id: 'kettlebell', label: 'Kettlebell', match: /kettlebell/i, gives: ['kettlebell'] },
  { id: 'pullup_bar', label: 'Pull-Up Bar', match: /pull-?\s?up bar|chin-?\s?up bar/i, gives: ['pullup_bar'] },
  { id: 'bench', label: 'Bench', match: /^(flat |weight )?bench$/i, gives: ['bench'] },
  { id: 'incline_bench', label: 'Adjustable Bench', match: /adjustable bench|incline bench/i, gives: ['bench', 'incline_bench'] },
  { id: 'barbell', label: 'Barbell', match: /barbell/i, gives: ['barbell', 'plates'] },
  { id: 'rack', label: 'Squat Rack', match: /rack/i, gives: ['rack'] },
  { id: 'ez_bar', label: 'EZ Bar', match: /\bez\b/i, gives: ['ez_bar', 'plates'] },
  { id: 'dip_bars', label: 'Dip Bars', match: /dip bar|parallel bar/i, gives: ['dip_bars'] },
  { id: 'box', label: 'Step or Box', match: /\bbox\b|\bstep\b/i, gives: ['box'] },
  { id: 'ab_wheel', label: 'Ab Wheel', match: /ab wheel/i, gives: ['ab_wheel'] },
  { id: 'door_anchor', label: 'Door Anchor', match: /door anchor/i, gives: ['door_anchor'] },
  { id: 'mat', label: 'Exercise Mat', match: /\bmat\b/i, gives: ['mat'] },
];
export const EQUIP_IDS = HOME_EQUIPMENT.map((e) => e.id);
export const equipLabel = (id: EquipItem): string => HOME_EQUIPMENT.find((e) => e.id === id)?.label ?? id;
/** Reads equipment saved in a profile ("Dumbbells", "Pull-Up Bar"). Gym machines are ignored: they are never assumed at home. */
export const equipmentFromProfile = (saved: readonly string[] | undefined): EquipItem[] => EQUIP_IDS.filter((id) => (saved ?? []).some((s) => HOME_EQUIPMENT.find((e) => e.id === id)!.match.test(s.trim())));
export const ownedItems = (ids: readonly EquipItem[]): Set<EquipItem> => new Set(HOME_EQUIPMENT.filter((e) => ids.includes(e.id)).flatMap((e) => e.gives));

export const SURFACE_NOTE: Record<Surface, string> = {
  chair: 'Uses a sturdy chair pushed against a wall.', wall: 'Uses a clear stretch of solid wall.', step: 'Uses a bottom stair or solid step.',
  sofa: 'Uses a heavy sofa that will not move.', post: 'Uses a door frame or post for balance.',
};

const o = (items: EquipItem[], surface?: Surface): SetupOption => ({ items, ...(surface ? { surface } : {}) });
const GYM: SetupOption[] = [{ items: [], gym: true }];
const SEATED: SetupOption[] = [o(['dumbbell', 'bench']), o(['dumbbell'], 'chair')];
/** Where the library's equipment text is ambiguous or leaves something out. */
const SETUP: Record<string, SetupOption[]> = {
  'trap-bar-deadlift': GYM, 'inverted-row': [o(['barbell', 'rack'])], 'wall-sit': [o([], 'wall')], 'nordic-hamstring-curl': [o([], 'sofa')], 'pallof-press': GYM,
  'tricep-bench-dip': [o(['dip_bars']), o(['bench']), o([], 'chair')], 'incline-push-up': [o(['bench']), o([], 'chair')], 'decline-push-up': [o(['bench']), o([], 'chair')],
  'single-leg-hip-thrust': [o(['bench']), o([], 'sofa')], 'dumbbell-hip-thrust': [o(['dumbbell', 'bench']), o(['dumbbell'], 'sofa')], 'single-leg-calf-raise': [o(['box']), o([], 'step')],
  'bodyweight-step-up': [o(['box']), o([], 'step')], 'dumbbell-step-up': [o(['dumbbell', 'box']), o(['dumbbell'], 'step')], 'lateral-step-up': [o(['dumbbell', 'box']), o(['dumbbell'], 'step')],
  'concentration-curl': SEATED, 'seated-dumbbell-calf-raise': SEATED, 'seated-dumbbell-lateral-raise': SEATED, 'tricep-kickback': SEATED, 'single-arm-dumbbell-row': SEATED,
  'bulgarian-split-squat': SEATED, 'seated-overhead-dumbbell-tricep-extension': SEATED,
  'goblet-squat': [o(['dumbbell']), o(['kettlebell'])], 'barbell-bench-press': [o(['barbell', 'bench', 'rack'])], 'close-grip-bench-press': [o(['barbell', 'bench', 'rack'])],
  'jm-press': [o(['barbell', 'bench', 'rack'])], 'incline-barbell-bench-press': [o(['barbell', 'incline_bench', 'rack'])], 'seated-barbell-shoulder-press': [o(['barbell', 'incline_bench', 'rack'])],
  'box-squat': [o(['barbell', 'rack', 'box'])], 'barbell-hack-squat': [o(['barbell'])],
};
const PART: Array<[RegExp, EquipItem[] | 'gym' | 'none' | Surface]> = [
  [/machine|smith|cable|landmine|captain|preacher|trap bar|rope|handle|strap|lat bar|v-bar|pulley|decline bench/, 'gym'],
  [/pull-?up bar/, ['pullup_bar']], [/parallel bars|dip bars/, ['dip_bars']], [/squat rack|power rack/, ['rack']], [/incline bench|upright bench|adjustable bench/, ['incline_bench']], [/bench/, ['bench']],
  [/ez bar/, ['ez_bar']], [/barbell/, ['barbell']], [/dumbbell/, ['dumbbell']], [/kettlebell/, ['kettlebell']], [/door anchor/, ['door_anchor']], [/band/, ['band']], [/plate/, ['plates']], [/ab wheel/, ['ab_wheel']],
  [/box/, ['box']], [/chair/, 'chair'], [/wall/, 'wall'], [/step/, 'step'], [/support post/, 'post'], [/^bodyweight$/, 'none'],
];
export function setupOptions(ex: Pick<Exercise, 'id' | 'equipment'>): SetupOption[] {
  if (SETUP[ex.id]) return SETUP[ex.id];
  const items: EquipItem[] = [];
  let surface: Surface | undefined;
  for (const raw of ex.equipment.toLowerCase().split('&')) {
    const hit = PART.find(([re]) => re.test(raw.trim()));
    if (!hit || hit[1] === 'gym') return GYM;
    if (hit[1] === 'none') continue;
    if (typeof hit[1] === 'string') surface = hit[1];
    else items.push(...hit[1]);
  }
  // A chair stands in for a bench or box and the other way round, so owning one removes the household surface.
  if (surface === 'chair') return [o([...items, 'bench']), o([...items, 'box']), o(items, 'chair')];
  if (surface === 'step') return [o([...items, 'box']), o(items, 'step')];
  return [o(items, surface)];
}

/** 1 = easiest version ... 5 = expert. Loaded lifts fall back to the library level because the weight sets the challenge. */
const TIERS: Record<string, number> = {
  'wall-push-up': 1, 'knee-push-up': 1, 'incline-push-up': 1, 'bodyweight-squat': 1, 'wall-sit': 1, 'glute-bridge': 1, 'frog-pump': 1, 'donkey-kick': 1, 'dead-bug': 1, 'dead-bug-core': 1, 'bird-dog': 1, crunch: 1,
  'march-in-place': 1, 'shadow-boxing': 1, 'jumping-jack': 1, superman: 1, 'bodyweight-good-morning': 1, 'standing-side-leg-raise': 1, 'bodyweight-calf-raise': 1, 'reverse-snow-angel': 1, 'prone-y-raise': 1, 'dead-hang': 1,
  'forearm-plank': 1, 'reverse-crunch': 2, 'v-up': 4, 'hollow-rock': 4, 'hanging-leg-raise': 4, 'ab-wheel-rollout': 4, 'wide-grip-pull-up': 4, 'pull-up': 3, 'archer-push-up': 4, 'explosive-push-up': 4, 'pseudo-planche-push-up': 4,
  'elevated-pike-push-up': 4, 'wall-handstand-hold': 4, 'shrimp-squat': 4, 'jump-lunge': 4, 'pistol-squat': 5, 'sissy-squat': 4, 'nordic-hamstring-curl': 5, 'renegade-row': 4,
};
/** Easier to harder versions of one movement. Progression walks along these. */
export const LADDERS: string[][] = [
  ['wall-push-up', 'incline-push-up', 'knee-push-up', 'push-up', 'wide-grip-push-up', 'decline-push-up', 'archer-push-up', 'pseudo-planche-push-up'],
  ['pike-push-up', 'elevated-pike-push-up', 'wall-handstand-hold'],
  ['wall-sit', 'bodyweight-squat', 'cossack-squat', 'assisted-pistol-squat', 'shrimp-squat', 'pistol-squat'],
  ['bodyweight-split-squat', 'bodyweight-reverse-lunge', 'bodyweight-step-up', 'forward-lunge', 'chair-split-squat', 'jump-lunge'],
  ['glute-bridge', 'glute-bridge-march', 'single-leg-glute-bridge', 'single-leg-hip-thrust'],
  ['bodyweight-good-morning', 'bodyweight-single-leg-rdl'],
  ['hamstring-walkout', 'nordic-hamstring-curl'],
  ['dead-bug', 'forearm-plank', 'plank-shoulder-tap', 'plank-up-down', 'hollow-body-hold', 'hollow-rock'],
  ['crunch', 'reverse-crunch', 'lying-leg-raise', 'v-up'],
  ['hanging-knee-raise', 'hanging-leg-raise'],
  ['dead-hang', 'scapular-pull-up', 'chin-up', 'neutral-grip-pull-up', 'pull-up', 'wide-grip-pull-up'],
  ['march-in-place', 'jumping-jack', 'high-knees', 'skater-hop'],
  ['step-back-burpee', 'mountain-climber', 'burpee'],
  ['bodyweight-calf-raise', 'single-leg-calf-raise'],
  ['reverse-snow-angel', 'prone-y-raise', 'swimmer'],
];
const LADDER_OF = new Map(LADDERS.flatMap((l, i) => l.map((id, pos) => [id, { i, pos }] as const)));

const ids = (s: string) => new Set(s.trim().split(/\s+/));
const IMPACT = ids('jumping-jack high-knees burpee skater-hop jump-squat jump-lunge explosive-push-up');
const EXPLOSIVE = ids('jump-squat jump-lunge skater-hop explosive-push-up kettlebell-swing push-press burpee');
const HARD: Record<Joint, Set<string>> = {
  knee: ids('pistol-squat shrimp-squat sissy-squat assisted-pistol-squat jump-squat jump-lunge leg-extension single-leg-leg-extension cyclist-squat forward-lunge walking-lunge curtsy-lunge lateral-lunge cossack-squat burpee skater-hop high-knees jumping-jack hack-squat barbell-hack-squat narrow-stance-leg-press wall-sit nordic-hamstring-curl chair-split-squat bulgarian-split-squat'),
  lower_back: ids('conventional-deadlift sumo-deadlift stiff-leg-deadlift rack-pull good-morning band-good-morning bodyweight-good-morning bent-over-barbell-row underhand-barbell-row pendlay-row t-bar-row meadows-row barbell-back-squat front-squat zercher-squat box-squat barbell-hack-squat romanian-deadlift kettlebell-swing superman swimmer sit-up decline-sit-up v-up toe-touch-crunch russian-twist weighted-russian-twist lying-leg-raise flutter-kicks hollow-rock hyperextension renegade-row burpee ab-wheel-rollout dumbbell-side-bend cable-side-bend landmine-rotation z-press barbell-overhead-press push-press dumbbell-thruster'),
  shoulder: ids('chest-dip tricep-dips tricep-bench-dip pike-push-up elevated-pike-push-up wall-handstand-hold archer-push-up explosive-push-up pseudo-planche-push-up wide-grip-push-up wide-grip-pull-up wide-grip-lat-pulldown dead-hang scapular-pull-up hanging-leg-raise hanging-knee-raise barbell-upright-row cable-upright-row barbell-pullover dumbbell-pullover ab-wheel-rollout cuban-press dumbbell-fly incline-dumbbell-fly cable-crossover skull-crushers push-press dumbbell-thruster jumping-jack shadow-boxing burpee pull-up chin-up neutral-grip-pull-up reverse-snow-angel prone-y-raise'),
  wrist: ids('push-up wide-grip-push-up knee-push-up archer-push-up explosive-push-up pseudo-planche-push-up diamond-push-up decline-push-up pike-push-up elevated-pike-push-up wall-handstand-hold plank-shoulder-tap plank-up-down mountain-climber burpee step-back-burpee renegade-row barbell-wrist-curl reverse-wrist-curl behind-the-back-wrist-curl hammer-wrist-curl front-squat standing-barbell-curl tricep-bench-dip bird-dog plate-pinch-hold ab-wheel-rollout'),
  elbow: ids('skull-crushers ez-bar-skull-crushers dumbbell-skull-crushers jm-press chest-dip tricep-dips tricep-bench-dip diamond-push-up overhead-tricep-extension seated-overhead-dumbbell-tricep-extension overhead-cable-tricep-extension preacher-curl machine-preacher-curl dumbbell-preacher-curl explosive-push-up chin-up close-grip-bench-press shadow-boxing barbell-reverse-curl reverse-curl'),
  hip: ids('cossack-squat pistol-squat shrimp-squat curtsy-lunge lateral-lunge walking-lunge jump-lunge jump-squat sumo-deadlift dumbbell-sumo-squat sumo-goblet-squat wide-stance-leg-press lying-leg-raise flutter-kicks hanging-leg-raise high-knees skater-hop burpee hip-abductor-machine hip-adductor-machine cable-hip-abduction cable-hip-adduction v-up'),
  ankle: ids('jumping-jack high-knees burpee skater-hop jump-squat jump-lunge pistol-squat shrimp-squat cossack-squat cyclist-squat single-leg-calf-raise walking-lunge assisted-pistol-squat'),
  neck: ids('wall-handstand-hold elevated-pike-push-up pike-push-up barbell-shrug dumbbell-shrug barbell-upright-row cable-upright-row crunch bicycle-crunch sit-up decline-sit-up toe-touch-crunch barbell-overhead-press push-press z-press barbell-back-squat good-morning superman swimmer v-up hollow-rock'),
};
const MILD: Partial<Record<Joint, MovementPattern[]>> = {
  knee: ['Squat', 'Lunge and step', 'Knee extension', 'Jump'], lower_back: ['Hip hinge', 'Core twist and side bend', 'Squat', 'Horizontal pull'], shoulder: ['Vertical push', 'Horizontal push', 'Chest fly', 'Shoulder raise', 'Vertical pull'],
  wrist: ['Wrist and grip', 'Elbow curl'], elbow: ['Elbow curl', 'Elbow extension', 'Horizontal push', 'Vertical pull'], hip: ['Lunge and step', 'Hip hinge', 'Squat'], ankle: ['Calf raise', 'Lunge and step'], neck: ['Shrug', 'Core curl'],
};

/** Lifts a coach reaches for first. Unusual variations stay available through swaps and favourites. */
const STAPLES = ids('barbell-back-squat front-squat goblet-squat dumbbell-front-squat leg-press hack-squat smith-machine-squat barbell-bench-press incline-barbell-bench-press flat-dumbbell-press incline-dumbbell-press dumbbell-floor-press machine-chest-press barbell-overhead-press seated-dumbbell-shoulder-press dumbbell-overhead-press machine-shoulder-press landmine-press conventional-deadlift trap-bar-deadlift romanian-deadlift dumbbell-romanian-deadlift kettlebell-deadlift kettlebell-romanian-deadlift single-leg-romanian-deadlift barbell-hip-thrust dumbbell-hip-thrust dumbbell-glute-bridge cable-pull-through bent-over-barbell-row pendlay-row bent-over-dumbbell-row single-arm-dumbbell-row chest-supported-dumbbell-row seated-cable-row machine-chest-supported-row kettlebell-row band-bent-over-row pull-up chin-up neutral-grip-pull-up assisted-pull-up lat-pulldown neutral-grip-lat-pulldown band-lat-pulldown bulgarian-split-squat reverse-lunge walking-lunge dumbbell-step-up dumbbell-split-lunge dumbbell-lateral-raise cable-lateral-raise band-lateral-raise reverse-dumbbell-fly face-pull reverse-pec-deck-fly band-pull-apart dumbbell-bicep-curl hammer-curl incline-dumbbell-curl ez-bar-curl cable-bicep-curl resistance-band-curl rope-tricep-pushdown overhead-cable-tricep-extension overhead-tricep-extension dumbbell-skull-crushers band-triceps-pushdown close-grip-bench-press lying-leg-curl seated-leg-curl leg-extension standing-calf-raise seated-calf-raise smith-machine-calf-raise kettlebell-calf-raise mid-cable-fly pec-deck-fly dumbbell-fly kettlebell-swing push-press band-romanian-deadlift band-squat resistance-band-chest-press band-overhead-press kettlebell-overhead-press kettlebell-floor-press pallof-press cable-crunch ab-wheel-rollout hanging-knee-raise hanging-leg-raise');
/** Too demanding or too slow to reset for timed intervals, whatever the level. */
const NOT_TIMED = ids('shrimp-squat pistol-squat assisted-pistol-squat nordic-hamstring-curl wall-handstand-hold elevated-pike-push-up archer-push-up pseudo-planche-push-up explosive-push-up sissy-squat ab-wheel-rollout wide-grip-pull-up pull-up chin-up neutral-grip-pull-up hanging-leg-raise renegade-row single-leg-hip-thrust');

export interface ExerciseMeta {
  id: string;
  setups: SetupOption[];
  tier: number;
  rank: number;
  pattern: MovementPattern | null;
  /** Weight or band tension can be adjusted, so difficulty comes from the load as well as the movement. */
  loadable: boolean;
  conditioning: boolean;
  explosive: boolean;
  staple: boolean;
  timedOk: boolean;
  /** Loads the lower back hard; no more than two in one session. */
  backLoad: boolean;
  impact: boolean;
  unilateral: boolean;
  unit: 'reps' | 'per side' | 'total' | 'sec' | 'sec per side';
  range: { min: number; max: number };
  ladder: { i: number; pos: number } | null;
  /** 2 = avoid with a problem in this joint, 1 = use carefully. */
  stress: (j: Joint) => 0 | 1 | 2;
}
const LEVELS: FitnessExperience[] = ['Beginner', 'Intermediate', 'Advanced'];
export const levelRank = (l: FitnessExperience): number => LEVELS.indexOf(l);

const cache = new WeakMap<object, ExerciseMeta>();
export function exerciseMeta(ex: Exercise): ExerciseMeta {
  const hit = cache.get(ex);
  if (hit) return hit;
  const pattern = movementPattern(ex);
  const nums = (ex.recommendedReps.match(/\d+/g) ?? ['8', '12']).map(Number);
  const side = /per (side|arm|leg)|\/ ?leg/.test(ex.recommendedReps), sec = /sec/.test(ex.recommendedReps), total = /total|taps/.test(ex.recommendedReps);
  const rank = Math.max(0, levelRank(ex.difficulty));
  const meta: ExerciseMeta = {
    id: ex.id, setups: setupOptions(ex), tier: TIERS[ex.id] ?? rank + 2, rank, pattern,
    loadable: !/bodyweight|bench or dip|^pull-?up bar$/i.test(ex.equipment) || /plate/i.test(ex.equipment),
    conditioning: pattern === 'Conditioning', explosive: EXPLOSIVE.has(ex.id), staple: STAPLES.has(ex.id), timedOk: !NOT_TIMED.has(ex.id), backLoad: /barbell|kettlebell/i.test(ex.equipment) && HARD.lower_back.has(ex.id), impact: IMPACT.has(ex.id), unilateral: side || pattern === 'Lunge and step',
    unit: sec ? (side ? 'sec per side' : 'sec') : side ? 'per side' : total ? 'total' : 'reps',
    range: { min: nums[0], max: Math.max(nums[0], nums[1] ?? nums[0]) }, ladder: LADDER_OF.get(ex.id) ?? null,
    stress: (j) => (HARD[j].has(ex.id) || (j !== 'neck' && j !== 'wrist' && j !== 'elbow' && IMPACT.has(ex.id) && j !== 'shoulder') ? 2 : pattern && MILD[j]?.includes(pattern) ? 1 : 0),
  };
  cache.set(ex, meta);
  return meta;
}

export type Environment = 'home_none' | 'home_equipment' | 'gym';
/** The setup this person can use, or null. A household surface is only offered when nothing better is owned and they allow it. */
export function usableSetup(ex: Exercise, env: Environment, owned: Set<EquipItem>, surfaces: boolean): SetupOption | null {
  const opts = exerciseMeta(ex).setups;
  if (env === 'gym') return opts[0];
  return opts.find((s) => !s.gym && s.items.every((i) => owned.has(i)) && !s.surface) ?? (surfaces ? opts.find((s) => !s.gym && s.surface && s.items.every((i) => owned.has(i))) ?? null : null);
}
/** Home check for places outside the generator (library, swaps, ideas): can this person do it with what they told us they own? */
export const canDoAtHome = (saved: readonly string[] | undefined) => {
  const owned = ownedItems(equipmentFromProfile(saved));
  return (ex: Exercise): boolean => usableSetup(ex, 'home_equipment', owned, true) !== null;
};
/** Swaps during a home workout only offer what the workout's own equipment (or the profile) allows; gym workouts are not limited. */
export function homeCheck(plan: { location: string; generation?: { input: { environment: Environment; equipment: EquipItem[]; surfaces: boolean } } }, profile: { availableEquipment?: string[] } | undefined): ((ex: Exercise) => boolean) | undefined {
  const g = plan.generation?.input;
  if (g) { if (g.environment === 'gym') return undefined; const owned = ownedItems(g.equipment); return (ex) => usableSetup(ex, g.environment, owned, g.surfaces) !== null; }
  return plan.location === 'Home' ? canDoAtHome(profile?.availableEquipment) : undefined;
}

/** Turns a request plus the saved profile into validated generator parameters. The server uses the same function, so the app cannot bypass it. */
import type { FitnessExperience, FitnessGoal, MuscleGroup, TrainingSplit, UserProfile } from '../../types/repwise.ts';
import { EQUIP_IDS, equipmentFromProfile, ownedItems, type Environment, type EquipItem, type Joint } from './metadata.ts';

export const FOCUSES = ['Full Body', 'Upper Body', 'Lower Body', 'Push', 'Pull', 'Legs', 'Upper/Lower', 'Push/Pull/Legs', 'Custom'] as const satisfies readonly TrainingSplit[];
export type Focus = (typeof FOCUSES)[number];
export const LEVELS: FitnessExperience[] = ['Beginner', 'Intermediate', 'Advanced'];
export const GEN_GOALS: FitnessGoal[] = ['Muscle building', 'Strength', 'Fat loss', 'Endurance', 'General fitness', 'Athletic performance'];
export const GEN_MUSCLES: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves'];
export const DURATIONS = [15, 20, 30, 45, 60, 75, 90];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const ENVIRONMENTS: Environment[] = ['home_none', 'home_equipment', 'gym'];

export const ENVIRONMENT_OPTIONS: Array<{ id: Environment; title: string; body: string }> = [
  { id: 'home_none', title: 'Home, no equipment', body: 'Body weight only' },
  { id: 'home_equipment', title: 'Home, with equipment', body: 'Only what you own' },
  { id: 'gym', title: 'Gym', body: 'Full gym equipment' },
];
export const FOCUS_OPTIONS: Array<{ id: Focus; label: string }> = [
  { id: 'Full Body', label: 'Full Body' }, { id: 'Upper Body', label: 'Upper Body' }, { id: 'Lower Body', label: 'Lower Body' }, { id: 'Push', label: 'Push' }, { id: 'Pull', label: 'Pull' }, { id: 'Legs', label: 'Legs' },
  { id: 'Upper/Lower', label: 'Upper/Lower (2 workouts)' }, { id: 'Push/Pull/Legs', label: 'Push/Pull/Legs (3 workouts)' }, { id: 'Custom', label: 'Choose muscles' },
];

export interface ParsedLimitations { joints: Joint[]; noImpact: boolean; medical: boolean; /** Text we could not turn into a rule, shown to the person. */ unread: string | null }
export interface GeneratorInput {
  environment?: Environment; equipment?: EquipItem[]; surfaces?: boolean; level?: FitnessExperience; goal?: FitnessGoal; focus?: Focus; targetMuscles?: MuscleGroup[];
  durationMin?: number; daysPerWeek?: number; days?: string[]; lowImpact?: boolean; avoid?: string[]; seed?: number;
}
export interface GeneratorParams {
  environment: Environment; equipment: EquipItem[]; owned: Set<EquipItem>; surfaces: boolean; level: FitnessExperience; goal: FitnessGoal; focus: Focus; targetMuscles: MuscleGroup[];
  durationMin: number; daysPerWeek: number; days: string[]; lowImpact: boolean; avoid: Set<string>; favorites: Set<string>; age: number | null; limits: ParsedLimitations; seed: number; pro: boolean;
}
export class GeneratorError extends Error {
  field?: string; suggestions: string[];
  constructor(message: string, field?: string, suggestions: string[] = []) { super(message); this.field = field; this.suggestions = suggestions; }
}

const JOINT_WORDS: Array<[Joint, RegExp]> = [
  ['knee', /knee|patell|meniscus|\bacl\b/], ['lower_back', /lower.?back|\bback\b|lumbar|spine|sciatic|herniat|slipped disc|disc bulge/], ['shoulder', /shoulder|rotator|impinge/], ['wrist', /wrist|carpal/],
  ['elbow', /elbow/], ['hip', /\bhips?\b|groin/], ['ankle', /ankle|achilles|plantar|\bfoot\b|\bfeet\b|shin/], ['neck', /neck|cervical/],
];
const MEDICAL = /pregnan|postpartum|heart|cardiac|blood pressure|hypertens|dizz|faint|surgery|stroke|epilep|hernia\b|osteopor/;
const NO_IMPACT = /no jump|avoid jump|can'?t jump|cannot jump|low.?impact|no impact|no running|downstairs|neighbou?r|apartment/;
/** Reads the free-text notes. Only words we understand become rules; anything else is handed back so nobody assumes it was used. */
export function parseLimitations(text: string | undefined): ParsedLimitations {
  const t = (text ?? '').toLowerCase().replace(/[’]/g, "'").trim();
  const none = { joints: [], noImpact: false, medical: false, unread: null };
  if (!t || /^(none|no|nil|nope|n\/?a|nothing|no (injuries|limitations|issues|problems|pain))\.?$/.test(t)) return none;
  const joints = new Set<Joint>();
  let noImpact = false, medical = false;
  const unread: string[] = [];
  for (const part of t.split(/[.;,\n]|\band\b|\bbut\b/).map((s) => s.trim()).filter(Boolean)) {
    const found = JOINT_WORDS.filter(([, re]) => re.test(part)).map(([j]) => j);
    const impact = NO_IMPACT.test(part), med = MEDICAL.test(part);
    // "no knee pain" describes a healthy knee, unlike "bad knee" or "no deep knee bends".
    const healthy = /^(no|never had|without)\b.*\b(pain|injur|issue|problem)/.test(part);
    if (!healthy) { found.forEach((j) => joints.add(j)); if (med) medical = true; }
    if (impact) noImpact = true;
    if (!found.length && !impact && !med && !healthy) unread.push(part);
  }
  return { joints: [...joints], noImpact, medical, unread: unread.length ? unread.join(', ').slice(0, 200) : null };
}
/** Discomfort flagged after recent workouts, as joints to go easy on. */
export const jointsFromPainAreas = (areas: readonly string[]): Joint[] => {
  const map: Record<string, Joint> = { Neck: 'neck', Shoulder: 'shoulder', Elbow: 'elbow', Wrist: 'wrist', 'Lower back': 'lower_back', Hip: 'hip', Knee: 'knee', Ankle: 'ankle' };
  return areas.map((a) => map[a]).filter(Boolean);
};

/** What the form starts with, taken from the profile so nobody types it twice. */
export function defaultsFromProfile(p: Partial<UserProfile> | undefined): Required<Omit<GeneratorInput, 'seed' | 'avoid'>> {
  const equipment = equipmentFromProfile(p?.availableEquipment).filter((e) => e !== 'mat');
  const saved = p?.workoutPrefs;
  return {
    environment: p?.location === 'Home' ? (equipment.length ? 'home_equipment' : 'home_none') : 'gym', equipment, surfaces: true, level: p?.experience ?? 'Beginner', goal: p?.goal ?? 'General fitness', focus: 'Full Body',
    targetMuscles: (p?.targetMuscles ?? []).filter((m) => m !== 'Full Body'), durationMin: Math.min(90, Math.max(15, p?.sessionDurationMin ?? 45)), daysPerWeek: p?.daysPerWeek ?? 3, days: saved?.trainingDays ?? [], lowImpact: false,
  };
}
const pick = <T,>(v: unknown, list: readonly T[], field: string, label: string): T => {
  if (!list.includes(v as T)) throw new GeneratorError(`Choose a valid ${label}.`, field);
  return v as T;
};
const whole = (v: unknown, min: number, max: number, field: string, label: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new GeneratorError(`${label} must be between ${min} and ${max}.`, field);
  return Math.round(v);
};
const FOCUS_ALIAS: Record<string, Focus> = { 'Home Bodyweight': 'Full Body', 'Strength Program': 'Full Body', 'Bro Split': 'Custom' };

export function resolveParams(input: GeneratorInput & Record<string, unknown>, profile: Partial<UserProfile> | undefined, extra: { favorites?: string[]; pro?: boolean } = {}): GeneratorParams {
  const d = defaultsFromProfile(profile);
  const environment = pick(input.environment ?? d.environment, ENVIRONMENTS, 'environment', 'place to train');
  const rawEquip = environment === 'home_equipment' ? input.equipment ?? d.equipment : [];
  if (!Array.isArray(rawEquip) || rawEquip.length > 20) throw new GeneratorError('Choose equipment from the list.', 'equipment');
  const equipment = [...new Set(rawEquip.map((e) => pick(e, EQUIP_IDS, 'equipment', 'piece of equipment')))];
  if (environment === 'home_equipment' && !equipment.some((e) => e !== 'mat')) throw new GeneratorError('Choose the equipment you have at home, or pick Home with no equipment.', 'equipment');
  const focus = pick(FOCUS_ALIAS[String(input.focus)] ?? input.focus ?? 'Full Body', FOCUSES, 'focus', 'workout type');
  const muscles = input.targetMuscles ?? d.targetMuscles;
  if (!Array.isArray(muscles) || muscles.length > 12) throw new GeneratorError('Choose muscle groups from the list.', 'targetMuscles');
  const targetMuscles = [...new Set(muscles.filter((m) => m !== 'Full Body').map((m) => pick(m, GEN_MUSCLES, 'targetMuscles', 'muscle group')))];
  if (focus === 'Custom' && !targetMuscles.length) throw new GeneratorError('Choose at least one muscle group for a custom workout.', 'targetMuscles');
  if (focus === 'Custom' && targetMuscles.length > 5) throw new GeneratorError('Choose up to 5 muscle groups for one workout, or use Full Body.', 'targetMuscles');
  const days = input.days ?? d.days;
  if (!Array.isArray(days)) throw new GeneratorError('Choose training days from the list.', 'days');
  const limits = parseLimitations(profile?.limitations);
  const age = typeof profile?.age === 'number' ? profile.age : null;
  const seed = Number(input.seed);
  const saved = profile?.workoutPrefs;
  const avoid = [...(saved?.avoidExerciseIds ?? []), ...(Array.isArray(input.avoid) ? input.avoid.filter((x) => typeof x === 'string').slice(0, 100) : [])];
  return {
    environment, equipment, owned: ownedItems(equipment), surfaces: input.surfaces !== false, focus, targetMuscles, avoid: new Set(avoid), favorites: new Set(extra.favorites ?? []), pro: extra.pro === true, age, limits,
    level: pick(input.level ?? d.level, LEVELS, 'level', 'fitness level'), goal: pick(input.goal ?? d.goal, GEN_GOALS, 'goal', 'goal'),
    durationMin: whole(input.durationMin ?? d.durationMin, 15, 90, 'durationMin', 'Session length (minutes)'), daysPerWeek: whole(input.daysPerWeek ?? d.daysPerWeek, 1, 7, 'daysPerWeek', 'Training days'),
    days: [...new Set(days.map((x) => pick(x, WEEKDAYS, 'days', 'training day')))].sort((a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)),
    lowImpact: input.lowImpact === true || limits.noImpact || limits.medical || (age !== null && age >= 60), seed: Number.isFinite(seed) ? Math.abs(Math.floor(seed)) % 100000 : 0,
  };
}

/** Accepts the newer request and the one older app versions still send (location, split, saved equipment). */
export function generatorInputFrom(body: unknown, profile: Partial<UserProfile> | undefined): GeneratorInput {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, any>;
  if (b.environment || b.focus) return b as GeneratorInput;
  const equipment = equipmentFromProfile(Array.isArray(b.availableEquipment) ? b.availableEquipment.map(String) : profile?.availableEquipment).filter((e) => e !== 'mat');
  return {
    ...(b.location ? { environment: b.location === 'Home' ? (equipment.length && b.split !== 'Home Bodyweight' ? 'home_equipment' : 'home_none') : 'gym' } : {}), ...(b.location === 'Home' ? { equipment } : {}),
    ...(b.experience ? { level: b.experience } : {}), ...(b.goal ? { goal: b.goal } : {}), ...(b.split ? { focus: b.split } : {}), ...(Array.isArray(b.targetMuscles) ? { targetMuscles: b.targetMuscles.slice(0, 5) } : {}),
    ...(Number(b.durationMin) ? { durationMin: Math.min(90, Math.max(15, Number(b.durationMin))) } : {}), ...(Number(b.daysPerWeek) ? { daysPerWeek: Number(b.daysPerWeek) } : {}),
  };
}

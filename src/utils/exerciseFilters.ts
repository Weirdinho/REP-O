import type { Exercise, MuscleId } from '../types/repwise.ts';
import { MUSCLES } from './anatomy.ts';
import { MOVEMENT_PATTERNS, movementPattern } from './movementPattern.ts';

/** Canonical equipment filter values, in display order. */
export const EQUIPMENT_FILTERS = [
  'Barbell', 'Dumbbell', 'Cable', 'Machine', 'Smith Machine', 'EZ Bar', 'Kettlebell', 'Resistance Band', 'Landmine', 'Bodyweight',
] as const;

const RULES: Array<[string, RegExp]> = [
  ['Smith Machine', /smith/],
  ['EZ Bar', /\bez[\s-]?bar\b|\bez\b/],
  ['Barbell', /barbell|trap bar/],
  ['Dumbbell', /dumbbell/],
  ['Cable', /cable|rope|pulley/],
  ['Kettlebell', /kettlebell/],
  ['Resistance Band', /band|tube/],
  ['Landmine', /landmine/],
  ['Bodyweight', /bodyweight|body weight|pull-?up bar|parallel bar|dip bar|mat\b/],
];

/** Equipment filter values an exercise uses (an exercise can need more than one). */
export function equipmentTags(equipment: string): string[] {
  const e = equipment.toLowerCase();
  const tags = new Set<string>();
  for (const [tag, re] of RULES) if (re.test(e)) tags.add(tag);
  // plain "Machine", "Leg Press Machine", "Pec Deck" etc.
  if (/machine|press station|pec deck|sled|lever/.test(e) && !tags.has('Smith Machine')) tags.add('Machine');
  if (tags.size === 0) tags.add(/\bmachine\b/.test(e) ? 'Machine' : 'Bodyweight');
  return Array.from(tags);
}

/** Map a user's saved equipment (free text such as "Dumbbells", "Resistance bands") to filter values. */
export function userEquipmentTags(list: string[]): Set<string> {
  const out = new Set<string>(['Bodyweight']);
  for (const item of list) for (const t of equipmentTags(item.replace(/s\b/i, ''))) out.add(t);
  for (const item of list) if (/band/i.test(item)) out.add('Resistance Band');
  return out;
}

export function categoryOptions(exercises: Exercise[]): string[] {
  return Array.from(new Set(exercises.map((e) => e.category).filter((c): c is string => !!c))).sort();
}

export function primaryMuscleOptions(exercises: Exercise[]): MuscleId[] {
  const present = new Set<MuscleId>();
  for (const e of exercises) for (const m of e.muscles?.primary ?? []) present.add(m);
  return (Object.keys(MUSCLES) as MuscleId[]).filter((m) => present.has(m));
}

const hay = (ex: Exercise) =>
  [
    ex.name, ...(ex.aliases ?? []), ex.muscleGroup, ...ex.secondaryMuscles, ex.category ?? '', ex.equipment,
    ex.exerciseType, ex.difficulty, movementPattern(ex) ?? '', ...(ex.muscles?.primary ?? []).map((m) => MUSCLES[m]?.name ?? m),
    ...(ex.muscles?.secondary ?? []).map((m) => MUSCLES[m]?.name ?? m),
  ]
    .join(' ')
    .toLowerCase();

/** Every search word must appear somewhere in the exercise's name, aliases, muscles, equipment, category, etc. */
export function matchesQuery(ex: Exercise, query: string): boolean {
  const tokens = expand(query).split(' ').filter(Boolean);
  if (!tokens.length) return true;
  const h = plain(hay(ex)), joined = h.replace(/ /g, '');
  return tokens.every((t) => h.includes(t) || h.includes(t.replace(/s$/, '')) || (t.length > 4 && joined.includes(t)));
}

/** Lower case, with hyphens and punctuation as spaces, so "pull up", "pull-up" and "Pull-Up" are the same. */
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Gym shorthand people type. */
const SHORTHAND: Record<string, string> = {
  db: 'dumbbell', bb: 'barbell', kb: 'kettlebell', rdl: 'romanian deadlift', ohp: 'overhead press', cgbp: 'close grip bench press', bss: 'bulgarian split squat', ghr: 'glute ham raise',
  abs: 'abs core', pecs: 'chest', quads: 'quad', delts: 'shoulder', tris: 'tricep', bis: 'bicep', hams: 'hamstring',
};
const expand = (q: string) => plain(q).split(' ').map((t) => SHORTHAND[t] ?? t).join(' ');

/** Best match first: the name itself, then names starting with the words, then other names, then matches on muscles or equipment. */
export function relevance(ex: Exercise, query: string): number {
  const q = expand(query);
  if (!q) return 0;
  const name = plain(ex.name), aliases = (ex.aliases ?? []).map(plain);
  if (name === q) return 0;
  if (aliases.includes(q)) return 1;
  if (name.startsWith(q)) return 2;
  if (` ${name} `.includes(` ${q}`)) return 3;
  if (aliases.some((a) => a.includes(q))) return 4;
  return q.split(' ').every((t) => name.includes(t.replace(/s$/, ''))) ? 5 : 6;
}

/** Patterns present in this list, in teaching order. */
export function patternOptions(exercises: Exercise[]): string[] {
  const present = new Set(exercises.map(movementPattern));
  return MOVEMENT_PATTERNS.filter((p) => present.has(p));
}

export interface ExerciseFilterState {
  query: string;
  muscleGroup: string;
  difficulty: string;
  location: string;
  type: string;
  equipment: string;
  category: string;
  primaryMuscle: string;
  /** Movement pattern; missing means all. */
  pattern?: string;
  /** When set, only exercises that need nothing outside this equipment. */
  owned?: Set<string> | null;
}
export const DEFAULT_FILTERS: ExerciseFilterState = {
  query: '', muscleGroup: 'All', difficulty: 'All', location: 'All', type: 'All', equipment: 'All', category: 'All', primaryMuscle: 'All',
};

export function filterExercises(list: Exercise[], f: ExerciseFilterState): Exercise[] {
  const found = list.filter((ex) => {
    if (f.muscleGroup !== 'All' && ex.muscleGroup !== f.muscleGroup) return false;
    if (f.difficulty !== 'All' && ex.difficulty !== f.difficulty) return false;
    if (f.location !== 'All' && ex.location !== f.location && ex.location !== 'Both') return false;
    if (f.type !== 'All' && ex.exerciseType !== f.type) return false;
    if (f.equipment !== 'All' && !equipmentTags(ex.equipment).includes(f.equipment)) return false;
    if (f.category !== 'All' && ex.category !== f.category) return false;
    if (f.primaryMuscle !== 'All' && !(ex.muscles?.primary ?? []).includes(f.primaryMuscle as MuscleId)) return false;
    if (f.pattern && f.pattern !== 'All' && movementPattern(ex) !== f.pattern) return false;
    if (f.owned && !equipmentTags(ex.equipment).every((t) => f.owned!.has(t))) return false;
    return matchesQuery(ex, f.query);
  });
  if (!f.query.trim()) return found;
  return found.map((ex, i) => ({ ex, i, r: relevance(ex, f.query) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.ex);
}

/**
 * Goal and level rules. Sources behind the numbers (docs/WORKOUT_GENERATOR.md): the 2026 ACSM position stand on resistance training (heavier loads,
 * 2-3 sets per exercise for strength; about 10 weekly sets per muscle for size; fast intent for power; failure not required) and the 2024
 * rest-interval meta-analysis by Singer and colleagues (small benefit above 60 s, little more beyond 90 s). They are averages, not prescriptions.
 */
import type { Exercise, FitnessExperience, FitnessGoal } from '../../types/repwise.ts';
import type { MovementPattern } from '../movementPattern.ts';
import type { MuscleGroup } from '../../types/repwise.ts';
import { exerciseMeta, levelRank, type ExerciseMeta } from './metadata.ts';
import type { Focus, GeneratorParams } from './params.ts';

export type Role = 'power' | 'main' | 'secondary' | 'accessory' | 'core' | 'conditioning';
export const ROLE_ORDER: Role[] = ['power', 'main', 'secondary', 'accessory', 'core', 'conditioning'];

// ---------- level rules ----------
export const LEVEL_RULES: Record<FitnessExperience, { maxTier: number; minMainTier: number; targetTier: number; exercises: [number, number]; sessionSets: number; muscleSets: number; describe: string }> = {
  Beginner: { maxTier: 2, minMainTier: 1, targetTier: 1.6, exercises: [3, 7], sessionSets: 20, muscleSets: 6, describe: 'simple, stable versions of the basic movements, moderate volume and a few reps left in reserve on every set' },
  Intermediate: { maxTier: 3, minMainTier: 2, targetTier: 2.9, exercises: [3, 7], sessionSets: 22, muscleSets: 9, describe: 'harder variations, single-leg and single-arm work, and more sets taken closer to your limit' },
  Advanced: { maxTier: 5, minMainTier: 3, targetTier: 4.1, exercises: [3, 8], sessionSets: 28, muscleSets: 12, describe: 'demanding variations first while you are fresh, higher volume, and an intensity technique only where it is safe' },
};

// ---------- set and rep rules ----------
interface Scheme { sets: [number, number]; reps: [number, number]; rest: number; rir: number }
type Table = Record<'main' | 'secondary' | 'accessory', Scheme>;
const s = (a: number, b: number, r1: number, r2: number, rest: number, rir: number): Scheme => ({ sets: [a, b], reps: [r1, r2], rest, rir });
const SCHEMES: Record<Exclude<FitnessGoal, 'Endurance'>, Record<FitnessExperience, Table>> = {
  'Muscle building': {
    Beginner: { main: s(2, 3, 8, 12, 90, 3), secondary: s(2, 3, 10, 12, 75, 3), accessory: s(2, 3, 12, 15, 60, 2) },
    Intermediate: { main: s(3, 4, 6, 10, 120, 2), secondary: s(3, 4, 8, 12, 90, 2), accessory: s(2, 4, 10, 15, 75, 1) },
    Advanced: { main: s(3, 5, 5, 8, 150, 1), secondary: s(3, 4, 8, 12, 105, 1), accessory: s(3, 4, 12, 20, 75, 1) },
  },
  Strength: {
    Beginner: { main: s(2, 3, 6, 8, 120, 3), secondary: s(2, 3, 8, 10, 90, 3), accessory: s(2, 2, 10, 12, 60, 3) },
    Intermediate: { main: s(3, 5, 3, 6, 180, 2), secondary: s(3, 4, 5, 8, 120, 2), accessory: s(2, 3, 8, 12, 75, 2) },
    Advanced: { main: s(3, 6, 2, 5, 210, 2), secondary: s(3, 4, 4, 6, 150, 2), accessory: s(2, 3, 8, 10, 90, 2) },
  },
  'Fat loss': {
    Beginner: { main: s(2, 3, 10, 12, 60, 3), secondary: s(2, 3, 12, 15, 45, 3), accessory: s(2, 2, 12, 15, 45, 3) },
    Intermediate: { main: s(3, 4, 8, 12, 75, 2), secondary: s(3, 3, 10, 15, 60, 2), accessory: s(2, 3, 12, 15, 45, 2) },
    Advanced: { main: s(3, 4, 6, 10, 90, 2), secondary: s(3, 4, 8, 12, 60, 1), accessory: s(3, 3, 12, 20, 45, 1) },
  },
  'General fitness': {
    Beginner: { main: s(2, 3, 10, 12, 75, 3), secondary: s(2, 3, 10, 15, 60, 3), accessory: s(2, 2, 12, 15, 45, 3) },
    Intermediate: { main: s(3, 3, 8, 12, 90, 2), secondary: s(2, 3, 10, 12, 75, 2), accessory: s(2, 3, 12, 15, 60, 2) },
    Advanced: { main: s(3, 4, 6, 10, 120, 2), secondary: s(3, 3, 8, 12, 90, 2), accessory: s(2, 3, 12, 15, 60, 1) },
  },
  'Athletic performance': {
    Beginner: { main: s(2, 3, 8, 10, 90, 3), secondary: s(2, 3, 8, 12, 75, 3), accessory: s(2, 2, 12, 15, 60, 3) },
    Intermediate: { main: s(3, 4, 5, 8, 150, 3), secondary: s(3, 3, 6, 10, 90, 2), accessory: s(2, 3, 10, 12, 60, 2) },
    Advanced: { main: s(3, 5, 3, 6, 180, 2), secondary: s(3, 4, 5, 8, 120, 2), accessory: s(2, 3, 8, 12, 75, 2) },
  },
};
export const INTERVALS: Record<FitnessExperience, { work: number; rest: number; roundRest: number; stations: [number, number]; rounds: [number, number]; intensity: 'easy' | 'moderate' | 'hard' }> = {
  Beginner: { work: 30, rest: 30, roundRest: 90, stations: [5, 6], rounds: [2, 5], intensity: 'easy' },
  Intermediate: { work: 40, rest: 20, roundRest: 75, stations: [5, 8], rounds: [2, 7], intensity: 'moderate' },
  Advanced: { work: 50, rest: 15, roundRest: 60, stations: [5, 9], rounds: [2, 9], intensity: 'hard' },
};

export interface Prescription { sets: [number, number]; min: number; max: number; unit: ExerciseMeta['unit']; rest: number; rir: number | null; tempo: [number, number, number] | null; reason: string }
const mid = (a: number, b: number, f: number) => Math.round(a + (b - a) * f);
const five = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** Sets, reps, rest and effort for one exercise. `ease` starts lower (no logs, long break); `tired` trims for poor recovery. */
export function prescribe(ex: Exercise, role: Role, p: Pick<GeneratorParams, 'goal' | 'level' | 'age'>, state: { ease: boolean; tired: boolean }): Prescription {
  const m = exerciseMeta(ex), r = levelRank(p.level), older = p.age !== null && p.age >= 60, young = p.age !== null && p.age < 18;
  const extraRir = (state.ease ? 1 : 0) + (state.tired ? 1 : 0);
  const trim = (x: [number, number]): [number, number] => (state.tired ? [Math.max(1, x[0] - 1), Math.max(2, x[1] - 1)] : state.ease ? [x[0], Math.max(x[0], x[1] - 1)] : x);
  const timed = m.unit.startsWith('sec');
  if (role === 'power') return { sets: trim([3, r === 2 ? 5 : 4]), min: Math.max(3, Math.min(m.range.min, 5)), max: Math.max(5, Math.min(m.range.max, 6)), unit: m.unit, rest: r === 2 ? 150 : 120, rir: null, tempo: null, reason: 'Few reps and long rests keep every rep fast.' };
  if (role === 'conditioning') {
    const sec = [30, 30, 40][r], rest = [40, 30, 20][r];
    return { sets: trim([2, 4]), min: timed ? sec : m.range.min, max: timed ? sec : mid(m.range.min, m.range.max, r / 2), unit: m.unit, rest: timed ? rest : 60, rir: null, tempo: null, reason: 'A short finisher that raises your heart rate without replacing the strength work.' };
  }
  const g: Table = p.goal === 'Endurance' ? SCHEMES['Fat loss'][p.level] : SCHEMES[p.goal][p.level];
  const sc = role === 'core' ? { ...g.accessory, rest: Math.min(60, g.accessory.rest) } : g[role];
  let { min, max } = m.range;
  let reason: string;
  if (timed) {
    min = five(mid(m.range.min, m.range.max, r * 0.3)); max = five(mid(m.range.min, m.range.max, 0.4 + r * 0.3));
    reason = 'Held for time because the muscles work without moving.';
  } else if (role === 'core' || !m.loadable) {
    // The movement sets the difficulty, so the range belongs to the variation; the goal decides which part of it to use.
    if (p.goal === 'Strength' || p.goal === 'Athletic performance') max = Math.max(min + 2, mid(min, max, 0.6));
    reason = p.goal === 'Strength' ? 'A hard version for fewer reps builds strength when there is no weight to add.' : 'The rep range fits how hard this version is.';
  } else {
    [min, max] = sc.reps;
    // Small muscles and band work are not suited to very heavy, low-rep sets.
    if (ex.exerciseType === 'Isolation' && max < 10) { min = 8; max = 12; }
    if (/band/i.test(ex.equipment)) { min = Math.max(min, 10); max = Math.max(max, 15); }
    // Machines, cables and one-sided work need a few more reps to stay controlled.
    if (/machine|cable/i.test(ex.equipment) || m.unilateral) { max = Math.max(max, 8); min = Math.max(min, 6); }
    // Some lifts have a natural range (heavy hinges, body-weight-heavy machines): never push them far past it.
    if (m.range.max <= 10 && min >= 8 && !(min === 8 && max <= 12 && m.range.max >= 10)) { min = m.range.min; max = m.range.max; }
    if (young || older) { min = Math.max(min, 6); max = Math.max(max, min + 2); }
    reason = max <= 6 ? 'Heavy sets of few reps build strength.' : max <= 12 ? 'Moderate reps give each muscle enough hard work.' : 'Higher reps suit a smaller muscle or a lighter load.';
  }
  // Body-weight work recovers faster than heavy lifting: only the hardest versions need long rests.
  const rest = m.loadable ? (ex.exerciseType === 'Isolation' ? Math.min(sc.rest, 90) : sc.rest) : Math.min(sc.rest, (timed && m.tier < 4) || ex.exerciseType === 'Isolation' ? 60 : timed ? 90 : m.tier >= 4 ? 150 : m.tier >= 3 ? 105 : 75);
  const easy = !m.loadable && role !== 'core' && !timed && m.tier < LEVEL_RULES[p.level].minMainTier;
  return {
    sets: trim(sc.sets), min, max, unit: m.unit, rest: rest + (older ? 15 : 0), rir: timed ? null : Math.min(4, Math.max(sc.rir, young || older ? 2 : 0) + extraRir),
    tempo: easy ? [4, 2, 1] : r === 0 && role === 'main' && !timed ? [2, 1, 2] : p.goal === 'Muscle building' && role !== 'main' && role !== 'core' && !timed ? [3, 1, 1] : null, reason,
  };
}
export const repsText = (x: Pick<Prescription, 'min' | 'max' | 'unit'>): string => `${x.min === x.max ? x.min : `${x.min}-${x.max}`}${x.unit === 'reps' ? '' : ` ${x.unit}`}`;

// ---------- time ----------
export interface TimedItem { sets: number; reps: string; restSec: number; supersetGroup?: number; tempo?: string; heavy?: boolean; loadable?: boolean }
export const setSeconds = (reps: string, tempo?: string): number => {
  const n = (reps.match(/\d+/g) ?? ['10']).map(Number), v = (n[0] + (n[1] ?? n[0])) / 2, side = /per (side|arm|leg)|\/ ?leg/.test(reps) ? 2 : 1;
  if (/sec|\ds$/.test(reps)) return v * side + 5;
  const per = tempo ? tempo.split('-').reduce((a, x) => a + (Number(x) || 0), 0) : /total|taps/.test(reps) ? 2 : 3.5;
  return v * per * side + 5;
};
/** Seconds from the first set to the last: work, rest, moving between exercises and warm-up sets for heavy lifts. */
export function mainSeconds(items: TimedItem[], gym: boolean): number {
  let t = 0;
  for (let i = 0; i < items.length; i++) {
    const a = items[i], b = a.supersetGroup && items[i + 1]?.supersetGroup === a.supersetGroup ? items[i + 1] : null;
    t += a.loadable ? (gym ? 60 : 45) : 25;
    if (a.heavy) t += 120;
    if (b) { t += a.sets * (setSeconds(a.reps, a.tempo) + setSeconds(b.reps, b.tempo) + 15) + (a.sets - 1) * Math.max(a.restSec, b.restSec); i++; }
    else t += a.sets * setSeconds(a.reps, a.tempo) + (a.sets - 1) * a.restSec;
  }
  return Math.round(t);
}
export const warmupMinutes = (dur: number, level: FitnessExperience) => (dur <= 20 ? 3 : dur <= 30 ? 4 : dur <= 45 ? 5 : level === 'Advanced' ? 8 : 6);
export const cooldownMinutes = (dur: number) => (dur <= 20 ? 1 : dur <= 30 ? 2 : dur <= 60 ? 3 : 5);

// ---------- what a session is made of ----------
export interface Slot { role: Role; patterns: MovementPattern[]; muscle?: MuscleGroup; label: string; /** Used when nothing fits; the person is told. */ fallback?: MovementPattern[]; fallbackNote?: string; explosive?: boolean; /** Only these exercises suit the slot. */ only?: Set<string> }
const H = 'Horizontal push' as const, V = 'Vertical push' as const, HP = 'Horizontal pull' as const, VP = 'Vertical pull' as const, SQ = 'Squat' as const, LU = 'Lunge and step' as const, HI = 'Hip hinge' as const, TH = 'Hip thrust' as const, UB = 'Upper back floor work' as const;
const UB_IDS = ['reverse-snow-angel', 'prone-y-raise', 'swimmer'];
export const PULL_NOTE = 'Rows and pull-ups need something to pull against. Floor work trains your upper back and rear shoulders here, but not your lats or biceps fully. A resistance band, dumbbell or pull-up bar would fix that.';
const sl = (role: Role, label: string, patterns: MovementPattern[], x: Partial<Slot> = {}): Slot => ({ role, label, patterns, ...x });
const push1 = sl('main', 'main chest press', [H], { muscle: 'Chest' }), push2 = sl('secondary', 'overhead press', [V], { fallback: [H], fallbackNote: 'No overhead press suits your level and equipment, so your shoulders are trained through the chest presses.' });
const pull1 = sl('main', 'main row', [HP], { fallback: [VP, UB], fallbackNote: PULL_NOTE }), pull2 = sl('secondary', 'vertical pull', [VP], { fallback: [HP, UB], fallbackNote: PULL_NOTE });
const squat = sl('main', 'main squat', [SQ]), lunge = sl('secondary', 'single-leg work', [LU]), hinge = sl('main', 'hip hinge', [HI], { fallback: [TH] }), thrust = sl('secondary', 'glute work', [TH]);
const core = sl('core', 'core stability', ['Core brace']), core2 = sl('core', 'core flexion or rotation', ['Core curl', 'Core twist and side bend']);
const curl = sl('accessory', 'biceps', ['Elbow curl'], { muscle: 'Biceps' }), tri = sl('accessory', 'triceps', ['Elbow extension', H], { muscle: 'Triceps' }), side = sl('accessory', 'side shoulders', ['Shoulder raise'], { fallback: [UB], only: new Set(['dumbbell-lateral-raise', 'seated-dumbbell-lateral-raise', 'cable-lateral-raise', 'machine-lateral-raise', 'band-lateral-raise', 'dumbbell-y-raise', ...UB_IDS]) });
const rear = sl('accessory', 'rear shoulders', ['Shoulder raise', UB], { only: new Set(['reverse-dumbbell-fly', 'cable-rear-delt-fly', 'face-pull', 'reverse-pec-deck-fly', 'band-pull-apart', ...UB_IDS]) });
const ham = sl('accessory', 'hamstrings', ['Knee curl']), calf = sl('accessory', 'calves', ['Calf raise']), quadIso = sl('accessory', 'front thighs', ['Knee extension'], { muscle: 'Quadriceps', fallback: [LU] }), hip = sl('accessory', 'outer hips and glutes', ['Hip side to side', 'Glute kickback'], { muscle: 'Glutes' });
const fly = sl('accessory', 'chest isolation', ['Chest fly'], { fallback: [H] }), press2 = sl('secondary', 'second chest press', [H], { muscle: 'Chest' }), row2 = sl('secondary', 'second row', [HP], { fallback: [UB] });
const power = sl('power', 'power', ['Jump', 'Full-body power', V, H, 'Conditioning'], { explosive: true }), cardio = sl('conditioning', 'conditioning', ['Conditioning']), cardio2 = sl('conditioning', 'second conditioning block', ['Conditioning', 'Jump']);
const backExt = sl('accessory', 'back of the body', [UB, HI], { fallback: [TH] });

const BY_MUSCLE: Partial<Record<MuscleGroup, Slot[]>> = {
  Chest: [push1, press2, { ...fly, muscle: 'Chest' }], Back: [pull1, pull2, { ...row2, muscle: 'Back' }], Shoulders: [{ ...push2, role: 'main', muscle: 'Shoulders', fallback: undefined }, { ...side, fallback: undefined }, rear],
  Biceps: [curl, curl, curl], Triceps: [tri, tri, tri], Forearms: [sl('accessory', 'forearms and grip', ['Wrist and grip', 'Elbow curl'], { muscle: 'Forearms' }), sl('accessory', 'forearms and grip', ['Wrist and grip', 'Elbow curl'], { muscle: 'Forearms' })],
  'Abs & Core': [core, core2, core], Quadriceps: [squat, lunge, quadIso], Hamstrings: [{ ...hinge, muscle: 'Hamstrings' }, ham, { ...thrust, muscle: undefined }], Glutes: [{ ...thrust, role: 'main' }, hip, lunge], Calves: [calf, calf],
};
/** Ordered by importance: when time is short, the end of the list is what gets left out. */
export function sessionSlots(focus: Focus, p: Pick<GeneratorParams, 'goal' | 'level' | 'targetMuscles'>): Slot[] {
  if (focus === 'Custom') {
    const lists = p.targetMuscles.map((m) => BY_MUSCLE[m] ?? []);
    const out: Slot[] = [];
    for (let i = 0; i < 3; i++) for (const l of lists) if (l[i]) out.push(l[i]);
    return out;
  }
  const base: Partial<Record<Focus, Slot[]>> = {
    'Full Body': p.level === 'Beginner' ? [squat, push1, pull1, hinge, core, push2, lunge, pull2, calf] : [squat, push1, pull1, hinge, lunge, push2, core, pull2, thrust, side, tri, curl, calf],
    'Upper Body': [push1, pull1, push2, pull2, side, tri, curl, core, rear, fly], 'Lower Body': [squat, hinge, lunge, thrust, ham, calf, core, quadIso, hip], Legs: [squat, hinge, lunge, thrust, ham, calf, quadIso, hip, core],
    Push: [push1, push2, press2, tri, side, fly, core2, core], Pull: [pull2, pull1, row2, curl, rear, backExt, core, curl],
  };
  const list = [...(base[focus] ?? base['Full Body']!)];
  // Chosen muscles get an extra exercise ahead of the optional ones, when they belong in this session.
  const belongs: Partial<Record<Focus, MuscleGroup[]>> = { 'Upper Body': ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core'], 'Lower Body': ['Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Abs & Core'], Legs: ['Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Abs & Core'], Push: ['Chest', 'Shoulders', 'Triceps', 'Abs & Core'], Pull: ['Back', 'Biceps', 'Forearms', 'Abs & Core'] };
  if (p.level !== 'Beginner') {
    const extra = p.targetMuscles.filter((m) => !belongs[focus] || belongs[focus]!.includes(m)).slice(0, 2).map((m) => ({ ...BY_MUSCLE[m]![1], role: 'accessory' as Role, muscle: m, label: `extra ${m.toLowerCase()}, one of your focus muscles`, fallback: undefined }));
    list.splice(5, 0, ...extra);
  }
  if (p.goal === 'Athletic performance' && focus !== 'Pull') list.unshift(power);
  if (p.goal === 'Fat loss' || p.goal === 'Athletic performance') list.splice(p.goal === 'Fat loss' ? (focus === 'Full Body' ? 3 : 2) : 4, 0, cardio);
  if (p.goal === 'Fat loss' && p.level !== 'Beginner') list.splice(7, 0, cardio2);
  if (p.goal === 'General fitness') list.splice(5, 0, cardio);
  return list;
}
export function circuitSlots(focus: Focus, p: Pick<GeneratorParams, 'targetMuscles' | 'level' | 'goal'>): Slot[] {
  const c = (label: string, patterns: MovementPattern[], fallback?: MovementPattern[], fallbackNote?: string) => sl('conditioning', label, patterns, { fallback, fallbackNote });
  const any = c('conditioning', ['Conditioning', 'Jump']);
  if (focus === 'Custom') return sessionSlots('Custom', p).flatMap((x, i) => (i % 2 === 1 ? [{ ...x, role: 'conditioning' as Role }, any] : [{ ...x, role: 'conditioning' as Role }]));
  const lower = [c('squat', [SQ]), any, c('hips', [HI, TH]), c('single-leg work', [LU]), any, c('core', ['Core brace', 'Core curl'])];
  const pushes = [c('press', [H]), any, c('overhead press', [V], [H]), c('core', ['Core brace', 'Core curl']), any], pulls = [c('pull', [HP, VP], [UB], PULL_NOTE), any, c('second pull', [VP, HP], [UB]), c('core', ['Core brace', 'Core curl']), any, c('hips', [HI, TH])];
  if (focus === 'Lower Body' || focus === 'Legs') return [...lower, any, c('calves', ['Calf raise'])];
  if (focus === 'Push') return pushes;
  if (focus === 'Pull') return pulls;
  if (focus === 'Upper Body') return [pushes[0], pulls[0], any, pushes[2], pulls[2], pushes[3], any];
  return [any, c('squat', [SQ]), c('press', [H]), c('pull', [HP, VP], [UB], PULL_NOTE), c('hips', [HI, TH]), any, c('core', ['Core brace', 'Core curl']), c('single-leg work', [LU]), any];
}

/** Builds sessions: eligibility, slot filling, prescription, time fitting, ordering, reasons, then the independent quality check. */
import type { Exercise, FitnessExperience, FitnessGoal, MuscleGroup, PlannedExercise, WorkoutPlan } from '../../types/repwise.ts';
import { exerciseMeta, equipLabel, SURFACE_NOTE, usableSetup, LADDERS, type Environment, type EquipItem } from './metadata.ts';
import { easeIn, ladderAdvice, needsRest, progressionFor, type HistoryContext, type LadderAdvice } from './history.ts';
import { circuitSlots, INTERVALS, LEVEL_RULES, mainSeconds, prescribe, PULL_NOTE, repsText, ROLE_ORDER, sessionSlots, warmupMinutes, cooldownMinutes, type Prescription, type Role, type Slot } from './programming.ts';
import { estimateSession, exerciseProblem, isHeavy, patternGroup, setsPerMuscle, validateSession, type QualityCheck, type SessionEstimate } from './validate.ts';
import { GeneratorError, WEEKDAYS, type Focus, type GeneratorParams } from './params.ts';
import { historyFor } from '../progressionEngine.ts';

export interface GenerationInfo {
  version: 1;
  input: { environment: Environment; equipment: EquipItem[]; surfaces: boolean; level: FitnessExperience; goal: FitnessGoal; focus: Focus; targetMuscles: MuscleGroup[]; durationMin: number; daysPerWeek: number; lowImpact: boolean };
  summary: string;
  highlights: string[];
  /** Honest gaps, e.g. no true pulling without equipment. */
  limitations: string[];
  warmup: string[];
  cooldown: string[];
  estimate: SessionEstimate;
  progression: string;
  checks: QualityCheck[];
}
export type SessionDraft = Omit<WorkoutPlan, 'id' | 'createdAt'> & { generation: GenerationInfo };
export interface GenerationResult { sessions: SessionDraft[]; notes: string[] }

interface Pick_ { ex: Exercise; slot: Slot; rx: Prescription; sets: number; why: string; weight?: number; targetReps?: number; surface?: string; advice?: LadderAdvice; group?: number; technique?: string }
interface Env { p: GeneratorParams; h: HistoryContext; catalog: Exercise[]; byId: Map<string, Exercise>; pool: Exercise[]; advice: Map<number, LadderAdvice>; prefer: Set<string>; ease: string | null; tired: string | null }

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };
const low = (s: string) => s.toLowerCase();
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

function prepare(p: GeneratorParams, catalog: Exercise[], h: HistoryContext, prefer: string[] = []): Env {
  const byId = new Map(catalog.map((e) => [e.id, e]));
  const pool = catalog.filter((e) => !exerciseProblem(e, p, h.painJoints) && (p.pro || !e.isPro));
  const okIds = new Set(pool.map((e) => e.id));
  const advice = new Map<number, LadderAdvice>();
  LADDERS.forEach((_, i) => { const a = ladderAdvice(h, i, byId, (id) => okIds.has(id)); if (a && okIds.has(a.preferred)) advice.set(i, a); });
  const c = h.checkIn;
  const tired = c && c.fatigue >= 4 ? 'You rated your fatigue high today, so there are fewer sets and nothing goes near failure.' : c && typeof c.sleepHours === 'number' && c.sleepHours < 5 ? `You logged ${c.sleepHours} hours of sleep, so this session is lighter.` : null;
  return { p, h, catalog, byId, pool, advice, prefer: new Set(prefer), ease: easeIn(h, p.level), tired };
}

/** The best-known version of each lift, preferred when several fit equally well. */
const BIG = new Set(['barbell-back-squat', 'barbell-bench-press', 'barbell-overhead-press', 'conventional-deadlift', 'bent-over-barbell-row', 'pull-up', 'romanian-deadlift', 'barbell-hip-thrust']);
const STANDS_IN: Partial<Record<string, string>> = { 'Upper back floor work': 'upper back work', 'Horizontal push': 'extra press', 'Vertical pull': 'main pull', 'Horizontal pull': 'second row', 'Hip thrust': 'glute and hip work', 'Lunge and step': 'extra leg work' };
/** Everything that fits this person, before choosing. */
export const eligibleExercises = (p: GeneratorParams, catalog: Exercise[], h: HistoryContext): Exercise[] => prepare(p, catalog, h).pool;

function score(e: Exercise, slot: Slot, env: Env, seed: number): number {
  const { p, h } = env, m = exerciseMeta(e), rules = LEVEL_RULES[p.level], bw = !m.loadable;
  let v = -(bw ? 2.4 : 0.7) * Math.abs(m.tier - (p.goal === 'Strength' && bw ? Math.min(rules.maxTier, rules.targetTier + 0.5) : rules.targetTier));
  if (bw && slot.role === 'main' && m.tier < rules.minMainTier) v -= 4;
  const a = m.ladder ? env.advice.get(m.ladder.i) : undefined;
  if (a) v += a.preferred === e.id ? 6 : a.from === e.id ? -3 : m.ladder!.pos > LADDERS[m.ladder!.i].indexOf(a.preferred) ? -5 : -1;
  const done = historyFor(h.sessions, e.id).length;
  if (!m.ladder && done && slot.role !== 'accessory' && slot.role !== 'core') v += 2.5;
  if ((slot.role === 'accessory' || slot.role === 'core' || slot.role === 'conditioning') && h.lastIds.has(e.id)) v -= 1.5;
  if (p.favorites.has(e.id)) v += 1.5;
  if (m.staple) v += 2;
  if (BIG.has(e.id)) v += p.goal === 'Strength' ? 1.5 : 0.6;
  if (env.prefer.has(e.id)) v += 5;
  if (p.targetMuscles.includes(e.muscleGroup)) v += 1;
  if (slot.role !== 'accessory' && slot.role !== 'core' && e.exerciseType === 'Compound') v += 2;
  // A hold is a poor main lift when a moving version is available.
  if (slot.role === 'main' && m.unit.startsWith('sec')) v -= 3.5;
  if (slot.role === 'main') v += m.pattern === slot.patterns[0] ? 1.5 : 0;
  // Little time: skip lifts that need plates changed and warm-up sets, and one-sided work that takes twice as long.
  if (p.durationMin <= 20) v -= (isHeavy(e) || /barbell/i.test(e.equipment) ? 9 : 0) + (m.unilateral ? 2.5 : 0);
  // Resistance is easier to progress than body weight, so owned equipment gets used when the goal is size or strength.
  if (m.loadable && p.environment !== 'home_none') v += p.goal === 'Strength' || p.goal === 'Muscle building' ? 4 : 2.5;
  if (p.environment === 'gym') {
    if (/kettlebell/i.test(e.equipment) && !m.explosive) v -= 1.5;
    if (e.location === 'Home' || /band/i.test(e.equipment)) v -= 6;
    if (p.level === 'Beginner' && /machine|cable|dumbbell/i.test(e.equipment)) v += 1;
    if (p.level !== 'Beginner' && slot.role === 'main' && /barbell/i.test(e.equipment)) v += 2.5;
    if (p.goal === 'Strength' && slot.role === 'main' && /barbell/i.test(e.equipment)) v += 1.5;
  }
  if (m.unilateral && slot.role === 'main') v -= p.level === 'Beginner' ? 1.5 : bw ? 0 : 1;
  if (m.unilateral && slot.role === 'secondary' && p.level !== 'Beginner') v += 0.7;
  if (m.explosive && slot.role === 'conditioning' && p.level === 'Intermediate') v -= 1;
  if (m.explosive && slot.role !== 'power' && slot.role !== 'conditioning') v -= p.goal === 'Athletic performance' ? 0.5 : 2.5;
  if (slot.role === 'conditioning' && !m.unit.startsWith('sec')) v -= 1;
  v -= [...p.limits.joints, ...h.painJoints].reduce((s, j) => s + m.stress(j) * 3, 0);
  if (needsRest(h, e.muscleGroup)) v -= 3;
  if (usableSetup(e, p.environment, p.owned, p.surfaces)?.surface) v -= 0.4;
  return v + (seed ? hash(`${seed}:${e.id}`) * 3.6 : hash(e.id) * 0.01);
}

const matches = (e: Exercise, slot: Slot, patterns = slot.patterns) => {
  const m = exerciseMeta(e);
  return m.pattern !== null && patterns.includes(m.pattern) && (!slot.muscle || e.muscleGroup === slot.muscle) && (!slot.explosive || m.explosive) && (slot.explosive || slot.role === 'conditioning' || m.pattern !== 'Conditioning') && (!slot.only || slot.only.has(e.id));
};
function choose(slot: Slot, env: Env, used: Pick_[], seed: number, limits: Set<string>): Exercise | null {
  const taken = new Set(used.map((u) => u.ex.id));
  const count = (x: string | null) => used.filter((u) => exerciseMeta(u.ex).pattern === x).length;
  const cap = env.p.focus === 'Custom' ? 4 : slot.role === 'conditioning' ? 3 : env.p.focus === 'Push' || env.p.focus === 'Pull' || env.p.focus === 'Push/Pull/Legs' ? 3 : 2;
  const ladders = new Set<number | undefined>(used.flatMap((u) => exerciseMeta(u.ex).ladder?.i ?? []));
  const free = (patterns: Slot['patterns']) => {
    const all = env.pool.filter((e) => !taken.has(e.id) && matches(e, slot, patterns) && count(exerciseMeta(e).pattern) < cap);
    // Two rungs of one ladder in a session (push-up and wide push-up) only when nothing else trains the slot.
    const fresh = all.filter((e) => !ladders.has(exerciseMeta(e).ladder?.i));
    return fresh.length ? fresh : all;
  };
  let xs = free(slot.patterns);
  if (!xs.length && slot.fallback) {
    xs = free(slot.fallback);
  }
  if (!xs.length) return null;
  const pr = slot.patterns;
  const backs = used.filter((u) => exerciseMeta(u.ex).backLoad).length;
  const best = xs.map((e) => ({ e, v: score(e, slot, env, seed) - (exerciseMeta(e).backLoad ? [0, 2, 9][Math.min(2, backs)] : 0) - (slot.explosive ? pr.indexOf(exerciseMeta(e).pattern!) * 0.3 : 0) })).sort((a, b) => b.v - a.v || a.e.id.localeCompare(b.e.id))[0].e;
  // Only speak up when the substitute really misses the point: floor work standing in for a row, or a chest press for an overhead press.
  const got = exerciseMeta(best).pattern!;
  if (slot.fallbackNote && !slot.patterns.includes(got) && !(patternGroup(slot.patterns[0]) === 'pull' && got !== 'Upper back floor work')) limits.add(slot.fallbackNote);
  return best;
}

const GOAL_KEY = { 'Muscle building': 'hypertrophy', Strength: 'strength', 'Athletic performance': 'strength', 'Fat loss': 'fat_loss', Endurance: 'endurance', 'General fitness': 'hypertrophy' } as const;
function build(ex: Exercise, slot: Slot, env: Env): Pick_ {
  const { p, h } = env, m = exerciseMeta(ex), rest = needsRest(h, ex.muscleGroup);
  const rx = prescribe(ex, slot.role, p, { ease: env.ease !== null, tired: env.tired !== null || rest !== null });
  const setup = usableSetup(ex, p.environment, p.owned, p.surfaces);
  const surface = setup?.surface && p.environment !== 'gym' ? SURFACE_NOTE[setup.surface] : undefined;
  const stand = m.pattern && !slot.patterns.includes(m.pattern) ? STANDS_IN[m.pattern] : undefined;
  const why: string[] = [`Your ${stand ?? slot.label}${slot.role === 'conditioning' || slot.role === 'power' ? '' : `, training ${list([ex.muscleGroup, ...ex.secondaryMuscles.slice(0, 1)].map(low))}`}.`];
  const a = m.ladder ? env.advice.get(m.ladder.i) : undefined;
  const pick: Pick_ = { ex, slot, rx, sets: rx.sets[0], why: '', surface, ...(a?.preferred === ex.id ? { advice: a } : {}) };
  if (pick.advice?.reason) why.push(pick.advice.reason);
  else {
    const pr = slot.role === 'power' || slot.role === 'conditioning' ? null : progressionFor(h, ex, { min: rx.min, max: rx.max }, GOAL_KEY[p.goal]);
    if (pr?.once) {
      if (pr.once.weightKg > 0) pick.weight = pr.once.weightKg;
      why.push(`Last time you did ${pr.once.reps} reps${pr.once.weightKg > 0 ? ' at this weight' : ''}; match it before adding more.`);
    } else if (pr) {
      if (pr.nextWeightKg) pick.weight = pr.nextWeightKg;
      if (pr.targetReps && pr.targetReps >= rx.min - 2 && pr.targetReps <= rx.max + 5) pick.targetReps = pr.targetReps;
      why.push({ increase_weight: 'You reached the top of the range on every set last time, so the weight goes up one step.', increase_reps: 'Your last session was inside the range, so aim for one more rep per set before adding more.', repeat: 'Repeat last time’s target and get every rep before moving on.', hold: 'Hold this weight until every set feels solid.', reduce: 'Your recent sessions suggest starting a little lighter and building back up.', deload: 'Your progress has stalled at high effort, so this is a lighter week for this lift.' }[pr.action as 'hold'] ?? '');
      if (pr.action === 'deload' || pr.action === 'reduce') pick.rx = { ...rx, sets: [Math.min(2, rx.sets[0]), Math.min(3, rx.sets[1])] };
    } else if (m.loadable) why.push(p.environment === 'gym' ? `A ${low(p.level)}-friendly choice you can load precisely.` : `Uses your ${low(list((setup?.items ?? []).filter((i) => i !== 'plates').map(equipLabel)))}.`);
    else if (rx.tempo?.[0] === 4) why.push(`This version is light for your level, so the slow lowering makes it harder.`);
    else why.push({ Beginner: 'A manageable version to learn the movement well.', Intermediate: 'A step up from the basic version.', Advanced: 'A demanding version that suits your level without weights.' }[m.tier >= LEVEL_RULES[p.level].minMainTier ? p.level : 'Beginner']);
  }
  if (rest) why.push(rest === 'sore' ? 'You reported soreness here, so the sets are reduced.' : 'You trained this hard very recently, so the sets are reduced.');
  // What this exercise does, in its own words, beats a generic sentence about rep ranges.
  const note = ex.anatomy?.note;
  if (note && !pick.advice?.reason) why.splice(1, 0, note);
  if (!note || m.loadable || p.goal === 'Strength') why.push(rx.reason);
  pick.why = why.filter(Boolean).join(' ');
  return pick;
}

function toPlanned(x: Pick_, p: GeneratorParams): PlannedExercise {
  const { ex, rx } = x, m = exerciseMeta(ex);
  const tempo = rx.tempo ? rx.tempo.join('-') : undefined;
  const cues: string[] = [];
  if (x.targetReps) cues.push(`Aim for ${x.targetReps} reps.`);
  if (m.loadable && !x.weight && x.slot.role !== 'conditioning') cues.push(/band/i.test(ex.equipment) ? 'Pick a band tension that makes the last reps challenging.' : `Pick a weight you could lift about ${rx.max + (rx.rir ?? 3)} times.`);
  if (rx.rir !== null) cues.push(rx.rir === 0 ? 'Go close to your limit with good form.' : `Stop with about ${rx.rir} rep${rx.rir === 1 ? '' : 's'} left.`);
  else if (rx.unit.startsWith('sec')) cues.push('Stop early if your position slips.');
  if (x.slot.role === 'power') cues.push('Move fast and stop when you slow down.');
  if (tempo) cues.push(`Lower for ${rx.tempo![0]} seconds${rx.tempo![1] > 1 ? `, pause for ${rx.tempo![1]}` : ''}.`);
  if (x.technique) cues.push(x.technique);
  if (x.surface) cues.push(x.surface);
  return {
    exerciseId: ex.id, exerciseName: ex.name, targetMuscles: [ex.muscleGroup, ...ex.secondaryMuscles.slice(0, 1)], sets: x.sets, reps: repsText(rx), restSec: rx.rest,
    ...(x.weight ? { suggestedWeightKg: x.weight } : {}), ...(x.group ? { supersetGroup: x.group } : {}), notes: cues.join(' ').slice(0, 480), why: x.why.slice(0, 480), role: x.slot.role,
    ...(rx.rir !== null ? { rir: rx.rir } : {}), ...(tempo ? { tempo } : {}), ...(x.surface ? { surface: x.surface } : {}),
  };
}
const ordered = (xs: Pick_[]) => xs.map((x, i) => ({ x, i })).sort((a, b) => ROLE_ORDER.indexOf(a.x.slot.role) - ROLE_ORDER.indexOf(b.x.slot.role) || a.i - b.i).map((a) => a.x);
const seconds = (xs: Pick_[], p: GeneratorParams) => mainSeconds(ordered(xs).map((x, i) => ({ sets: x.sets, reps: repsText(x.rx), restSec: x.rx.rest, supersetGroup: x.group, tempo: x.rx.tempo?.join('-'), loadable: exerciseMeta(x.ex).loadable, heavy: i < 2 && isHeavy(x.ex) })), p.environment === 'gym');

/** Short sessions keep the important movements and trim rest instead of dropping a whole side of the body. */
function strengthSession(focus: Focus, env: Env, seed: number, avoidIds: Set<string>): ReturnType<typeof fillSession> {
  let out = fillSession(focus, env, seed, avoidIds, 1);
  for (const scale of [0.75, 0.6, 0.45, 0.3]) {
    if (out.basics === 99) break;
    out = fillSession(focus, env, seed, avoidIds, scale);
  }
  return out;
}
function fillSession(focus: Focus, env: Env, seed: number, avoidIds: Set<string>, scale: number): { picks: Pick_[]; limits: Set<string>; short: string | null; basics: number; trimmed: boolean } {
  const { p } = env, base = LEVEL_RULES[p.level], rules = env.tired ? { ...base, sessionSets: Math.round(base.sessionSets * 0.65) } : base, limits = new Set<string>();
  const scoped = { ...env, p: { ...p, focus } , pool: env.pool.filter((e) => !avoidIds.has(e.id)) };
  const slots = sessionSlots(focus, p).filter((s) => scale > 0.5 || s.role !== 'power'), budget = (p.durationMin * 60 - (warmupMinutes(p.durationMin, p.level) + cooldownMinutes(p.durationMin)) * 60) * (env.tired && p.durationMin > 20 ? 0.8 : 1);
  const picks: Pick_[] = [], waiting: Pick_[] = [];
  const muscleSets = (g: MuscleGroup) => picks.filter((x) => x.ex.muscleGroup === g).reduce((a, x) => a + x.sets, 0);
  const total = () => picks.reduce((a, x) => a + x.sets, 0);
  const fits = (x: Pick_) => seconds([...picks, x], p) <= budget && picks.length < rules.exercises[1] && total() + x.sets <= rules.sessionSets && muscleSets(x.ex.muscleGroup) + x.sets <= (x.ex.muscleGroup === 'Full Body' ? 99 : rules.muscleSets);
  // Enough exercises to cover the session; more minutes first buy more sets of the important lifts, then more exercises.
  const must = rules.exercises[0] + (slots[0].role === 'power' && scoped.pool.some((e) => matches(e, slots[0])) ? 1 : 0) + (p.goal === 'Fat loss' && p.durationMin >= 30 && focus === 'Full Body' ? 1 : 0);
  const wanted = Math.max(must, (env.tired ? -1 : 0) + Math.min(rules.exercises[1], Math.round(p.durationMin / (p.goal === 'Strength' ? 11 : p.goal === 'Fat loss' ? 7 : 8.5))));
  let basics = 0, tried = 0;
  for (const slot of slots) {
    const ex = choose(slot, scoped, [...picks, ...waiting], seed, picks.length < wanted ? limits : new Set());
    if (!ex) continue;
    const x = build(ex, slot, scoped);
    if (scale < 1) { x.rx = { ...x.rx, sets: [Math.min(scale < 0.4 ? 1 : 2, x.rx.sets[0]), x.rx.sets[1]], rest: Math.max(scale < 0.4 ? 30 : 45, Math.round((x.rx.rest * scale) / 15) * 15), tempo: null }; x.sets = x.rx.sets[0]; }
    tried++;
    if (picks.length < wanted) {
      if (fits(x)) { picks.push(x); if (tried <= must) basics++; }
    } else waiting.push(x);
  }
  if (basics >= Math.min(must, tried)) basics = 99;
  const grow = () => {
    for (let changed = true; changed; ) {
      changed = false;
      for (const role of ROLE_ORDER) for (const x of picks) {
        if (x.slot.role !== role || x.sets >= x.rx.sets[1] || total() >= rules.sessionSets || (x.ex.muscleGroup !== 'Full Body' && muscleSets(x.ex.muscleGroup) >= rules.muscleSets)) continue;
        x.sets++;
        if (seconds(picks, p) > budget) x.sets--; else changed = true;
      }
    }
  };
  grow();
  if (!env.tired) for (const x of waiting) if (fits(x)) { picks.push(x); grow(); }
  intensify(picks, env);
  grow();
  // Never let one side of the body run away from the other just because it had more time.
  const side = (g: 'push' | 'pull') => picks.filter((x) => patternGroup(exerciseMeta(x.ex).pattern) === g);
  if (focus === 'Full Body' || focus === 'Upper Body') for (let i = 0; i < 12; i++) {
    const a = side('push').reduce((n, x) => n + x.sets, 0), b = side('pull').reduce((n, x) => n + x.sets, 0);
    if (!a || !b || Math.max(a, b) / Math.min(a, b) <= 2) break;
    const big = side(a > b ? 'push' : 'pull').filter((x) => x.sets > 2 && !x.group).at(-1);
    if (big) { big.sets--; continue; }
    // Everything is already at its minimum: drop the least important exercise of the bigger side, never its main lift.
    const extra = side(a > b ? 'push' : 'pull').filter((x) => x.slot.role !== 'main' && !x.group).at(-1);
    if (!extra) break;
    picks.splice(picks.indexOf(extra), 1);
  }
  const used = Math.round(seconds(picks, p) / 60) + warmupMinutes(p.durationMin, p.level) + cooldownMinutes(p.durationMin);
  const short = used < p.durationMin * 0.85 && env.tired ? `This takes about ${used} minutes instead of ${p.durationMin}, on purpose, because you need an easier day.` : used < p.durationMin * 0.85 ? `This takes about ${used} minutes instead of ${p.durationMin}. ${picks.length + waiting.length <= picks.length && picks.length < rules.exercises[1] ? 'Your equipment and limits leave few suitable exercises, and repeating them would not help' : `More sets would go past a useful amount for ${p.level === 'Intermediate' ? 'an' : p.level === 'Advanced' ? 'an' : 'a'} ${low(p.level)} in one session`}.` : null;
  return { picks: ordered(picks), limits, short, basics, trimmed: scale < 1 };
}

/** Supersets and set techniques, only where the level and the logs support them. */
function intensify(picks: Pick_[], env: Env) {
  const { p } = env;
  if (env.ease || env.tired) return;
  const canPair = (p.level === 'Advanced' && (p.goal === 'Muscle building' || p.goal === 'Fat loss')) || (p.level === 'Intermediate' && p.goal === 'Fat loss');
  if (canPair) {
    const acc = ordered(picks).filter((x) => x.slot.role === 'accessory' && !isHeavy(x.ex));
    for (let i = 0; i + 1 < acc.length; i++) if (acc[i].ex.muscleGroup !== acc[i + 1].ex.muscleGroup) {
      const [a, b] = [acc[i], acc[i + 1]], n = Math.min(a.sets, b.sets);
      a.group = b.group = 1; a.sets = b.sets = n; a.rx = { ...a.rx, sets: [n, n] }; b.rx = { ...b.rx, sets: [n, n] };
      a.why += ` Paired with ${b.ex.name} to save time, because they use different muscles.`;
      break;
    }
  }
  if (p.level === 'Advanced' && p.goal === 'Muscle building') {
    const x = ordered(picks).filter((y) => y.slot.role === 'accessory' && y.ex.exerciseType === 'Isolation' && !y.group).at(-1);
    if (x) x.technique = exerciseMeta(x.ex).loadable ? 'Last set: when you reach your limit, cut the weight by about a quarter and continue once.' : 'Last set: rest 15 seconds and add one short extra effort.';
  }
}

function circuitSession(focus: Focus, env: Env, seed: number): { picks: Pick_[]; circuit: NonNullable<WorkoutPlan['circuit']>; work: number; limits: Set<string>; short: string | null; stepped: boolean } {
  const { p, h } = env, iv = INTERVALS[p.level], limits = new Set<string>();
  let picks: Pick_[] = [];
  const budget = p.durationMin * 60 - (warmupMinutes(p.durationMin, p.level) + cooldownMinutes(p.durationMin)) * 60 - 30;
  const stepped = h.circuits28 >= 3 && !env.tired && !env.ease;
  const work = iv.work + (stepped ? 5 : 0), rest = iv.rest;
  const want = iv.stations[1];
  for (const slot of circuitSlots(focus, p)) {
    if (picks.length >= want) break;
    // Heavy or awkward-to-reset lifts do not belong in timed intervals.
    const ex = choose(slot, { ...env, p: { ...p, focus }, pool: env.pool.filter((e) => exerciseMeta(e).timedOk && !isHeavy(e) && !/barbell|machine|cable|landmine/i.test(e.equipment)) }, picks, seed, limits);
    if (!ex) continue;
    const x = build(ex, slot, env);
    const pat = exerciseMeta(ex).pattern!, name = slot.patterns.includes(pat) ? slot.label : STANDS_IN[pat] ?? slot.label;
    x.why = `${name[0].toUpperCase()}${name.slice(1)} station. ${exerciseMeta(ex).conditioning ? 'Keeps your heart rate up' : `Works ${list([ex.muscleGroup, ...ex.secondaryMuscles.slice(0, 1)].map(low))} while your breathing recovers slightly`}. ${{ Beginner: 'Equal work and rest lets you keep good form.', Intermediate: 'Work is twice as long as rest, to build stamina.', Advanced: 'Short rests keep the demand high.' }[p.level]}`;
    picks.push(x);
  }
  // Try every number of stations and rounds that fits and keep the fullest; three rounds or more beats a longer single lap.
  const maxRounds = iv.rounds[1] - (env.tired || env.ease ? 1 : 0), time = (n: number, r: number) => r * (n * work + (n - 1) * rest) + (r - 1) * iv.roundRest;
  let best = { n: Math.min(picks.length, 3), r: iv.rounds[0], v: -1 };
  for (let n = Math.min(picks.length, p.durationMin <= 20 ? 4 : iv.stations[0]); n <= picks.length; n++) for (let r = iv.rounds[0]; r <= maxRounds; r++) {
    const t = time(n, r), v = t + (r >= 3 ? 120 : 0) + n * 20;
    if (t <= budget && v > best.v) best = { n, r, v };
  }
  const rounds = best.r;
  picks = picks.slice(0, best.n);
  const mins = Math.round((rounds * (picks.length * work + (picks.length - 1) * rest) + (rounds - 1) * iv.roundRest + 30) / 60) + warmupMinutes(p.durationMin, p.level) + cooldownMinutes(p.durationMin);
  return { picks, work, stepped, limits, circuit: { rounds, restBetweenExercisesSec: rest, restBetweenRoundsSec: iv.roundRest, intensity: iv.intensity }, short: mins < p.durationMin * 0.85 ? `This takes about ${mins} minutes instead of ${p.durationMin}. More rounds would go past a useful amount for your level.` : null };
}

// ---------- warm-up, cooldown, words ----------
function warmup(picks: Pick_[], p: GeneratorParams): string[] {
  const g = new Set(picks.map((x) => patternGroup(exerciseMeta(x.ex).pattern))), min = warmupMinutes(p.durationMin, p.level), out: string[] = [];
  out.push(`${Math.max(1, min - 2)} minutes of easy movement: ${p.environment === 'gym' ? 'bike, rower or a brisk walk' : 'march in place and swing your arms'}.`);
  if (g.has('legs') || p.goal === 'Endurance') out.push('8 slow bodyweight squats and 6 hip hinges.');
  if (g.has('push') || g.has('pull')) out.push('10 arm circles each way and 8 shoulder-blade squeezes.');
  if (picks.some((x) => exerciseMeta(x.ex).stress('wrist') === 2)) out.push('10 gentle wrist circles each way.');
  const heavy = picks.slice(0, 2).filter((x) => isHeavy(x.ex));
  if (heavy.length) out.push(`Two lighter sets of ${list(heavy.map((x) => x.ex.name))} before the first working set.`);
  return out;
}
function cooldown(picks: Pick_[]): string[] {
  const g = new Set(picks.map((x) => patternGroup(exerciseMeta(x.ex).pattern)));
  const out = ['Walk slowly until your breathing settles.'];
  if (g.has('legs')) out.push('Hold a gentle thigh stretch and hamstring stretch for 20 to 30 seconds each side.');
  if (g.has('push')) out.push('Hold a gentle chest stretch for 20 to 30 seconds.');
  if (g.has('pull')) out.push('Reach both arms forward and round your upper back for 20 seconds.');
  return out;
}
const PLACE: Record<Environment, string> = { home_none: 'at home with no equipment', home_equipment: 'at home with your equipment', gym: 'at the gym' };
const GOAL_TEXT: Record<FitnessGoal, string> = {
  'Muscle building': 'Enough sets per muscle in a moderate rep range, taken close to your limit but not past it.', Strength: 'Few exercises, low reps, heavy or hard versions and long rests so every set is strong.',
  'Fat loss': 'Strength work first to keep muscle, with short conditioning blocks and shorter rests. Food intake still decides most of fat loss.', Endurance: 'Timed work and rest intervals repeated in rounds, instead of sets and reps.',
  'General fitness': 'A bit of everything: each basic movement plus a short conditioning block.', 'Athletic performance': 'Fast, explosive work first, then strength, single-leg control and conditioning.',
};
function progressionText(p: GeneratorParams, picks: Pick_[]): string {
  if (p.goal === 'Endurance') return 'After three completed circuits in four weeks, each work interval gets 5 seconds longer. If you cannot finish the rounds with good form, repeat this version.';
  const loaded = picks.some((x) => exerciseMeta(x.ex).loadable), body = picks.some((x) => exerciseMeta(x.ex).ladder);
  return [loaded ? 'With weights: when every set reaches the top of the rep range, the next session goes up by one small step.' : '', body ? 'With body weight: when every set reaches the top of the range in two sessions in a row, you move to a harder version.' : '', 'If you fall short twice, it steps back. Nothing increases automatically.'].filter(Boolean).join(' ');
}

const TITLES: Partial<Record<Focus, string>> = { 'Upper Body': 'Upper Body', 'Lower Body': 'Lower Body' };
function assemble(focus: Focus, env: Env, seed: number, days: string[], avoidIds: Set<string>): SessionDraft {
  const { p, h, byId } = env;
  const wants = focus === 'Pull' ? 'pull' : focus === 'Push' ? 'push' : focus === 'Legs' || focus === 'Lower Body' ? 'legs' : null;
  if (wants && !env.pool.some((e) => patternGroup(exerciseMeta(e).pattern) === wants)) throw new GeneratorError(`Nothing suitable trains a ${low(focus)} session ${PLACE[p.environment]} with your level and limitations.`, 'focus', ['Choose Full Body', ...(p.environment === 'gym' ? [] : ['Add equipment such as dumbbells or a resistance band'])]);
  const circuit = p.goal === 'Endurance' ? circuitSession(focus, env, seed) : null;
  const built = circuit ?? strengthSession(focus, env, seed, avoidIds);
  const { picks, limits } = built;
  // One real row or pull-up is enough: the note is only for sessions without any.
  if (picks.some((x) => ['Horizontal pull', 'Vertical pull'].includes(exerciseMeta(x.ex).pattern!) && x.ex.id !== 'scapular-pull-up')) limits.delete(PULL_NOTE);
  if (picks.length < (p.focus === 'Custom' ? 1 : 2)) {
    throw new GeneratorError(p.environment === 'home_none' ? `There are not enough suitable ${low(focus === 'Custom' ? list(p.targetMuscles) : focus)} exercises without equipment at your level.` : `There are not enough suitable ${low(focus === 'Custom' ? list(p.targetMuscles) : focus)} exercises with these choices.`, 'focus',
      p.environment === 'home_none' ? ['Choose Full Body', 'Add equipment such as dumbbells or a resistance band'] : ['Choose Full Body', 'Check your equipment, limitations and avoided exercises']);
  }
  if (p.focus === 'Custom') {
    const missing = p.targetMuscles.filter((g) => !picks.some((x) => x.ex.muscleGroup === g));
    if (missing.length === p.targetMuscles.length) throw new GeneratorError(`Nothing here trains your ${low(list(missing))} directly ${PLACE[p.environment]}.`, 'targetMuscles', ['Choose different muscles', ...(p.environment === 'gym' ? [] : ['Add equipment such as dumbbells or a resistance band'])]);
    if (missing.length) limits.add(`No suitable exercise trains your ${low(list(missing))} directly with these choices${p.environment === 'home_none' ? '. Dumbbells or a resistance band would add some' : ''}.`);
  }
  if (p.goal === 'Strength' && !picks.some((x) => exerciseMeta(x.ex).loadable && !/band/i.test(x.ex.equipment))) limits.add('Maximum strength needs loads that keep getting heavier. Harder versions and tougher bands will build strength for a while, but dumbbells, a kettlebell or a barbell take you further.');
  if (p.limits.medical) limits.add('Your profile mentions a medical condition. This leaves out jumping, but it is not medical clearance: check with a health professional before you start.');
  if (p.limits.unread) limits.add(`We could not turn this note in your profile into a rule, so check the exercises yourself: “${p.limits.unread}”.`);
  const exercises: PlannedExercise[] = circuit
    ? picks.map((x) => ({ ...toPlanned(x, p), sets: circuit.circuit.rounds, reps: `${circuit.work}s`, durationSec: circuit.work, restSec: circuit.circuit.restBetweenExercisesSec, supersetGroup: undefined, tempo: undefined, rir: undefined, suggestedWeightKg: x.weight, notes: [exerciseMeta(x.ex).unilateral ? 'Swap sides halfway.' : 'Keep a pace you can hold for the whole interval.', x.surface ?? ''].filter(Boolean).join(' ') }))
    : picks.map((x) => toPlanned(x, p));
  const base = { split: focus, exercises: exercises.map((e) => JSON.parse(JSON.stringify(e)) as PlannedExercise), ...(circuit ? { kind: 'circuit' as const, circuit: circuit.circuit } : {}) };
  const estimate = estimateSession(base, byId, { durationMin: p.durationMin, level: p.level, gym: p.environment === 'gym' });
  const limitations = [...limits];
  const checks = validateSession(base, p, byId, h, { shortReason: built.short, limitations });
  const joints = [...new Set([...p.limits.joints, ...h.painJoints])].map((j) => j.replace('_', ' '));
  const highlights = [
    `${p.level}: ${LEVEL_RULES[p.level].describe}.`, `${p.goal}: ${GOAL_TEXT[p.goal]}`,
    env.ease, env.tired, joints.length ? `Movements that load your ${list(joints)} heavily are left out.` : null, p.lowImpact ? `No jumping${p.age !== null && p.age >= 60 && !p.limits.noImpact ? ', which is the default from age 60' : ''}.` : null,
    'trimmed' in built && built.trimmed ? `Rests are shorter than usual so the main movements fit into ${p.durationMin} minutes. A longer session would suit ${low(p.goal)} better.` : null,
    circuit?.stepped ? 'You completed several circuits recently, so each interval is 5 seconds longer.' : null, built.short,
    ...picks.filter((x) => x.advice && x.advice.kind !== 'same').map((x) => `${x.advice!.kind === 'harder' ? 'Moved up to' : 'Stepped back to'} ${x.ex.name}.`),
  ].filter((x): x is string => !!x);
  const muscles = focus === 'Custom' ? list(p.targetMuscles) : TITLES[focus] ?? focus;
  return {
    title: `${muscles} · ${p.goal}`.slice(0, 120), goal: p.goal, experience: p.level, location: p.environment === 'gym' ? 'Gym' : 'Home', durationMin: Math.max(5, estimate.totalMin), scheduledDays: days, source: 'custom', ...base,
    generation: {
      version: 1, input: { environment: p.environment, equipment: p.equipment, surfaces: p.surfaces, level: p.level, goal: p.goal, focus: p.focus, targetMuscles: p.targetMuscles, durationMin: p.durationMin, daysPerWeek: p.daysPerWeek, lowImpact: p.lowImpact },
      summary: `A ${estimate.totalMin}-minute ${low(focus === 'Custom' ? list(p.targetMuscles) : focus)} ${circuit ? 'circuit' : 'session'} ${PLACE[p.environment]}, built for ${/^[AI]/.test(p.level) ? 'an' : 'a'} ${low(p.level)} whose goal is ${low(p.goal)}.`,
      highlights, limitations, warmup: warmup(picks, p), cooldown: cooldown(picks), estimate, progression: progressionText(p, picks), checks,
    },
  };
}

// ---------- week ----------
const SPREAD: Record<number, number[]> = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };
/** Picks up to `max` of the chosen days with at least one day between them, because the same muscles are trained each time. */
function apart(days: string[], max: number): string[] {
  const out: number[] = [];
  for (const d of days.map((x) => WEEKDAYS.indexOf(x))) if (out.length < max && out.every((o) => Math.min(Math.abs(o - d), 7 - Math.abs(o - d)) >= 2)) out.push(d);
  return out.map((i) => WEEKDAYS[i]);
}
function schedule(p: GeneratorParams): { parts: Array<{ focus: Focus; days: string[] }>; notes: string[] } {
  const days = p.days.length ? p.days : SPREAD[p.daysPerWeek].map((i) => WEEKDAYS[i]), notes: string[] = [];
  const parts: Focus[] = p.focus === 'Push/Pull/Legs' ? ['Push', 'Pull', 'Legs'] : p.focus === 'Upper/Lower' ? ['Upper Body', 'Lower Body'] : [p.focus];
  if (parts.length > 1) {
    if (days.length < parts.length) notes.push(`${p.focus} needs at least ${parts.length} training days a week. With ${days.length}, Full Body trains each muscle more often.`);
    if (days.length % parts.length && days.length > parts.length) notes.push(`With ${days.length} days, some sessions repeat within the week. Swap them round each week so every muscle gets equal work.`);
    return { parts: parts.map((focus, i) => ({ focus, days: days.filter((_, j) => j % parts.length === i) })), notes };
  }
  const max = p.focus === 'Full Body' ? 3 : 2, use = apart(days, max);
  if (use.length < days.length) notes.push(p.focus === 'Full Body' ? `Scheduled on ${list(use)}: the same muscles need about a day of rest in between. To train ${days.length} days a week, choose Upper/Lower or Push/Pull/Legs.` : `Scheduled on ${list(use)}. Add sessions for your other muscles on the remaining days.`);
  return { parts: [{ focus: p.focus, days: use }], notes };
}

const MAX_TRIES = 10;
export function generateWorkouts(p: GeneratorParams, catalog: Exercise[], h: HistoryContext, opts: { prefer?: string[] } = {}): GenerationResult {
  const env = prepare(p, catalog, h, opts.prefer), week = schedule(p), used = new Set<string>();
  const sessions = week.parts.map(({ focus, days }) => {
    let last: SessionDraft | null = null;
    for (let i = 0; i < MAX_TRIES; i++) {
      last = assemble(focus, env, i === 0 ? p.seed : p.seed * 31 + i * 7919, days, i < 5 ? used : new Set());
      if (last.generation.checks.every((c) => c.ok || !c.essential)) { last.exercises.forEach((e) => used.add(e.exerciseId)); return last; }
    }
    const failed = last!.generation.checks.filter((c) => !c.ok && c.essential);
    throw new GeneratorError(`We could not build a workout that meets every requirement. ${failed.map((c) => c.detail).join(' ')}`, 'focus', ['Try a longer session', 'Choose Full Body', 'Check your equipment and limitations']);
  });
  const notes = [...week.notes];
  const resting = [...new Set(sessions.flatMap((s) => s.exercises.map((e) => env.byId.get(e.exerciseId)?.muscleGroup)))].filter((g): g is MuscleGroup => !!g && needsRest(h, g) === 'trained');
  if (sessions.length === 1 && resting.length >= 2) notes.push(`You trained ${low(list(resting))} hard in the last day. Resting them today, or training something else, would work better.`);
  const heavyWeek = [...setsPerMuscle(sessions.flatMap((s) => s.exercises), env.byId)].filter(([g]) => (h.load.get(g)?.week ?? 0) >= 20).map(([g]) => low(g));
  if (heavyWeek.length) notes.push(`Your ${list(heavyWeek)} already had 20 or more hard sets in the last 7 days.`);
  return { sessions, notes };
}

export interface SwapOption { exercise: PlannedExercise; name: string; equipment: string; reason: string }
/** Replacements for one exercise in a session, under the same rules. Sets stay as they are, so the session length barely changes. */
export function swapOptions(p: GeneratorParams, catalog: Exercise[], h: HistoryContext, session: Array<Pick<PlannedExercise, 'exerciseId' | 'sets' | 'role' | 'supersetGroup' | 'durationSec' | 'restSec'>>, replaceId: string, limit = 6): SwapOption[] {
  const env = prepare(p, catalog, h), cur = env.byId.get(replaceId), row = session.find((s) => s.exerciseId === replaceId);
  if (!cur || !row) throw new GeneratorError('That exercise is not in this workout.', 'replaceId');
  const m = exerciseMeta(cur), inUse = new Set(session.map((s) => s.exerciseId)), role: Role = ROLE_ORDER.includes(row.role as Role) ? (row.role as Role) : cur.exerciseType === 'Compound' ? 'secondary' : 'accessory';
  const slot: Slot = { role, patterns: m.pattern ? [m.pattern] : [], label: `replacement for ${cur.name}` };
  const shares = (e: Exercise) => (e.muscles?.primary ?? []).some((x) => cur.muscles?.primary.includes(x));
  return env.pool.filter((e) => !inUse.has(e.id) && (exerciseMeta(e).pattern === m.pattern || ((e.muscleGroup === cur.muscleGroup || shares(e)) && e.exerciseType === cur.exerciseType && !exerciseMeta(e).conditioning)))
    .filter((e) => role !== 'power' || exerciseMeta(e).explosive)
    .map((e) => ({ e, v: score(e, slot, env, 0) + (exerciseMeta(e).pattern === m.pattern ? 4 : 0) + (e.muscleGroup === cur.muscleGroup ? 2 : 0) })).sort((a, b) => b.v - a.v || a.e.id.localeCompare(b.e.id)).slice(0, limit)
    .map(({ e }) => {
      const x = build(e, slot, env);
      x.sets = row.sets;
      const planned = toPlanned(x, p), t = exerciseMeta(e).tier - m.tier, same = exerciseMeta(e).pattern === m.pattern;
      return {
        name: e.name, equipment: e.equipment, reason: `${same ? 'Same movement' : 'Same muscle, different movement'}${t > 0 ? ', harder' : t < 0 ? ', easier' : ''}`,
        exercise: { ...planned, ...(row.supersetGroup ? { supersetGroup: row.supersetGroup } : {}), ...(row.durationSec ? { durationSec: row.durationSec, reps: `${row.durationSec}s`, restSec: row.restSec, rir: undefined, tempo: undefined, notes: exerciseMeta(e).unilateral ? 'Swap sides halfway.' : 'Keep a pace you can hold for the whole interval.' } : {}) },
      };
    });
}

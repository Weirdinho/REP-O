/** Independent quality check. It re-reads the finished session against what was asked instead of trusting how the session was built. */
import type { Exercise, MuscleGroup, PlannedExercise, WorkoutPlan } from '../../types/repwise.ts';
import { exerciseMeta, levelRank, usableSetup } from './metadata.ts';
import { needsRest, type HistoryContext } from './history.ts';
import { cooldownMinutes, INTERVALS, LEVEL_RULES, mainSeconds, warmupMinutes } from './programming.ts';
import type { GeneratorParams } from './params.ts';

export interface QualityCheck { id: string; label: string; ok: boolean; essential: boolean; detail: string }
type Session = Pick<WorkoutPlan, 'exercises' | 'split' | 'kind' | 'circuit'>;

export interface SessionEstimate { warmupMin: number; mainMin: number; cooldownMin: number; totalMin: number }
export function estimateSession(s: Session, catalog: Map<string, Exercise>, o: { durationMin: number; level: GeneratorParams['level']; gym: boolean }): SessionEstimate {
  const warmupMin = warmupMinutes(o.durationMin, o.level), cooldownMin = cooldownMinutes(o.durationMin);
  let sec: number;
  if (s.kind === 'circuit' && s.circuit) {
    const n = s.exercises.length, work = s.exercises.reduce((a, e) => a + (e.durationSec ?? 30), 0);
    sec = s.circuit.rounds * (work + (n - 1) * s.circuit.restBetweenExercisesSec) + (s.circuit.rounds - 1) * s.circuit.restBetweenRoundsSec + 30;
  } else {
    sec = mainSeconds(s.exercises.map((e, i) => { const x = catalog.get(e.exerciseId); return { ...e, loadable: x ? exerciseMeta(x).loadable : false, heavy: i < 2 && !!x && isHeavy(x) }; }), o.gym);
  }
  const mainMin = Math.round(sec / 60);
  return { warmupMin, mainMin, cooldownMin, totalMin: warmupMin + mainMin + cooldownMin };
}
/** Lifts that need lighter warm-up sets before the first working set. */
export const isHeavy = (x: Exercise): boolean => x.exerciseType === 'Compound' && /barbell|smith|leg press|trap bar/i.test(x.equipment + x.name);

const GROUPS: Record<'push' | 'pull' | 'legs' | 'core', string[]> = {
  push: ['Horizontal push', 'Vertical push', 'Chest fly', 'Elbow extension'], pull: ['Horizontal pull', 'Vertical pull', 'Upper back floor work', 'Elbow curl'],
  legs: ['Squat', 'Lunge and step', 'Hip hinge', 'Hip thrust', 'Knee extension', 'Knee curl', 'Hip side to side', 'Glute kickback', 'Calf raise', 'Jump'], core: ['Core brace', 'Core curl', 'Core twist and side bend'],
};
export const patternGroup = (p: string | null): keyof typeof GROUPS | 'other' => (Object.keys(GROUPS) as Array<keyof typeof GROUPS>).find((g) => p && GROUPS[g].includes(p)) ?? 'other';
/** Sets per main muscle in this session. */
export function setsPerMuscle(items: PlannedExercise[], catalog: Map<string, Exercise>): Map<MuscleGroup, number> {
  const out = new Map<MuscleGroup, number>();
  for (const e of items) { const g = catalog.get(e.exerciseId)?.muscleGroup; if (g) out.set(g, (out.get(g) ?? 0) + e.sets); }
  return out;
}

/** Hard rules one exercise must meet. Shared with the save route, which re-checks what the app sends. */
export function exerciseProblem(ex: Exercise | undefined, p: Pick<GeneratorParams, 'environment' | 'owned' | 'surfaces' | 'level' | 'limits' | 'lowImpact' | 'avoid'>, painJoints: HistoryContext['painJoints'] = []): string | null {
  if (!ex) return 'is not in the exercise library';
  const m = exerciseMeta(ex);
  if (!usableSetup(ex, p.environment, p.owned, p.surfaces)) return p.environment === 'home_none' ? 'needs equipment' : 'needs equipment you did not select';
  if (m.rank > levelRank(p.level) || m.tier > LEVEL_RULES[p.level].maxTier) return `is too advanced for a ${p.level.toLowerCase()}`;
  const joint = [...p.limits.joints, ...painJoints].find((j) => m.stress(j) === 2);
  if (joint) return `puts a lot of stress on your ${joint.replace('_', ' ')}`;
  if (p.lowImpact && m.impact) return 'involves jumping';
  if (p.avoid.has(ex.id)) return 'is on your list of exercises to avoid';
  return null;
}

export function validateSession(s: Session, p: GeneratorParams, catalog: Map<string, Exercise>, h: HistoryContext, notes: { shortReason?: string | null; limitations: string[] }): QualityCheck[] {
  const out: QualityCheck[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string, essential = true) => out.push({ id, label, ok, essential, detail });
  // A gap is only acceptable when nothing in the library could fill it for this person.
  const could = [...catalog.values()].filter((x) => !exerciseProblem(x, p, h.painJoints) && (p.pro || !x.isPro) && !exerciseMeta(x).conditioning);
  const canTrain = (g: string) => could.some((x) => patternGroup(exerciseMeta(x).pattern) === g && x.exerciseType === (g === 'pull' ? x.exerciseType : 'Compound'));
  const xs = s.exercises.map((e) => ({ e, x: catalog.get(e.exerciseId) }));
  const metas = xs.flatMap(({ e, x }) => (x ? [{ e, x, m: exerciseMeta(x) }] : []));
  const bad = xs.map(({ e, x }) => { const why = exerciseProblem(x, p, h.painJoints); return why ? { name: e.exerciseName, why } : null; }).filter((b): b is { name: string; why: string } => b !== null);
  const list = (re: RegExp) => bad.filter((b) => re.test(b.why)).map((b) => `${b.name} ${b.why}`).join('; ');
  const place = p.environment === 'home_none' ? 'home with no equipment' : p.environment === 'home_equipment' ? 'home with your equipment' : 'the gym';
  const equip = list(/equipment|library/);
  add('equipment', 'Fits where you train', !equip, equip || `Every exercise works at ${place}.`);
  const level = list(/advanced/), main = metas.filter(({ x, m }) => !m.loadable && x.exerciseType === 'Compound' && !m.conditioning);
  const tooEasy = s.kind !== 'circuit' && main.length > 0 && !metas.some(({ m }) => m.loadable) && !main.some(({ m }) => m.tier >= LEVEL_RULES[p.level].minMainTier) && could.some((x) => !exerciseMeta(x).loadable && x.exerciseType === 'Compound' && exerciseMeta(x).tier >= LEVEL_RULES[p.level].minMainTier && main.some(({ m }) => m.pattern === exerciseMeta(x).pattern));
  add('level', 'Fits your level', !level && !tooEasy, level || (tooEasy ? 'None of the main movements is challenging enough for this level.' : `Nothing is above ${p.level.toLowerCase()} level.`));
  const limit = list(/stress|jumping|avoid/);
  add('limitations', 'Respects your limitations', !limit, limit || (p.limits.joints.length || h.painJoints.length || p.lowImpact || p.avoid.size ? 'Movements that conflict with your limits were left out.' : 'No limitations are recorded in your profile.'));
  const dupes = s.exercises.length - new Set(s.exercises.map((e) => e.exerciseId)).size;
  add('repeats', 'No repeated exercises', dupes === 0, dupes ? `${dupes} exercise is repeated.` : 'Each exercise appears once.');
  const perPattern = new Map<string, number>();
  for (const { m } of metas) if (m.pattern) perPattern.set(m.pattern, (perPattern.get(m.pattern) ?? 0) + 1);
  const cap = p.focus === 'Custom' || s.kind === 'circuit' ? 5 : s.split === 'Push' || s.split === 'Pull' ? 3 : 2;
  const crowded = [...perPattern].find(([k, n]) => n > (k === 'Conditioning' ? 4 : cap));
  const groups = { push: 0, pull: 0, legs: 0, core: 0, other: 0 };
  for (const { e, m } of metas) groups[patternGroup(m.pattern)] += e.sets;
  let balance = crowded ? `${crowded[1]} exercises use the same movement (${crowded[0].toLowerCase()}).` : '';
  if (!balance && s.split === 'Full Body') {
    const missing = (['push', 'pull', 'legs'] as const).filter((g) => !groups[g] && canTrain(g));
    if (missing.length) balance = `Nothing trains ${missing.join(' or ')}.`;
  }
  if (!balance && (s.split === 'Full Body' || s.split === 'Upper Body') && groups.push && groups.pull && (groups.push / groups.pull > 2.5 || groups.pull / groups.push > 2.5)) balance = 'Pushing and pulling sets are far apart.';
  if (!balance && (s.split === 'Lower Body' || s.split === 'Legs') && groups.legs === 0) balance = 'Nothing trains your legs.';
  if (!balance && s.split === 'Push' && groups.push === 0) balance = 'Nothing trains a push.';
  if (!balance && s.split === 'Pull' && groups.pull === 0) balance = 'Nothing trains your back.';
  if (!balance && p.focus === 'Custom') { const missing = p.targetMuscles.filter((g) => !metas.some(({ x }) => x.muscleGroup === g || x.secondaryMuscles.includes(g))); if (missing.length && !notes.limitations.length) balance = `Nothing trains ${missing.join(' or ')}.`; }
  add('balance', 'Balanced movements', !balance, balance || `Working sets: ${groups.push} push, ${groups.pull} pull, ${groups.legs} legs, ${groups.core} core.`);
  const rules = LEVEL_RULES[p.level], total = s.exercises.reduce((a, e) => a + e.sets, 0), top = [...setsPerMuscle(s.exercises, catalog)].filter(([g]) => g !== 'Full Body').sort((a, b) => b[1] - a[1])[0];
  const volumeOk = s.kind === 'circuit' ? (s.circuit?.rounds ?? 0) <= INTERVALS[p.level].rounds[1] : total <= rules.sessionSets && (!top || top[1] <= rules.muscleSets);
  add('volume', 'Sensible volume', volumeOk, s.kind === 'circuit' ? `${s.circuit?.rounds} rounds of ${s.exercises.length} stations.` : `${total} working sets${top ? `, at most ${top[1]} for one muscle (${top[0].toLowerCase()})` : ''}.`);
  const est = estimateSession(s, catalog, { durationMin: p.durationMin, level: p.level, gym: p.environment === 'gym' });
  const over = est.totalMin > p.durationMin + 1, under = est.totalMin < p.durationMin * 0.75 && !notes.shortReason;
  add('duration', 'Realistic length', !over && !under, `About ${est.totalMin} of the ${p.durationMin} minutes you chose, including warm-up, rests and cooldown.`);
  const reps = metas.filter(({ x, m, e }) => m.loadable && !/band/i.test(x.equipment) && x.exerciseType === 'Compound' && /^\d/.test(e.reps)).map(({ e }) => Number(e.reps.match(/\d+/)![0]));
  const goalOk = p.goal === 'Endurance' ? s.kind === 'circuit' : s.kind !== 'circuit' && (p.goal !== 'Strength' || !reps.length || Math.min(...reps) <= 8) && (p.goal !== 'Fat loss' || p.focus === 'Custom' || p.durationMin < 30 || metas.some(({ m }) => m.conditioning) || notes.limitations.length > 0);
  add('goal', 'Matches your goal', goalOk, goalOk ? `Built as ${p.goal === 'Endurance' ? 'timed intervals' : 'sets, reps and rests'} for ${p.goal.toLowerCase()}.` : `The structure does not suit ${p.goal.toLowerCase()}.`);
  const clash = [...new Set(metas.map(({ x }) => x.muscleGroup))].filter((g) => needsRest(h, g));
  add('history', 'Considers recent training', true, h.sessions.length === 0 ? 'No workouts logged yet, so nothing to adjust for.' : clash.length ? `${clash.join(', ')} ${clash.length === 1 ? 'was' : 'were'} trained very recently or sore, so ${clash.length === 1 ? 'its' : 'their'} sets are reduced.` : 'No muscle here was trained hard in the last day.', false);
  return out;
}

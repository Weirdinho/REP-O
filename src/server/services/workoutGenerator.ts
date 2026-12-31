/** Loads one person's logs and runs the shared workout generator. The app sends choices; every rule is applied here. */
import { exerciseMuscleNote, resolveExerciseMuscles } from '../../data/anatomy/resolve.ts';
import type { Exercise, User } from '../../types/repwise.ts';
import { buildHistory, exerciseProblem, generateWorkouts, GeneratorError, resolveParams, swapOptions, type GenerationResult, type GeneratorInput, type GeneratorParams, type HistoryContext } from '../../utils/workoutGen/index.ts';
import { ExercisePrefsModel, RecoveryLogModel, WorkoutFeedbackModel } from '../models/index.ts';
import { listExercises, listRecentSessions } from '../repository.ts';
import { HttpError } from '../utils/http.ts';
import { localToday, toCheckIn, TRAINING_HISTORY_DAYS } from './adaptiveTraining.ts';

const isPro = (u: User) => u.planTier === 'pro';
/** Generator errors are choices the person can change, so they become a clear 4xx with the field and what to try. */
export function asHttp(err: unknown): never {
  if (err instanceof GeneratorError) throw new HttpError(422, err.message, { ...(err.field ? { field: err.field } : {}), suggestions: err.suggestions });
  throw err;
}
const plain = (input: unknown): GeneratorInput => (input && typeof input === 'object' && !Array.isArray(input) ? (input as GeneratorInput) : {});

/** The library with its one-line "what this trains" explanation, which the app already has and the reasons use. Built once per library version. */
const noted = new WeakMap<Exercise, Exercise>();
function withNote(e: Exercise): Exercise {
  const hit = noted.get(e);
  if (hit) return hit;
  const { primary, secondary, stabilisers, basis } = resolveExerciseMuscles(e), note = exerciseMuscleNote(e.id);
  const out = { ...e, anatomy: { primary, secondary, stabilisers, basis, ...(note ? { note } : {}) } };
  noted.set(e, out);
  return out;
}

export async function loadGenerator(user: User, input: unknown): Promise<{ p: GeneratorParams; h: HistoryContext; catalog: Awaited<ReturnType<typeof listExercises>> }> {
  const today = await localToday(user.id);
  const [catalog, sessions, prefs, log, feedback] = await Promise.all([
    listExercises().then((xs) => xs.map(withNote)), listRecentSessions(user.id, TRAINING_HISTORY_DAYS, 600), ExercisePrefsModel.findById(user.id).select('favorites').lean<{ favorites?: string[] }>(),
    RecoveryLogModel.findOne({ userId: user.id, date: today }).lean(),
    WorkoutFeedbackModel.find({ userId: user.id, sessionAt: { $gte: new Date(Date.now() - 14 * 86_400_000) } }).select('painAreas').lean<Array<{ painAreas?: string[] }>>(),
  ]);
  try {
    const p = resolveParams(plain(input) as GeneratorInput & Record<string, unknown>, user.profile, { favorites: prefs?.favorites, pro: isPro(user) });
    const h = buildHistory({ sessions, exercises: catalog, today, checkIn: log ? toCheckIn(log) : null, painAreas: [...new Set(feedback.flatMap((f) => f.painAreas ?? []))], unit: user.profile.units?.weight });
    return { p, h, catalog };
  } catch (err) { return asHttp(err); }
}

export async function generateFor(user: User, input: unknown, prefer?: string[]): Promise<GenerationResult> {
  const { p, h, catalog } = await loadGenerator(user, input);
  try { return generateWorkouts(p, catalog, h, { prefer }); } catch (err) { return asHttp(err); }
}
export async function swapFor(user: User, input: unknown, session: unknown, replaceId: string) {
  if (!Array.isArray(session) || !session.length || session.length > 30) throw new HttpError(400, 'Send the exercises in this workout.');
  const rows = session.map((s: any) => ({ exerciseId: String(s?.exerciseId ?? '').slice(0, 120), sets: Math.min(20, Math.max(1, Math.round(Number(s?.sets)) || 3)), role: typeof s?.role === 'string' ? s.role : undefined,
    supersetGroup: Number.isInteger(s?.supersetGroup) ? s.supersetGroup : undefined, durationSec: Number(s?.durationSec) > 0 ? Math.min(3600, Math.round(Number(s.durationSec))) : undefined, restSec: Math.min(900, Math.max(0, Number(s?.restSec) || 0)) }));
  const { p, h, catalog } = await loadGenerator(user, input);
  try { return swapOptions(p, catalog, h, rows, replaceId); } catch (err) { return asHttp(err); }
}

/**
 * Re-checks a generated plan when it is saved. Equipment and level always apply; limitations apply to new plans, so editing an older plan
 * is never blocked by a note added to the profile later.
 */
export async function checkGeneratedPlan(user: User, input: unknown, exerciseIds: string[], isNew: boolean): Promise<GeneratorParams> {
  try {
    const p = resolveParams(plain(input) as GeneratorInput & Record<string, unknown>, user.profile, { pro: isPro(user) });
    const byId = new Map((await listExercises()).map((e) => [e.id, e]));
    const rules = isNew ? p : { ...p, limits: { ...p.limits, joints: [] }, lowImpact: false, avoid: new Set<string>() };
    for (const id of exerciseIds) {
      const why = exerciseProblem(byId.get(id), rules);
      if (why) throw new GeneratorError(`${byId.get(id)?.name ?? 'An exercise'} ${why}, so it does not fit this workout. Replace it and save again.`, 'exercises');
    }
    return p;
  } catch (err) { return asHttp(err); }
}

/** Editing a generated draft on the web and in the app: swap, remove, change numbers, save. */
import type { Exercise, PlannedExercise, User, WorkoutPlan, WorkoutSession } from '../../types/repwise.ts';
import { generateWorkouts, type GenerationResult, type SessionDraft } from './generate.ts';
import { buildHistory } from './history.ts';
import { resolveParams, type GeneratorInput } from './params.ts';
import { equipLabel, usableSetup, ownedItems, type Surface } from './metadata.ts';
import { estimateSession } from './validate.ts';

/** Any change to the exercises updates the time shown, so the estimate always matches what is on screen. */
export function withExercises(draft: SessionDraft, exercises: PlannedExercise[], catalog: Exercise[]): SessionDraft {
  const { level, environment, durationMin } = draft.generation.input;
  const estimate = estimateSession({ ...draft, exercises }, new Map(catalog.map((e) => [e.id, e])), { durationMin, level, gym: environment === 'gym' });
  return { ...draft, exercises, durationMin: Math.max(5, estimate.totalMin), generation: { ...draft.generation, estimate } };
}
export const replaceExercise = (draft: SessionDraft, oldId: string, next: PlannedExercise, catalog: Exercise[]): SessionDraft => withExercises(draft, draft.exercises.map((e) => (e.exerciseId === oldId ? next : e)), catalog);
/** What the save endpoints expect. */
export const draftBody = (d: SessionDraft): Omit<WorkoutPlan, 'id' | 'createdAt'> => ({ ...d, generation: { ...d.generation, checks: [] } });

/** "Dumbbells" or "No equipment · sturdy chair": what this person needs for the exercise, not the library's gym wording. */
export function needsText(ex: Exercise | undefined, input: SessionDraft['generation']['input']): string {
  if (!ex) return '';
  if (input.environment === 'gym') return ex.equipment;
  const s = usableSetup(ex, input.environment, ownedItems(input.equipment), input.surfaces);
  const items = (s?.items ?? []).filter((i) => i !== 'plates').map(equipLabel), surface: Partial<Record<Surface, string>> = { chair: 'sturdy chair', wall: 'wall', step: 'stair or step', sofa: 'heavy sofa', post: 'door frame' };
  return [items.length ? items.join(' and ') : 'No equipment', s?.surface ? surface[s.surface] : ''].filter(Boolean).join(' · ');
}

/** Offline fallback: the same rules with the workouts stored on this device. The server checks the plan again when it is saved. */
export function generateOffline(input: GeneratorInput, user: User, exercises: Exercise[], sessions: WorkoutSession[], today: string): GenerationResult {
  const p = resolveParams(input as GeneratorInput & Record<string, unknown>, user.profile, { pro: user.planTier === 'pro' });
  const r = generateWorkouts(p, exercises, buildHistory({ sessions, exercises, today, unit: user.profile.units?.weight }));
  return { ...r, notes: ['You are offline, so this uses the workouts saved on this device.', ...r.notes] };
}

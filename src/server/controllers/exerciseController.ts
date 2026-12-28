import type { Response } from 'express';
import { listExercises } from '../repository.ts';
import { HttpError, route } from '../utils/http.ts';
import type { AuthedRequest } from '../auth.ts';
import { ExerciseModel, ExercisePrefsModel } from '../models/index.ts';
import { playableMedia } from '../../utils/exerciseMedia.ts';
import { pruneToKnown, pushRecent, setFavorite } from '../../utils/exercisePrefs.ts';
import { exerciseMuscleNote, resolveExerciseMuscles } from '../../data/anatomy/resolve.ts';

export const getExercises = route(async (_req, res: Response) => {
  const exercises = await listExercises();
  // Fine-muscle targeting (ids only, so the payload stays small). `basis: 'derived'` means a coarser, less specific mapping.
  res.json({
    exercises: exercises.map((e) => {
      const { primary, secondary, stabilisers, basis } = resolveExerciseMuscles(e);
      const note = exerciseMuscleNote(e.id);
      const media = playableMedia(e);
      const { media: _unused, ...rest } = e;
      return { ...rest, ...(media.length ? { media } : {}), anatomy: { primary, secondary, stabilisers, basis, ...(note ? { note } : {}) } };
    }),
  });
});

const exerciseId = (v: unknown): string => {
  const id = typeof v === 'string' ? v.trim() : '';
  if (!id || id.length > 80) throw new HttpError(400, 'Choose an exercise.');
  return id;
};
async function knownIds(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const found = await ExerciseModel.find({ _id: { $in: ids } }).select('_id').lean<Array<{ _id: string }>>();
  return new Set(found.map((d) => String(d._id)));
}

/** Favourites and recently viewed exercises for the signed-in person (ids that no longer exist are left out). */
export const getExercisePrefs = route(async (req: AuthedRequest, res: Response) => {
  const doc = await ExercisePrefsModel.findById(req.authUser!.id).lean<{ favorites?: string[]; recent?: string[] }>();
  const favorites = doc?.favorites ?? [];
  const recent = doc?.recent ?? [];
  const known = await knownIds([...new Set([...favorites, ...recent])]);
  res.json({ favorites: pruneToKnown(favorites, known), recent: pruneToKnown(recent, known) });
});

export const setExerciseFavorite = route(async (req: AuthedRequest, res: Response) => {
  const id = exerciseId(req.params.id);
  const on = req.body?.favorite !== false;
  if (on && !(await knownIds([id])).has(id)) throw new HttpError(404, 'Exercise not found.');
  const userId = req.authUser!.id;
  const doc = await ExercisePrefsModel.findById(userId).lean<{ favorites?: string[] }>();
  const r = setFavorite(doc?.favorites ?? [], id, on);
  if (r.full) throw new HttpError(400, 'You have reached the favourites limit. Remove one to add another.');
  if (r.changed) await ExercisePrefsModel.updateOne({ _id: userId }, { $set: { favorites: r.list, updatedAt: new Date() } }, { upsert: true });
  res.json({ favorites: r.list });
});

export const markExerciseViewed = route(async (req: AuthedRequest, res: Response) => {
  const id = exerciseId(req.body?.id);
  if (!(await knownIds([id])).has(id)) throw new HttpError(404, 'Exercise not found.');
  const userId = req.authUser!.id;
  const doc = await ExercisePrefsModel.findById(userId).lean<{ recent?: string[] }>();
  const recent = pushRecent(doc?.recent ?? [], id);
  await ExercisePrefsModel.updateOne({ _id: userId }, { $set: { recent, updatedAt: new Date() } }, { upsert: true });
  res.json({ recent });
});

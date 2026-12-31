import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import type { Exercise } from '../../types/repwise.ts';
import type { Response } from 'express';
import { listExercises } from '../repository.ts';
import { HttpError, route } from '../utils/http.ts';
import type { AuthedRequest } from '../auth.ts';
import { ExerciseModel, ExercisePrefsModel } from '../models/index.ts';
import { playableMedia } from '../../utils/exerciseMedia.ts';
import { MAX_REST_PREFS, isRestPref, pruneToKnown, pushRecent, setFavorite } from '../../utils/exercisePrefs.ts';
import { exerciseMuscleNote, resolveExerciseMuscles } from '../../data/anatomy/resolve.ts';

interface PackedLibrary { key: object; etag: string; json: Buffer; gzip: Buffer; br: Buffer }
let packed: Promise<PackedLibrary> | null = null;
const gzip = promisify(zlib.gzip), brotli = promisify(zlib.brotliCompress);

/** The response is the same for everyone, so it is built and compressed once per version of the library instead of on every app start. */
async function pack(exercises: Exercise[]): Promise<PackedLibrary> {
  // Fine-muscle targeting (ids only, so the payload stays small). `basis: 'derived'` means a coarser, less specific mapping.
  const json = Buffer.from(JSON.stringify({
    exercises: exercises.map((e) => {
      const { primary, secondary, stabilisers, basis } = resolveExerciseMuscles(e);
      const note = exerciseMuscleNote(e.id);
      const media = playableMedia(e);
      const { media: _unused, ...rest } = e;
      return { ...rest, ...(media.length ? { media } : {}), anatomy: { primary, secondary, stabilisers, basis, ...(note ? { note } : {}) } };
    }),
  }));
  const [gz, br] = await Promise.all([gzip(json, { level: 9 }), brotli(json, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } })]);
  return { key: exercises[0] ?? {}, etag: `W/"lib-${crypto.createHash('sha1').update(json).digest('base64url')}"`, json, gzip: gz, br };
}

export const getExercises = route(async (req, res: Response) => {
  const exercises = await listExercises();
  let p = packed ? await packed.catch(() => null) : null;
  if (!p || p.key !== exercises[0]) {
    const next = pack(exercises);
    packed = next;
    p = await next;
  }
  // "no-cache" lets browsers keep a copy but always ask first; the answer is usually an empty 304.
  res.set({ 'Cache-Control': 'private, no-cache', ETag: p.etag, 'Content-Type': 'application/json; charset=utf-8' });
  res.vary('Accept-Encoding');
  if (req.fresh) return void res.status(304).end();
  const enc = req.acceptsEncodings('br', 'gzip', 'identity');
  if (enc === 'br' || enc === 'gzip') res.set('Content-Encoding', enc);
  res.end(enc === 'br' ? p.br : enc === 'gzip' ? p.gzip : p.json);
});

type RestRow = { id: string; sec: number };
const restMap = (rows: RestRow[] | undefined): Record<string, number> => Object.fromEntries((rows ?? []).map((r) => [r.id, r.sec]));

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
  const doc = await ExercisePrefsModel.findById(req.authUser!.id).lean<{ favorites?: string[]; recent?: string[]; rest?: RestRow[] }>();
  const favorites = doc?.favorites ?? [];
  const recent = doc?.recent ?? [];
  const known = await knownIds([...new Set([...favorites, ...recent])]);
  res.json({ favorites: pruneToKnown(favorites, known), recent: pruneToKnown(recent, known), rest: restMap(doc?.rest) });
});

/** PUT /exercises/:id/rest { restSec } remembers how long this person rests on an exercise; null goes back to the plan's rest. */
export const setExerciseRest = route(async (req: AuthedRequest, res: Response) => {
  const id = exerciseId(req.params.id);
  const sec = req.body?.restSec;
  if (sec !== null && !isRestPref(sec)) throw new HttpError(400, 'Rest must be a whole number of seconds between 10 and 900.');
  if (sec !== null && !(await knownIds([id])).has(id)) throw new HttpError(404, 'Exercise not found.');
  const userId = req.authUser!.id;
  const doc = await ExercisePrefsModel.findById(userId).lean<{ rest?: RestRow[] }>();
  const others = (doc?.rest ?? []).filter((r) => r.id !== id);
  const rest = sec === null ? others : [{ id, sec }, ...others].slice(0, MAX_REST_PREFS);
  await ExercisePrefsModel.updateOne({ _id: userId }, { $set: { rest, updatedAt: new Date() } }, { upsert: true });
  res.json({ rest: restMap(rest) });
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

/**
 * First-run platform data: the exercise catalogue, program templates, Explore videos,
 * one example studio draft set and default pricing. No users, payments or engagement
 * numbers are invented. Safe to run repeatedly and from several instances at once.
 */
import { SEED_EXERCISES } from '../data/exercises.ts';
import homeLibrary from '../data/library/home.ts';
import { DEFAULT_PRICING } from '../data/pricing.ts';
import { SEED_CONTENT_VIDEOS, SEED_PLANS, SEED_STUDIO_PROJECTS } from '../data/seedData.ts';
import {
  ContentProjectModel,
  ContentVideoModel,
  ExerciseModel,
  SettingModel,
  WorkoutPlanModel,
} from './models/index.ts';
import { DEFAULT_TAGLINE } from './repository.ts';

const HOME_IDS = new Set(homeLibrary.map((e) => e.id));

/** Runs `insert` once per database, so records an administrator deletes stay deleted. */
async function once(name: string, insert: () => Promise<unknown>): Promise<void> {
  const key = `seeded:${name}`;
  if (await SettingModel.exists({ _id: key })) return;
  await insert();
  await SettingModel.updateOne({ _id: key }, { $set: { value: new Date().toISOString() } }, { upsert: true });
}

const upsertNew = (docs: Array<Record<string, unknown>>) =>
  docs.map(({ _id, ...doc }) => ({
    updateOne: { filter: { _id: _id as string }, update: { $setOnInsert: doc }, upsert: true },
  }));

export async function seedDatabase(): Promise<void> {
  await once('exercises', () =>
    ExerciseModel.bulkWrite(
      upsertNew(SEED_EXERCISES.map(({ id, ...ex }, i) => ({ ...ex, _id: id, sortOrder: i }))) as any
    )
  );

  // Added after the first release: give "Cossack Squat" its own animation. If an administrator already
  // created an exercise with that name, it keeps its id and gets the authored poses and details.
  await once('exercise-cossack-squat', async () => {
    const cossack = SEED_EXERCISES.find((e) => e.id === 'cossack-squat');
    if (!cossack) return;
    const { id, ...fields } = cossack;
    const existing = await ExerciseModel.findOne({ name: cossack.name }).collation({ locale: 'en', strength: 2 });
    if (existing) {
      await ExerciseModel.updateOne({ _id: existing._id }, { $set: fields });
    } else {
      const last = await ExerciseModel.findOne().sort({ sortOrder: -1 }).lean();
      await ExerciseModel.updateOne(
        { _id: id },
        { $setOnInsert: { ...fields, sortOrder: (last?.sortOrder ?? 0) + 1 } },
        { upsert: true }
      );
    }
  });

  // Squat animations were redrawn as upright front views (torso vertical, hips straight down).
  // Databases seeded earlier get the new poses once, matched by exercise name.
  await once('squat-poses-vertical', async () => {
    const names = ['Barbell Back Squat', 'Dumbbell Goblet Squat', 'Tempo Bodyweight Air Squat', 'Cossack Squat'];
    for (const ex of SEED_EXERCISES.filter((e) => names.includes(e.name))) {
      await ExerciseModel.updateOne({ name: ex.name }, { $set: { poses: ex.poses } }).collation({
        locale: 'en',
        strength: 2,
      });
    }
  });

  // Deadlift animations were redrawn as front views (facing the viewer). Existing databases get them once.
  await once('deadlift-poses-front', async () => {
    const names = ['Barbell Romanian Deadlift', 'Conventional Barbell Deadlift'];
    for (const ex of SEED_EXERCISES.filter((e) => names.includes(e.name))) {
      await ExerciseModel.updateOne({ name: ex.name }, { $set: { poses: ex.poses } }).collation({
        locale: 'en',
        strength: 2,
      });
    }
  });

  // Every exercise now has a Front view (poses) and a Side view (sidePoses). Existing databases get them once.
  await once('exercise-views-v1', async () => {
    for (const ex of SEED_EXERCISES) {
      await ExerciseModel.updateOne(
        { name: ex.name },
        { $set: { poses: ex.poses, sidePoses: ex.sidePoses ?? [] } },
      ).collation({ locale: 'en', strength: 2 });
    }
  });

  // Per-exercise primary/secondary muscles drive the anatomy highlighting.
  await once('exercise-muscles-v1', async () => {
    for (const ex of SEED_EXERCISES) {
      if (!ex.muscles) continue;
      await ExerciseModel.updateOne({ name: ex.name }, { $set: { muscles: ex.muscles } }).collation({
        locale: 'en',
        strength: 2,
      });
    }
  });

  // Exercise library expansion: add every new library exercise (matched by name so administrator-created
  // exercises, user workouts and saved routines are never touched) and give the originals a movement category.
  await once('exercise-library-v1', async () => {
    const have = new Set((await ExerciseModel.find({}, { name: 1 }).lean()).map((e: any) => String(e.name).toLowerCase()));
    const last = await ExerciseModel.findOne().sort({ sortOrder: -1 }).lean();
    let order = (last?.sortOrder ?? 0) + 1;
    const fresh = SEED_EXERCISES.filter((e) => !have.has(e.name.toLowerCase()));
    if (fresh.length) {
      await ExerciseModel.bulkWrite(
        upsertNew(fresh.map(({ id, ...ex }) => ({ ...ex, _id: id, sortOrder: order++ }))) as any,
      );
    }
    for (const ex of SEED_EXERCISES) {
      if (!ex.category || have.has(ex.name.toLowerCase()) === false) continue;
      await ExerciseModel.updateOne({ name: ex.name, category: { $exists: false } }, { $set: { category: ex.category } }).collation({
        locale: 'en',
        strength: 2,
      });
    }
  });

  // Home training exercises for the workout generator. Only adds what is missing, matched by name.
  await once('exercise-library-v2-home', async () => {
    const have = new Set((await ExerciseModel.find({}, { name: 1 }).lean()).map((e: any) => String(e.name).toLowerCase()));
    const fresh = SEED_EXERCISES.filter((e) => HOME_IDS.has(e.id) && !have.has(e.name.toLowerCase()));
    if (!fresh.length) return;
    const last = await ExerciseModel.findOne().sort({ sortOrder: -1 }).lean();
    let order = (last?.sortOrder ?? 0) + 1;
    await ExerciseModel.bulkWrite(upsertNew(fresh.map(({ id, ...ex }) => ({ ...ex, _id: id, sortOrder: order++ }))) as any);
  });

  // Every exercise is free. Databases from before January 2027 marked two of them (deadlift, overhead triceps extension) as Pro.
  await once('exercises-free-for-everyone', () => ExerciseModel.collection.updateMany({ isPro: { $exists: true } }, { $unset: { isPro: '' } }));

  await once('templates', () =>
    WorkoutPlanModel.bulkWrite(
      upsertNew(
        SEED_PLANS.map(({ id, userId, createdAt, ...plan }) => ({
          ...plan,
          _id: `template-${id}`,
          isTemplate: true,
          createdAt: new Date(createdAt),
        }))
      ) as any
    )
  );

  await once('videos', () =>
    ContentVideoModel.bulkWrite(
      upsertNew(
        SEED_CONTENT_VIDEOS.map(({ id, views, likes, completionRate, appConversions, publishedAt, ...video }) => ({
          ...video,
          _id: id,
          publishedAt: new Date(publishedAt),
          ...(id === 'vid-squat-depth' ? { projectId: 'proj-squat-blueprint' } : {}),
        }))
      ) as any
    )
  );

  // The squat project is the source of the squat video, so their content must match
  // or publishing the project again would rewrite the video in the feed.
  const squat = SEED_CONTENT_VIDEOS.find((v) => v.id === 'vid-squat-depth')!;
  await once('projects', () =>
    ContentProjectModel.bulkWrite(
      upsertNew(
        SEED_STUDIO_PROJECTS.map(({ id, analytics, createdAt, updatedAt, ...project }) => ({
          ...project,
          ...(id === 'proj-squat-blueprint'
            ? { title: squat.title, objective: squat.description, category: squat.category, scenes: squat.scenes }
            : {}),
          _id: id,
        }))
      ) as any
    )
  );

  await SettingModel.updateOne(
    { _id: 'pricing_config' },
    { $setOnInsert: { value: DEFAULT_PRICING } },
    { upsert: true }
  );
  await SettingModel.updateOne(
    { _id: 'brand_tagline' },
    { $setOnInsert: { value: DEFAULT_TAGLINE } },
    { upsert: true }
  );
}

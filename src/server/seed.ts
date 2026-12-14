/**
 * First-run platform data: the exercise catalogue, program templates, Explore videos,
 * one example studio draft set and default pricing. No users, payments or engagement
 * numbers are invented. Safe to run repeatedly and from several instances at once.
 */
import { SEED_EXERCISES } from '../data/exercises.ts';
import { DEFAULT_PRICING, SEED_CONTENT_VIDEOS, SEED_PLANS, SEED_STUDIO_PROJECTS } from '../data/seedData.ts';
import {
  ContentProjectModel,
  ContentVideoModel,
  ExerciseModel,
  SettingModel,
  WorkoutPlanModel,
} from './models/index.ts';
import { DEFAULT_TAGLINE } from './repository.ts';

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

import crypto from 'node:crypto';
import mongoose from 'mongoose';

export const MUSCLE_GROUPS = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Forearms',
  'Abs & Core',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Full Body',
] as const;
export const EXPERIENCE_LEVELS = ['Beginner', 'Intermediate', 'Advanced'] as const;
export const FITNESS_GOALS = ['Muscle building', 'Fat loss', 'Strength', 'Endurance', 'General fitness', 'Athletic performance'] as const;
export const LOCATIONS = ['Gym', 'Home', 'Both'] as const;
export const SPLITS = [
  'Push/Pull/Legs',
  'Upper/Lower',
  'Full Body',
  'Bro Split',
  'Strength Program',
  'Home Bodyweight',
  'Upper Body',
  'Lower Body',
  'Push',
  'Pull',
  'Legs',
  'Custom',
] as const;
export const CONTENT_CATEGORIES = [
  'Exercise tutorials',
  'Gym mistakes',
  'Muscle-building tips',
  'Home workouts',
  'Beginner guides',
  'Training techniques',
  'Workout challenges',
] as const;

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(8).toString('hex')}`;
}

export const idField = (prefix: string) => ({ type: String, default: () => newId(prefix) });

/** Sample-athlete records carry an expiry and are removed automatically by a TTL index. */
export const expiresAtField = { type: Date, expires: 0 };

/** Converts a stored document into the plain shape the frontend types expect. */
export function toPlain<T>(doc: unknown): T {
  const source = doc as { toObject?: (o: object) => Record<string, unknown> } & Record<string, unknown>;
  const raw = typeof source.toObject === 'function' ? source.toObject({ depopulate: true }) : { ...source };
  const { _id, __v, expiresAt, isTemplate, ...rest } = raw as Record<string, unknown>;
  return { id: String(_id), ...rest } as T;
}

export const subSchema = (definition: Record<string, unknown>) =>
  new mongoose.Schema(definition as mongoose.SchemaDefinition, { _id: false });

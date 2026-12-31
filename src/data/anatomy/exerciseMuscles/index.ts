import type { ExerciseMuscleMap } from '../muscles.ts';
import { UPPER_MUSCLES, UPPER_MUSCLE_NOTES } from './upper.ts';
import { BACKCORE_MUSCLES, BACKCORE_MUSCLE_NOTES } from './backcore.ts';
import { LEG_MUSCLES, LEG_MUSCLE_NOTES } from './legs.ts';
import { EXTRA_MUSCLES, EXTRA_MUSCLE_NOTES } from './extras.ts';
import { HOME_MUSCLES, HOME_MUSCLE_NOTES } from './home.ts';

/** Curated, exercise-specific fine-muscle targeting, keyed by exercise id. */
export type CuratedEntry = Omit<ExerciseMuscleMap, 'basis'>;
export const CURATED: Record<string, CuratedEntry> = { ...UPPER_MUSCLES, ...BACKCORE_MUSCLES, ...LEG_MUSCLES, ...EXTRA_MUSCLES, ...HOME_MUSCLES };

/** One plain-English sentence per exercise explaining the targeting (qualitative, no activation numbers). */
export const CURATED_NOTES: Record<string, string> = { ...UPPER_MUSCLE_NOTES, ...BACKCORE_MUSCLE_NOTES, ...LEG_MUSCLE_NOTES, ...EXTRA_MUSCLE_NOTES, ...HOME_MUSCLE_NOTES };

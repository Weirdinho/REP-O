import type { Exercise } from '../../types/repwise.ts';
import { toExercise, type LibraryExercise } from './builder.ts';
import chest from './chest.ts';
import back from './back.ts';
import shoulders from './shoulders.ts';
import arms from './arms.ts';
import quads from './quads.ts';
import posterior from './posterior.ts';
import core from './core.ts';
import extras from './extras.ts';
import home from './home.ts';

const REGIONS: LibraryExercise[][] = [chest, back, shoulders, arms, quads, posterior, core, extras, home];

/**
 * Merge the authored region files into Exercise records, dropping anything that collides with `existing`
 * (same id or same name, case-insensitive) or with an earlier library entry, and removing `related` ids
 * that don't resolve. Returns the clean list plus a list of problems for tests/logging.
 */
export function buildLibrary(existing: Exercise[]): { exercises: Exercise[]; skipped: string[] } {
  const ids = new Set(existing.map((e) => e.id));
  const names = new Set(existing.map((e) => e.name.toLowerCase()));
  const kept: LibraryExercise[] = [];
  const skipped: string[] = [];
  for (const l of REGIONS.flat()) {
    if (ids.has(l.id) || names.has(l.name.toLowerCase())) {
      skipped.push(l.id);
      continue;
    }
    ids.add(l.id);
    names.add(l.name.toLowerCase());
    kept.push(l);
  }
  const exercises = kept.map((l) => toExercise({ ...l, related: Array.from(new Set(l.related)).filter((r) => ids.has(r) && r !== l.id) }));
  return { exercises, skipped };
}

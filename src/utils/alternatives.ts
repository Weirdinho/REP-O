import type { Exercise } from '../types/repwise.ts';
import { equipmentTags } from './exerciseFilters.ts';

export interface Alternative {
  exercise: Exercise;
  /** Short human reason, e.g. "Same movement, different equipment". */
  reason: string;
  score: number;
}

/**
 * Substitutes for an exercise: must train at least one of the same primary muscles. Ranked by shared primary
 * muscles, same movement category, same compound/isolation type and (when known) equipment the person owns.
 */
export function findAlternatives(
  ex: Exercise,
  all: Exercise[],
  opts: { owned?: Set<string>; canDo?: (e: Exercise) => boolean; limit?: number } = {},
): Alternative[] {
  const primary = new Set(ex.muscles?.primary ?? []);
  const myTags = equipmentTags(ex.equipment);
  const out: Alternative[] = [];
  for (const c of all) {
    if (c.id === ex.id) continue;
    const shared = (c.muscles?.primary ?? []).filter((m) => primary.has(m)).length;
    if (primary.size ? shared === 0 : c.muscleGroup !== ex.muscleGroup) continue;
    // A real substitute trains the same main muscle: outside the same muscle group it must cover all of this exercise's primaries.
    const sameGroup = c.muscleGroup === ex.muscleGroup;
    if (!sameGroup && shared < primary.size) continue;
    const tags = equipmentTags(c.equipment);
    const sameEquipment = tags.every((t) => myTags.includes(t));
    // At home an exercise the person has no equipment for is not a substitute at all.
    if (opts.canDo && !opts.canDo(c)) continue;
    const canDo = !opts.owned || tags.every((t) => opts.owned!.has(t));
    let score = (sameGroup ? 4 : 0) + shared * 3 + (c.category && c.category === ex.category ? 2 : 0) + (c.exerciseType === ex.exerciseType ? 1 : 0);
    if (ex.relatedIds.includes(c.id)) score += 2;
    if (opts.owned) score += canDo ? 2 : -6;
    const reason =
      c.category && c.category === ex.category
        ? sameEquipment
          ? 'Same movement and equipment'
          : 'Same movement, different equipment'
        : sameEquipment
          ? 'Same equipment, different angle'
          : 'Similar muscles, different equipment';
    out.push({ exercise: c, reason, score });
  }
  return out.sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name)).slice(0, opts.limit ?? 6);
}

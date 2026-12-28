import type { Exercise, ExerciseMedia } from '../types/repwise.ts';

const httpsUrl = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length > 500) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password;
  } catch {
    return false;
  }
};

/** Problems with one media entry (empty list = fine). Media without a credit and licence, or on a non-https URL, is rejected. */
export function mediaProblems(m: Partial<ExerciseMedia> | null | undefined): string[] {
  const out: string[] = [];
  if (!m || typeof m !== 'object') return ['not an object'];
  if (m.kind !== 'video' && m.kind !== 'animation') out.push('kind must be video or animation');
  if (!httpsUrl(m.url)) out.push('url must be an https URL');
  if (m.posterUrl !== undefined && !httpsUrl(m.posterUrl)) out.push('posterUrl must be an https URL');
  if (!m.credit?.trim()) out.push('credit is required');
  if (!m.license?.trim()) out.push('license is required');
  if (!m.description?.trim()) out.push('description is required');
  if (m.durationSec !== undefined && !(m.durationSec > 0 && m.durationSec <= 600)) out.push('durationSec must be between 0 and 600');
  return out;
}

/** Only media that passes validation is ever offered to the apps. */
export function playableMedia(ex: Pick<Exercise, 'media'>): ExerciseMedia[] {
  return (ex.media ?? []).filter((m) => mediaProblems(m).length === 0);
}

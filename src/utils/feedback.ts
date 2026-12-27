/**
 * Post-workout feedback: how hard the session felt and whether anything hurt.
 * Choices are fixed lists so the answers can be used by the weekly review and the AI Coach without ever
 * passing free text on. The optional note is private to the person and is never used for coaching.
 */

export const EFFORT_OPTIONS: ReadonlyArray<{ value: 1 | 2 | 3 | 4 | 5; label: string }> = [
  { value: 1, label: 'Very easy' },
  { value: 2, label: 'Easy' },
  { value: 3, label: 'About right' },
  { value: 4, label: 'Hard' },
  { value: 5, label: 'Maximal' },
];
export const PAIN_AREAS = ['Neck', 'Shoulder', 'Elbow', 'Wrist', 'Upper back', 'Lower back', 'Hip', 'Knee', 'Ankle', 'Other'] as const;
export type PainArea = (typeof PAIN_AREAS)[number];
export const FEEDBACK_NOTE_MAX = 200;

export interface WorkoutFeedbackInput {
  /** 1 very easy to 5 maximal. */
  effort: number;
  painAreas: PainArea[];
  note: string;
}

export interface WorkoutFeedback extends WorkoutFeedbackInput {
  sessionId: string;
  createdAt: string;
  updatedAt: string;
}

export type ParsedFeedback = { ok: true; value: WorkoutFeedbackInput } | { ok: false; error: string };

export function parseFeedback(body: unknown): ParsedFeedback {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const effort = b.effort;
  if (typeof effort !== 'number' || !Number.isInteger(effort) || effort < 1 || effort > 5) return { ok: false, error: 'effort must be a whole number from 1 to 5.' };
  const rawAreas = b.painAreas === undefined ? [] : b.painAreas;
  if (!Array.isArray(rawAreas)) return { ok: false, error: 'painAreas must be a list.' };
  const areas = [...new Set(rawAreas)];
  if (areas.some((a) => !(PAIN_AREAS as readonly unknown[]).includes(a))) return { ok: false, error: `painAreas can only contain: ${PAIN_AREAS.join(', ')}.` };
  if (areas.length > 4) return { ok: false, error: 'Choose up to 4 areas.' };
  const note = typeof b.note === 'string' ? b.note.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, FEEDBACK_NOTE_MAX) : '';
  return { ok: true, value: { effort, painAreas: areas as PainArea[], note } };
}

export interface FeedbackSummary {
  responses: number;
  avgEffort: number | null;
  /** Sessions rated 4 or 5. */
  hardSessions: number;
  /** Sessions rated 1 or 2. */
  easySessions: number;
  maximalSessions: number;
  /** Pain areas flagged, most frequent first. */
  painAreas: Array<{ area: PainArea; sessions: number }>;
}

export function summariseFeedback(rows: ReadonlyArray<Pick<WorkoutFeedbackInput, 'effort' | 'painAreas'>>): FeedbackSummary {
  const counts = new Map<PainArea, number>();
  for (const r of rows) for (const a of r.painAreas) counts.set(a, (counts.get(a) ?? 0) + 1);
  return {
    responses: rows.length,
    avgEffort: rows.length ? Math.round((rows.reduce((a, r) => a + r.effort, 0) / rows.length) * 10) / 10 : null,
    hardSessions: rows.filter((r) => r.effort >= 4).length,
    easySessions: rows.filter((r) => r.effort <= 2).length,
    maximalSessions: rows.filter((r) => r.effort === 5).length,
    painAreas: [...counts].map(([area, sessions]) => ({ area, sessions })).sort((a, b) => b.sessions - a.sessions || a.area.localeCompare(b.area)),
  };
}

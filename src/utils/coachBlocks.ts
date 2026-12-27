/**
 * Structured content the AI coach can attach to a reply (a workout, a macro summary).
 *
 * The coach declares these through Gemini function calling, so Gemini itself validates the shape against
 * the declared schema. The server and every client validate again with the functions below before anything
 * is stored or rendered, because model output is never trusted. A validated block is stored inside the
 * reply as a fenced block (```repwise-workout {json}```), which keeps the saved reply self-contained and
 * lets the same text drive the web app, the native app and the copy button.
 */

export const WORKOUT_FENCE = 'repwise-workout';
export const MACROS_FENCE = 'repwise-macros';
export type BlockKind = 'workout' | 'macros';

export interface WorkoutExercise {
  name: string;
  sets?: number;
  reps?: string;
  weightKg?: number;
  restSec?: number;
  rpe?: number;
  muscles: string[];
  note?: string;
}
export interface WorkoutBlock {
  title?: string;
  exercises: WorkoutExercise[];
  notes?: string;
}
export interface MacroItem {
  label: string;
  value: number;
  unit: 'g' | 'kcal' | 'mg';
  target?: number;
}
export interface MacrosBlock {
  items: MacroItem[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/g;
const str = (v: unknown, min: number, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  return s.length >= min && s.length <= max ? s : undefined;
};
const num = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};

export function validateWorkout(raw: unknown): WorkoutBlock | null {
  if (!isObj(raw) || !Array.isArray(raw.exercises)) return null;
  const exercises: WorkoutExercise[] = [];
  for (const e of raw.exercises.slice(0, 20)) {
    if (!isObj(e)) continue;
    const name = str(e.name, 2, 80);
    if (!name) continue;
    const sets = num(e.sets, 1, 20);
    let reps: string | undefined;
    if (typeof e.reps === 'number') reps = num(e.reps, 1, 200)?.toString();
    else {
      const r = str(e.reps, 1, 16);
      if (r && /^(?:\d{1,3}(?:\s?[-–]\s?\d{1,3})?(?:\s?(?:reps?|sec|s|min))?|amrap|to failure)$/i.test(r)) reps = r.replace(/\s?[-–]\s?/, '–');
    }
    const muscles = Array.isArray(e.muscles) ? e.muscles.map((m) => str(m, 2, 30)).filter((m): m is string => !!m).slice(0, 6) : [];
    const rpe = num(e.rpe, 1, 10);
    exercises.push({
      name,
      ...(sets !== undefined && Number.isInteger(sets) ? { sets } : {}),
      ...(reps ? { reps } : {}),
      ...(num(e.weightKg, 0, 1000) !== undefined ? { weightKg: num(e.weightKg, 0, 1000) } : {}),
      ...(num(e.restSec, 0, 900) !== undefined ? { restSec: Math.round(num(e.restSec, 0, 900)!) } : {}),
      ...(rpe !== undefined ? { rpe } : {}),
      muscles,
      ...(str(e.note, 1, 300) ? { note: str(e.note, 1, 300) } : {}),
    });
  }
  if (exercises.length === 0) return null;
  return { ...(str(raw.title, 1, 80) ? { title: str(raw.title, 1, 80) } : {}), exercises, ...(str(raw.notes, 1, 400) ? { notes: str(raw.notes, 1, 400) } : {}) };
}

export function validateMacros(raw: unknown): MacrosBlock | null {
  if (!isObj(raw) || !Array.isArray(raw.items)) return null;
  const items: MacroItem[] = [];
  for (const i of raw.items.slice(0, 8)) {
    if (!isObj(i)) continue;
    const label = str(i.label, 2, 24);
    const value = num(i.value, 0, 100_000);
    const unit = i.unit === 'g' || i.unit === 'kcal' || i.unit === 'mg' ? i.unit : undefined;
    if (!label || value === undefined || !unit) continue;
    const target = num(i.target, 0.0001, 100_000);
    items.push({ label, value, unit, ...(target !== undefined ? { target } : {}) });
  }
  return items.length ? { items } : null;
}

export function validateBlock(kind: BlockKind, raw: unknown): WorkoutBlock | MacrosBlock | null {
  return kind === 'workout' ? validateWorkout(raw) : validateMacros(raw);
}

export const fenceFor = (kind: BlockKind) => (kind === 'workout' ? WORKOUT_FENCE : MACROS_FENCE);

/** Markdown for a validated block, ready to append to a reply. */
export function blockToFence(kind: BlockKind, block: WorkoutBlock | MacrosBlock): string {
  return `\n\n\`\`\`${fenceFor(kind)}\n${JSON.stringify(block)}\n\`\`\`\n\n`;
}

/** Parse the JSON inside a fence; returns null for anything that does not validate. */
export function parseFenceBody(lang: string, body: string): { kind: BlockKind; block: WorkoutBlock | MacrosBlock } | null {
  const kind: BlockKind | null = lang === WORKOUT_FENCE ? 'workout' : lang === MACROS_FENCE ? 'macros' : null;
  if (!kind || body.length > 20_000) return null;
  try {
    const block = validateBlock(kind, JSON.parse(body));
    return block ? { kind, block } : null;
  } catch {
    return null;
  }
}

export const restLabel = (sec: number): string =>
  sec >= 60 && sec % 30 === 0 ? `${sec / 60 === Math.floor(sec / 60) ? sec / 60 : (sec / 60).toFixed(1)} min rest` : `${sec} sec rest`;

/**
 * What a number box does with typed text, on the web and in the app. Empty, zero and a real number are three different answers, and
 * nothing here turns one into another: an empty box is `undefined` until the person types, and 0 stays 0.
 *
 * Why it exists: boxes used to save every keystroke but ignore the empty one. Erasing "100" saved 10, then 1, then nothing, so the
 * box came back as 1.
 */
export interface EntryRule {
  max: number;
  integer?: boolean;
  /** 0 or 1. With 1, a typed 0 is not accepted (RPE has no 0). */
  min?: 0 | 1;
}

export interface Entry { text: string; value: number | undefined }

/** The text to show and the number to store, or null when the keystroke is not part of a number this box can hold. */
export function readEntry(raw: string, rule: EntryRule): Entry | null {
  const text = raw.trim().replace(',', '.');
  if (text === '') return { text, value: undefined };
  if (!(rule.integer ? /^\d+$/ : /^\d*\.?\d{0,2}$/).test(text)) return null;
  if (text === '.') return { text, value: undefined };
  const value = Number(text);
  return value > rule.max || value < (rule.min ?? 0) ? null : { text, value };
}

/** A stored number as text. Missing is empty, never 0 or 1. */
export const showEntry = (v: number | null | undefined): string => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

/** One press of − or +. From an empty box, + starts at `from` (or at one step); − gives `floor` when there is one (0 for "no weight") and otherwise does nothing. */
export function stepEntry(v: number | undefined, dir: 1 | -1, o: { step: number; max: number; min?: number; from?: number; floor?: number }): number | undefined {
  const min = o.min ?? 0, fit = (n: number) => Math.round(Math.min(o.max, Math.max(min, n)) * 100) / 100;
  if (v === undefined) return dir < 0 ? o.floor : fit(o.from ?? o.step);
  return fit(v + dir * o.step);
}

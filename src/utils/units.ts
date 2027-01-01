/**
 * Pounds and inches. Everything is stored and calculated in kilograms and centimetres; these functions only change what a person sees and
 * types. The chosen units are kept in this module and set once by each client when the account loads. The server never sets them: it uses
 * the functions that take a unit.
 */
export type WeightUnit = 'kg' | 'lb';
export type LengthUnit = 'cm' | 'in';
export interface UnitPrefs { weight: WeightUnit; length: LengthUnit }
export const DEFAULT_UNITS: UnitPrefs = { weight: 'kg', length: 'cm' };

export const KG_PER_LB = 0.45359237;
export const CM_PER_IN = 2.54;
const r = (n: number, d: number) => { const k = 10 ** d; return Math.round(n * k) / k; };

let current: UnitPrefs = DEFAULT_UNITS;
export const normalizeUnits = (u: Partial<UnitPrefs> | null | undefined): UnitPrefs => ({ weight: u?.weight === 'lb' ? 'lb' : 'kg', length: u?.length === 'in' ? 'in' : 'cm' });
export const setUnits = (u: Partial<UnitPrefs> | null | undefined): void => { current = normalizeUnits(u); };
export const units = (): UnitPrefs => current;
export const wUnit = (): WeightUnit => current.weight;
export const lUnit = (): LengthUnit => current.length;

/** 61.23 kg is 134.99 lb because kilograms are stored with two decimals; the person entered 135. The same goes for 61.25 with micro plates. */
const tidyLb = (lb: number): number => { const quarter = Math.round(lb * 4) / 4; if (Math.abs(lb - quarter) <= 0.0115) return quarter; const one = r(lb, 1); return Math.abs(one - Math.round(one)) <= 0.1 ? Math.round(one) : one; };
export const weightIn = (kg: number, unit: WeightUnit): number => (unit === 'lb' ? tidyLb(kg / KG_PER_LB) : r(kg, 2));

/** Kilograms as the number to show. */
export const toW = (kg: number): number => weightIn(kg, current.weight);
/** A number the person typed, as kilograms. */
export const fromW = (n: number): number => (current.weight === 'lb' ? r(n * KG_PER_LB, 2) : n);
/** "62.5 kg" or "137.8 lb". */
export const wt = (kg: number): string => `${toW(kg)} ${current.weight}`;
/** Totals such as training volume: whole numbers with separators. */
export const vol = (kg: number): string => `${Math.round(current.weight === 'lb' ? kg / KG_PER_LB : kg).toLocaleString()} ${current.weight}`;
/** A change, with its sign. */
export const wtDelta = (kg: number): string => { const n = current.weight === 'lb' ? r(kg / KG_PER_LB, 1) : r(kg, 2); return `${n > 0 ? '+' : ''}${n} ${current.weight}`; };

/** Rewrites "62.5 kg" inside a sentence that was written in kilograms. Rates such as "1.8 g/kg" are left alone. */
export function weightTextIn(text: string, unit: WeightUnit): string {
  if (unit === 'kg' || !/\d\s?(kg|kilograms?)\b/i.test(text)) return text;
  const lb = (n: string): string => {
    const kg = Number(n.replace(/,/g, ''));
    return kg >= 1000 ? Math.round(kg / KG_PER_LB).toLocaleString('en-US') : String(tidyLb(kg / KG_PER_LB));
  };
  const NUM = '\\d[\\d,]*(?:\\.\\d+)?';
  return text
    // "0.25–0.5 kg" and "±0.1" after a weekly rate have no unit of their own.
    .replace(new RegExp(`(${NUM})(\\s?[–-]\\s?|\\sto\\s)(?=${NUM}\\s?kg\\b)`, 'gi'), (_m, n: string, sep: string) => `${lb(n)}${sep}`)
    .replace(new RegExp(`(kg\\/week \\(±\\s?)(${NUM})`, 'gi'), (_m, pre: string, n: string) => `${pre}${lb(n)}`)
    .replace(new RegExp(`(${NUM})(\\s?)(?:kg|kilograms?)\\b`, 'gi'), (_m, n: string, gap: string) => `${lb(n)}${gap || ' '}lb`);
}
export const wtText = (text: string): string => weightTextIn(text, current.weight);

/** Quick +/- step: 2.5 kg (2 kg for dumbbells), or 5 lb. */
export const stepW = (equipment?: string): number => (current.weight === 'lb' ? 5 : /dumbbell|kettlebell/i.test(equipment ?? '') ? 2 : 2.5);
/** One step up or down in the person's own unit, returned in kilograms. */
export const nudgeW = (kg: number, steps: number, equipment?: string): number => Math.min(1000, Math.max(0, fromW(r(toW(kg) + steps * stepW(equipment), 2))));
/** A weight a plan suggests, moved to one that can be loaded: plans are written in kilograms, so 15 kg becomes 35 lb. */
export const planW = (kg: number): number => (current.weight === 'lb' && kg > 0 && Math.abs(toW(kg) / 2.5 - Math.round(toW(kg) / 2.5)) > 0.02 ? fromW(Math.max(5, Math.round(toW(kg) / 5) * 5)) : kg);
/** Where an exercise without history starts: an empty Olympic bar. */
/** Only a barbell has a known empty weight. Dumbbells, bands, chairs and pull-up bars start at 0, so no weight is made up. */
export const startWeightKg = (equipment: string | undefined): number => (/barbell/i.test(equipment ?? '') ? emptyBarKg() : 0);
export const emptyBarKg = (): number => (current.weight === 'lb' ? fromW(45) : 20);
export const maxW = (kg: number): number => Math.floor(current.weight === 'lb' ? kg / KG_PER_LB : kg);

/** Body measurements, e.g. waist. */
export const toLen = (cm: number): number => (current.length === 'in' ? r(cm / CM_PER_IN, 1) : r(cm, 1));
export const fromLen = (n: number): number => (current.length === 'in' ? r(n * CM_PER_IN, 1) : n);
export const len = (cm: number): string => `${toLen(cm)} ${current.length}`;
/** Height reads as feet and inches when the person uses inches. */
export function height(cm: number): string {
  if (current.length === 'cm') return `${r(cm, 1)} cm`;
  const total = Math.round(cm / CM_PER_IN);
  return `${Math.floor(total / 12)} ft ${total % 12} in`;
}
/** Height for an input: centimetres, or 5'10. */
export function heightInput(cm: number): string {
  if (current.length === 'cm') return String(r(cm, 1));
  const total = Math.round(cm / CM_PER_IN);
  return `${Math.floor(total / 12)}'${total % 12}`;
}
/** Reads 178, 5'10, 5 ft 10 in, or 70 (inches). Returns centimetres, or NaN. */
export function parseHeight(raw: string): number {
  const s = raw.trim().replace(',', '.');
  if (!s) return NaN;
  if (current.length === 'cm') return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  const m = /^(\d+)\s*(?:'|’|ft|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|”|in|inches)?)?$/i.exec(s);
  if (m) return Number(m[2] ?? 0) < 12 ? r((Number(m[1]) * 12 + Number(m[2] ?? 0)) * CM_PER_IN, 1) : NaN;
  return /^\d+(\.\d+)?$/.test(s) ? r(Number(s) * CM_PER_IN, 1) : NaN;
}
export const heightHint = (): string => (current.length === 'in' ? "Feet and inches, like 5'10" : '');

// ---------- Server responses ----------
/** Endpoints whose sentences are calculated in kilograms. Everything else (food, saved plans, notes, exports) passes through untouched. */
const CALCULATED = /^\/api\/(training\/|today|recovery\/|ai\/suggestions|nutrition\/(insights|trends|adaptive|summary|analytics)|workouts|badges|challenges|duels|notifications|gamification|progress\/(insights|activity))/;
/** Text people wrote themselves, and names that identify something. */
const OWN_TEXT = new Set(['id', 'name', 'exerciseName', 'planTitle', 'session', 'sessions', 'plan', 'plans', 'measurements', 'personalRecords', 'notes', 'inviteCode', 'preferences']);
export function localizeResponse<T>(path: string, data: T): T {
  if (current.weight === 'kg' || !CALCULATED.test(path)) return data;
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return wtText(v);
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, OWN_TEXT.has(k) ? x : walk(x)]));
  };
  return walk(data) as T;
}

/** A value with its own unit label ("kg", "reps", "workouts"): only kilograms change. */
export const amount = (v: number, unit: string): string => (unit === 'kg' ? wt(v) : `${v.toLocaleString()} ${unit}`);
/** The same for big totals such as a challenge target. */
export const totalIn = (v: number, unit: string): number => (unit === 'kg' && current.weight === 'lb' ? Math.round(v / KG_PER_LB) : v);
export const unitName = (unit: string): string => (unit === 'kg' ? current.weight : unit);
/** Badge stats that count kilograms end in Kg. */
export const badgeUnit = (stat: string): string => (stat.endsWith('Kg') ? 'kg' : '');

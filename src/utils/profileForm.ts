/**
 * Shared editing logic for the Account page (web and native): the editable draft, validation that mirrors
 * the server's rules, change detection and the minimal payload to send. Only the fields below can be edited
 * here; email, role, plan and every other account field are never part of a profile edit.
 */
import { fromW, height, heightInput, lUnit, maxW, parseHeight, toW, wUnit } from './units.ts';
import type { FitnessExperience, FitnessGoal, User, WorkoutLocation } from '../types/repwise.ts';

export const GOALS: FitnessGoal[] = ['Muscle building', 'Fat loss', 'Strength', 'Endurance', 'General fitness', 'Athletic performance'];
export const EXPERIENCE_LEVELS: FitnessExperience[] = ['Beginner', 'Intermediate', 'Advanced'];
export const LOCATION_OPTIONS: Array<{ value: WorkoutLocation; label: string }> = [
  { value: 'Both', label: 'Gym & Home' },
  { value: 'Gym', label: 'Gym' },
  { value: 'Home', label: 'Home' },
];
export const EQUIPMENT_OPTIONS = ['Bodyweight', 'Dumbbells', 'Barbell', 'Kettlebell', 'Pull-Up Bar', 'Bench', 'Resistance Bands', 'Cables & Machines'];

export interface ProfileDraft {
  name: string;
  age: string;
  heightCm: string;
  weightKg: string;
  targetWeightKg: string;
  daysPerWeek: string;
  sessionDurationMin: string;
  goal: FitnessGoal;
  experience: FitnessExperience;
  location: WorkoutLocation;
  availableEquipment: string[];
  limitations: string;
}
export type DraftKey = keyof ProfileDraft;
export type DraftErrors = Partial<Record<DraftKey, string>>;

export const DRAFT_KEYS: DraftKey[] = [
  'name', 'age', 'heightCm', 'weightKg', 'targetWeightKg', 'daysPerWeek', 'sessionDurationMin',
  'goal', 'experience', 'location', 'availableEquipment', 'limitations',
];

const s = (n: number | undefined | null) => (n === undefined || n === null || Number.isNaN(n) ? '' : String(n));

export function draftFromUser(user: Pick<User, 'profile'> | null | undefined): ProfileDraft {
  const p = user?.profile;
  return {
    name: p?.name ?? '',
    age: s(p?.age),
    heightCm: p?.heightCm ? heightInput(p.heightCm) : '',
    weightKg: p?.weightKg ? s(toW(p.weightKg)) : '',
    targetWeightKg: p?.targetWeightKg ? s(toW(p.targetWeightKg)) : '',
    daysPerWeek: s(p?.daysPerWeek ?? 4),
    sessionDurationMin: s(p?.sessionDurationMin ?? 45),
    goal: p?.goal ?? 'Muscle building',
    experience: p?.experience ?? 'Intermediate',
    location: p?.location ?? 'Both',
    availableEquipment: [...(p?.availableEquipment ?? [])],
    limitations: p?.limitations ?? '',
  };
}

/** "72,5" and "72.5" both work; empty or non-numeric input is NaN. */
export const parseNumber = (v: string): number => (v.trim() === '' ? NaN : Number(v.trim().replace(',', '.')));

const RANGES: Record<'age' | 'heightCm' | 'weightKg' | 'targetWeightKg' | 'daysPerWeek' | 'sessionDurationMin', { min: number; max: number; label: string; int?: boolean; unit?: string }> = {
  age: { min: 13, max: 100, label: 'Age', int: true },
  heightCm: { min: 90, max: 250, label: 'Height', unit: 'cm' },
  weightKg: { min: 25, max: 350, label: 'Weight', unit: 'kg' },
  targetWeightKg: { min: 25, max: 350, label: 'Target weight', unit: 'kg' },
  daysPerWeek: { min: 1, max: 7, label: 'Training days', int: true },
  sessionDurationMin: { min: 15, max: 150, label: 'Session length', int: true, unit: 'min' },
};

/** A body value in the person's unit, as the kilograms or centimetres that are stored. */
const metric = (k: DraftKey, raw: string): number => (k === 'heightCm' ? parseHeight(raw) : k === 'weightKg' || k === 'targetWeightKg' ? fromW(parseNumber(raw)) : parseNumber(raw));

export function validateField(key: DraftKey, draft: ProfileDraft): string | undefined {
  switch (key) {
    case 'name': {
      const n = draft.name.trim();
      if (n.length < 2) return 'Enter your name (at least 2 characters).';
      if (n.length > 80) return 'Keep your name under 80 characters.';
      return undefined;
    }
    case 'limitations':
      return draft.limitations.length > 1000 ? 'Keep notes under 1,000 characters.' : undefined;
    case 'availableEquipment':
      return draft.availableEquipment.length > 20 ? 'Choose up to 20 items.' : undefined;
    case 'goal':
      return GOALS.includes(draft.goal) ? undefined : 'Choose a goal.';
    case 'experience':
      return EXPERIENCE_LEVELS.includes(draft.experience) ? undefined : 'Choose an experience level.';
    case 'location':
      return LOCATION_OPTIONS.some((o) => o.value === draft.location) ? undefined : 'Choose a location.';
    default: {
      const r = RANGES[key];
      const raw = draft[key];
      if (key === 'targetWeightKg' && raw.trim() === '') return undefined; // optional
      const n = metric(key, raw);
      const unit = r.unit === 'kg' ? wUnit() : r.unit;
      if (key === 'heightCm' && !Number.isFinite(n) && lUnit() === 'in') return 'Enter your height in feet and inches, like 5\'10.';
      if (!Number.isFinite(n)) return `Enter ${r.label.toLowerCase()}${unit ? ` in ${unit}` : ''}.`;
      if (r.int && !Number.isInteger(n)) return `${r.label} must be a whole number.`;
      if (n < r.min || n > r.max) return key === 'heightCm' ? `Height must be ${height(r.min)} to ${height(r.max)}.` : `${r.label} must be ${unit === 'lb' ? Math.ceil(toW(r.min)) : r.min}–${unit === 'lb' ? maxW(r.max) : r.max}${unit ? ` ${unit}` : ''}.`;
      return undefined;
    }
  }
}

export function validateDraft(draft: ProfileDraft): DraftErrors {
  const errors: DraftErrors = {};
  for (const k of DRAFT_KEYS) {
    const e = validateField(k, draft);
    if (e) errors[k] = e;
  }
  return errors;
}

const norm = (k: DraftKey, d: ProfileDraft): string => {
  switch (k) {
    case 'name': return d.name.trim();
    case 'limitations': return d.limitations.trim();
    case 'availableEquipment': return [...d.availableEquipment].sort().join('\u0000');
    case 'age': case 'heightCm': case 'weightKg': case 'targetWeightKg': case 'daysPerWeek': case 'sessionDurationMin': {
      const n = metric(k, d[k]);
      return Number.isNaN(n) ? d[k].trim() : String(n); // "72.0" and "72" are the same value
    }
    default: return String(d[k]);
  }
};

export function changedKeys(original: ProfileDraft, draft: ProfileDraft): DraftKey[] {
  return DRAFT_KEYS.filter((k) => norm(k, original) !== norm(k, draft));
}
export const isDirty = (original: ProfileDraft, draft: ProfileDraft): boolean => changedKeys(original, draft).length > 0;

/** Only the fields that changed, in the shape PUT /api/profile expects. Never includes any protected field. */
export function toPayload(original: ProfileDraft, draft: ProfileDraft): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of changedKeys(original, draft)) {
    switch (k) {
      case 'name': out.name = draft.name.trim(); break;
      case 'limitations': out.limitations = draft.limitations.trim(); break;
      case 'availableEquipment': out.availableEquipment = draft.availableEquipment; break;
      case 'goal': case 'experience': case 'location': out[k] = draft[k]; break;
      case 'targetWeightKg': out.targetWeightKg = draft.targetWeightKg.trim() === '' ? null : metric(k, draft.targetWeightKg); break;
      default: out[k] = metric(k, draft[k]);
    }
  }
  return out;
}

/** Match a server validation message ("Age must be between…") back to a field so it can be shown inline. */
export function fieldFromServerMessage(message: string): DraftKey | null {
  const m = message.toLowerCase();
  const table: Array<[string, DraftKey]> = [
    ['name', 'name'], ['age', 'age'], ['height', 'heightCm'], ['target weight', 'targetWeightKg'], ['weight', 'weightKg'],
    ['training days', 'daysPerWeek'], ['session duration', 'sessionDurationMin'], ['experience', 'experience'], ['goal', 'goal'], ['location', 'location'],
  ];
  return table.find(([word]) => m.startsWith(word) || m.includes(`${word} must`) || m.includes(`your ${word}`))?.[1] ?? null;
}

export const FIELD_LABELS: Record<DraftKey, string> = {
  name: 'Display name', age: 'Age', heightCm: 'Height', weightKg: 'Weight', targetWeightKg: 'Target weight',
  daysPerWeek: 'Training days', sessionDurationMin: 'Session length', goal: 'Primary goal', experience: 'Experience',
  location: 'Where you train', availableEquipment: 'Equipment', limitations: 'Notes',
};

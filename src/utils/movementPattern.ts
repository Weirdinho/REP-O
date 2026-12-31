/** Movement pattern of an exercise, worked out from its category, muscle group and a few named exceptions. Not stored, so it can never disagree with the library. */
import type { Exercise } from '../types/repwise.ts';

export const MOVEMENT_PATTERNS = [
  'Horizontal push', 'Vertical push', 'Horizontal pull', 'Vertical pull', 'Squat', 'Lunge and step', 'Hip hinge', 'Hip thrust',
  'Chest fly', 'Shoulder raise', 'Shrug', 'Elbow curl', 'Elbow extension', 'Wrist and grip', 'Knee extension', 'Knee curl', 'Hip side to side', 'Glute kickback', 'Calf raise',
  'Core brace', 'Core curl', 'Core twist and side bend', 'Full-body power', 'Conditioning', 'Jump', 'Upper back floor work',
] as const;
export type MovementPattern = (typeof MOVEMENT_PATTERNS)[number];

/** Exercises whose category or muscle group does not tell the whole story. */
const NAMED: Record<string, MovementPattern> = {
  'pike push-up': 'Vertical push', 'feet-raised pike push-up': 'Vertical push', 'jump squat': 'Jump', 'mountain climber': 'Conditioning', 'pallof press': 'Core brace', 'cuban press': 'Shoulder raise', 'barbell upright row': 'Shoulder raise', 'cable upright row': 'Shoulder raise',
  'straight-arm pulldown': 'Vertical pull', 'circular cable pulldown': 'Vertical pull', 'hyperextension': 'Hip hinge', 'superman': 'Core brace', 'reverse hyperextension': 'Hip hinge',
  'sissy squat': 'Knee extension', 'dumbbell thruster': 'Full-body power', 'russian kettlebell swing': 'Full-body power', 'push press': 'Vertical push',
  'russian twist': 'Core twist and side bend', 'weighted russian twist': 'Core twist and side bend', 'parallel & bench tricep dip': 'Horizontal push', "farmer's hold": 'Wrist and grip',
};
const BY_CATEGORY: Record<string, MovementPattern> = {
  Row: 'Horizontal pull', 'Pull-up': 'Vertical pull', Pulldown: 'Vertical pull', Pullover: 'Vertical pull', Squat: 'Squat', 'Leg Press': 'Squat', Lunge: 'Lunge and step', 'Step-up': 'Lunge and step',
  Hinge: 'Hip hinge', Deadlift: 'Hip hinge', Bridge: 'Hip thrust', Raise: 'Shoulder raise', Shrug: 'Shrug', Pushdown: 'Elbow extension', 'Leg Curl': 'Knee curl', Abduction: 'Hip side to side', Adduction: 'Hip side to side',
  'Calf Raise': 'Calf raise', Plank: 'Core brace', Rollout: 'Core brace', Crunch: 'Core curl', 'Sit-up': 'Core curl', 'Leg Raise': 'Core curl', Rotation: 'Core twist and side bend', 'Side Bend': 'Core twist and side bend',
  Conditioning: 'Conditioning', Jump: 'Jump', 'Prone Raise': 'Upper back floor work', Handstand: 'Vertical push',
  Hold: 'Wrist and grip', 'Push-up': 'Horizontal push', Dip: 'Horizontal push', Pull: 'Shoulder raise',
};

export function movementPattern(ex: Pick<Exercise, 'name' | 'category' | 'muscleGroup' | 'exerciseType'>): MovementPattern | null {
  const named = NAMED[ex.name.toLowerCase()];
  if (named) return named;
  const c = ex.category ?? '', g = ex.muscleGroup;
  if (c === 'Press') return g === 'Shoulders' ? 'Vertical push' : 'Horizontal push';
  if (c === 'Fly') return g === 'Chest' ? 'Chest fly' : 'Shoulder raise';
  if (c === 'Curl') return /wrist/i.test(ex.name) ? 'Wrist and grip' : 'Elbow curl';
  if (c === 'Extension') return g === 'Quadriceps' ? 'Knee extension' : g === 'Triceps' ? 'Elbow extension' : 'Hip hinge';
  if (c === 'Kickback') return g === 'Triceps' ? 'Elbow extension' : 'Glute kickback';
  return BY_CATEGORY[c] ?? null;
}

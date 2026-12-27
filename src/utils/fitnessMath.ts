import { equipmentTags, userEquipmentTags } from './exerciseFilters.ts';
import type {
  Exercise,
  FitnessExperience,
  FitnessGoal,
  LoggedExercise,
  MuscleGroup,
  PersonalRecord,
  PlannedExercise,
  Point2D,
  PricingConfig,
  StickPose,
  TrainingSplit,
  WorkoutLocation,
  WorkoutPlan,
  WorkoutSession,
} from '../types/repwise';

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpPoint(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

/**
 * Smoothly interpolates between stick-figure keyframes for normalized progress [0, 1).
 * Uses sinusoidal easing per segment so eccentric/concentric phases feel natural.
 */
export function interpolatePose(poses: StickPose[], normalizedTime: number): StickPose {
  if (!poses || poses.length === 0) {
    throw new Error('At least one StickPose is required');
  }
  if (poses.length === 1) return poses[0];

  const wrapped = ((normalizedTime % 1) + 1) % 1;
  const totalSegments = poses.length;
  const scaled = wrapped * totalSegments;
  const idx = Math.floor(scaled) % totalSegments;
  const nextIdx = (idx + 1) % totalSegments;
  const rawT = scaled - Math.floor(scaled);
  // Smooth ease-in-out
  const t = 0.5 - 0.5 * Math.cos(Math.PI * rawT);

  const from = poses[idx];
  const to = poses[nextIdx];

  return {
    label: t < 0.5 ? from.label : to.label,
    phase: t < 0.5 ? from.phase : to.phase,
    head: lerpPoint(from.head, to.head, t),
    neck: lerpPoint(from.neck, to.neck, t),
    shoulderL: lerpPoint(from.shoulderL, to.shoulderL, t),
    shoulderR: lerpPoint(from.shoulderR, to.shoulderR, t),
    elbowL: lerpPoint(from.elbowL, to.elbowL, t),
    elbowR: lerpPoint(from.elbowR, to.elbowR, t),
    wristL: lerpPoint(from.wristL, to.wristL, t),
    wristR: lerpPoint(from.wristR, to.wristR, t),
    hip: lerpPoint(from.hip, to.hip, t),
    kneeL: lerpPoint(from.kneeL, to.kneeL, t),
    kneeR: lerpPoint(from.kneeR, to.kneeR, t),
    ankleL: lerpPoint(from.ankleL, to.ankleL, t),
    ankleR: lerpPoint(from.ankleR, to.ankleR, t),
    equipment: from.equipment ?? to.equipment,
    propAnchorA:
      from.propAnchorA && to.propAnchorA
        ? lerpPoint(from.propAnchorA, to.propAnchorA, t)
        : from.propAnchorA ?? to.propAnchorA,
    propAnchorB:
      from.propAnchorB && to.propAnchorB
        ? lerpPoint(from.propAnchorB, to.propAnchorB, t)
        : from.propAnchorB ?? to.propAnchorB,
    motionArrow: from.motionArrow ?? to.motionArrow,
    scenery:
      from.scenery && to.scenery && from.scenery.length === to.scenery.length
        ? from.scenery.map((sc, i) => ({
            from: lerpPoint(sc.from, to.scenery![i].from, t),
            to: lerpPoint(sc.to, to.scenery![i].to, t),
            width: sc.width + (to.scenery![i].width - sc.width) * t,
            ...(sc.color ? { color: sc.color } : {}),
          }))
        : from.scenery ?? to.scenery,
  };
}

/**
 * Epley formula for estimated 1-rep max (rounded to nearest 0.5 kg).
 */
export function estimateOneRepMax(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 2) / 2;
  const raw = weightKg * (1 + reps / 30);
  return Math.round(raw * 2) / 2;
}

export function calculateSessionMetrics(exercises: LoggedExercise[]): {
  totalVolumeKg: number;
  totalSets: number;
  totalReps: number;
} {
  let totalVolumeKg = 0;
  let totalSets = 0;
  let totalReps = 0;

  for (const ex of exercises) {
    for (const s of ex.sets) {
      if (!s.completed || s.type === 'warmup') continue;
      totalSets += 1;
      totalReps += Math.max(0, s.reps);
      if (s.weightKg > 0 && s.reps > 0) {
        totalVolumeKg += s.weightKg * s.reps;
      }
    }
  }

  return {
    totalVolumeKg: Math.round(totalVolumeKg),
    totalSets,
    totalReps,
  };
}

export function detectNewPersonalRecords(
  exercises: LoggedExercise[],
  existingPRs: PersonalRecord[],
  achievedAt: string
): PersonalRecord[] {
  const bestByExercise = new Map<string, number>();
  for (const pr of existingPRs) {
    const prev = bestByExercise.get(pr.exerciseId) ?? 0;
    if (pr.estimated1RM > prev) bestByExercise.set(pr.exerciseId, pr.estimated1RM);
  }

  const newPRs: PersonalRecord[] = [];
  for (const ex of exercises) {
    let sessionBest1RM = 0;
    let bestSet: { weightKg: number; reps: number } | null = null;
    for (const s of ex.sets) {
      if (!s.completed || s.type === 'warmup' || s.weightKg <= 0 || s.reps <= 0) continue;
      const e1rm = estimateOneRepMax(s.weightKg, s.reps);
      if (e1rm > sessionBest1RM) {
        sessionBest1RM = e1rm;
        bestSet = { weightKg: s.weightKg, reps: s.reps };
      }
    }
    const previousBest = bestByExercise.get(ex.exerciseId) ?? 0;
    if (bestSet && sessionBest1RM > previousBest) {
      bestByExercise.set(ex.exerciseId, sessionBest1RM);
      newPRs.push({
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        weightKg: bestSet.weightKg,
        reps: bestSet.reps,
        estimated1RM: sessionBest1RM,
        achievedAt,
      });
    }
  }

  return newPRs;
}

export function calculateWorkoutStreak(sessions: WorkoutSession[], referenceDateIso?: string): number {
  if (sessions.length === 0) return 0;
  const uniqueDays = Array.from(
    new Set(sessions.map((s) => s.completedAt.slice(0, 10)))
  ).sort((a, b) => (a > b ? -1 : 1));

  if (uniqueDays.length === 0) return 0;

  const refDay = (referenceDateIso ?? new Date().toISOString()).slice(0, 10);
  const msPerDay = 86_400_000;
  const toUtcDay = (d: string) => Math.floor(new Date(`${d}T00:00:00Z`).getTime() / msPerDay);

  const refNum = toUtcDay(refDay);
  const latestNum = toUtcDay(uniqueDays[0]);

  // Streak allows today or yesterday as most recent workout, or training cadence gap <= 2 days
  if (refNum - latestNum > 2) return 0;

  let streak = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    const gap = toUtcDay(uniqueDays[i - 1]) - toUtcDay(uniqueDays[i]);
    if (gap >= 1 && gap <= 2) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export interface PlanBuilderInput {
  goal: FitnessGoal;
  experience: FitnessExperience;
  location: WorkoutLocation;
  availableEquipment: string[];
  targetMuscles: MuscleGroup[];
  durationMin: number;
  split: TrainingSplit;
  daysPerWeek: number;
}

export function buildStructuredPlan(
  input: PlanBuilderInput,
  catalog: Exercise[]
): Omit<WorkoutPlan, 'id' | 'createdAt'> {
  const targetCount = Math.max(4, Math.min(8, Math.round(input.durationMin / 9)));

  const locationFiltered = catalog.filter((ex) => {
    if (input.location === 'Home' && ex.location === 'Gym') return false;
    if (input.location === 'Gym' && ex.location === 'Home') return true;
    return true;
  });

  const owned = userEquipmentTags(input.availableEquipment);
  const equipFiltered = locationFiltered.filter((ex) => {
    if (input.location === 'Gym') return true;
    // At home the person needs every kind of equipment the exercise uses.
    return equipmentTags(ex.equipment).every((t) => owned.has(t));
  });

  const pool = equipFiltered.length >= 4 ? equipFiltered : locationFiltered.length >= 4 ? locationFiltered : catalog;

  const levels: FitnessExperience[] = ['Beginner', 'Intermediate', 'Advanced'];
  const rank = (e: Exercise) => levels.indexOf(e.difficulty);
  const maxLevel = levels.indexOf(input.experience);
  const prioritized = [...pool]
    .filter((e) => rank(e) <= maxLevel || pool.length < 12)
    .sort((a, b) => {
      const score = (e: Exercise) =>
        (input.targetMuscles.includes(e.muscleGroup) ? 2 : 0) +
        (e.exerciseType === 'Compound' ? 1 : 0) +
        (rank(e) === maxLevel ? 0.5 : 0);
      return score(b) - score(a);
    });

  // The library has many variations of each lift: pick a balanced session (at most 2 per muscle group,
  // never two of the same movement category for the same muscle group).
  const selected: Exercise[] = [];
  const perGroup = new Map<string, number>();
  const seenKinds = new Set<string>();
  for (const ex of prioritized) {
    if (selected.length >= targetCount) break;
    const kind = `${ex.muscleGroup}/${ex.category ?? ex.name}`;
    if ((perGroup.get(ex.muscleGroup) ?? 0) >= 2 || seenKinds.has(kind)) continue;
    selected.push(ex);
    perGroup.set(ex.muscleGroup, (perGroup.get(ex.muscleGroup) ?? 0) + 1);
    seenKinds.add(kind);
  }
  for (const ex of prioritized) {
    if (selected.length >= targetCount) break;
    if (!selected.includes(ex)) selected.push(ex);
  }

  const repScheme =
    input.goal === 'Strength'
      ? { sets: 4, reps: '4-6', restSec: 150 }
      : input.goal === 'Endurance'
      ? { sets: 3, reps: '15-20', restSec: 45 }
      : input.goal === 'Fat loss'
      ? { sets: 3, reps: '12-15', restSec: 60 }
      : { sets: input.experience === 'Beginner' ? 3 : 4, reps: '8-12', restSec: 90 };

  const exercises: PlannedExercise[] = selected.map((ex) => ({
    exerciseId: ex.id,
    exerciseName: ex.name,
    targetMuscles: [ex.muscleGroup, ...ex.secondaryMuscles.slice(0, 1)],
    sets: repScheme.sets,
    reps: repScheme.reps,
    restSec: repScheme.restSec,
    suggestedWeightKg:
      ex.equipment.toLowerCase() === 'bodyweight'
        ? undefined
        : input.experience === 'Beginner'
        ? 15
        : input.experience === 'Intermediate'
        ? 35
        : 55,
    notes: ex.correctTechnique[0],
  }));

  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const step = Math.max(1, Math.floor(7 / Math.max(1, input.daysPerWeek)));
  const scheduledDays: string[] = [];
  for (let i = 0; i < dayNames.length && scheduledDays.length < input.daysPerWeek; i += step) {
    scheduledDays.push(dayNames[i]);
  }

  return {
    title: `${input.split} — ${input.goal}`,
    split: input.split,
    goal: input.goal,
    experience: input.experience,
    location: input.location,
    durationMin: input.durationMin,
    scheduledDays,
    exercises,
    source: 'custom',
  };
}

export function calculateSubscriptionDisplay(
  pricing: PricingConfig,
  currency: 'USD' | 'NGN',
  interval: 'monthly' | 'yearly'
): { amount: number; formatted: string; monthlyEquivalent: string; savingsPct: number } {
  const monthly = currency === 'USD' ? pricing.usdMonthly : pricing.ngnMonthly;
  const yearly = currency === 'USD' ? pricing.usdYearly : pricing.ngnYearly;
  const amount = interval === 'monthly' ? monthly : yearly;
  const savingsPct = monthly > 0 ? Math.round((1 - yearly / (monthly * 12)) * 100) : 0;

  const fmt = (val: number) =>
    currency === 'USD'
      ? `$${val.toLocaleString('en-US', { minimumFractionDigits: val % 1 === 0 ? 0 : 2 })}`
      : `₦${val.toLocaleString('en-NG')}`;

  return {
    amount,
    formatted: fmt(amount),
    monthlyEquivalent: fmt(interval === 'monthly' ? monthly : Math.round(yearly / 12)),
    savingsPct: Math.max(0, savingsPct),
  };
}

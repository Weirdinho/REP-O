/**
 * "Sample athlete" sandbox. Each visitor who tries it gets a private, clearly labelled copy
 * filled with example training data, deleted automatically after 24 hours.
 */
import crypto from 'node:crypto';
import { SEED_MEASUREMENTS, SEED_PLANS, SEED_SESSIONS } from '../data/seedData.ts';
import { MEDIA_ASSETS } from '../data/mediaAssets.ts';
import { calculateSessionMetrics, detectNewPersonalRecords } from '../utils/fitnessMath.ts';
import type { LoggedExercise, PersonalRecord, WorkoutSession } from '../types/repwise.ts';
import { BodyMeasurementModel, UserModel, WorkoutPlanModel, WorkoutSessionModel, newId } from './models/index.ts';

const DAY = 86_400_000;

/** Fills out each example session so it covers every set of the plan it followed. */
function fullSession(session: WorkoutSession): LoggedExercise[] {
  const plan = SEED_PLANS.find((p) => p.id === session.planId);
  if (!plan) return session.exercises;
  return plan.exercises.map((planned) => {
    const logged = session.exercises.find((e) => e.exerciseId === planned.exerciseId);
    const sets = [...(logged?.sets ?? [])];
    while (sets.length < planned.sets) {
      const last = sets.at(-1);
      sets.push({
        setNumber: sets.length + 1,
        reps: last?.reps ?? (Number.parseInt(planned.reps, 10) || 10),
        weightKg: last?.weightKg ?? planned.suggestedWeightKg ?? 0,
        completed: true,
      });
    }
    return {
      exerciseId: planned.exerciseId,
      exerciseName: planned.exerciseName,
      muscleGroup: logged?.muscleGroup ?? planned.targetMuscles[0],
      sets,
    };
  });
}

export async function createSampleAthlete() {
  const expiresAt = new Date(Date.now() + DAY);
  const userId = newId('sample');
  const user = new UserModel({
    _id: userId,
    name: 'Sample Athlete',
    email: `sample-${crypto.randomBytes(8).toString('hex')}@sample.invalid`,
    emailVerified: true,
    planTier: 'pro',
    subscriptionStatus: 'active',
    isSample: true,
    expiresAt,
    profile: {
      name: 'Sample Athlete',
      age: 28,
      heightCm: 179,
      weightKg: SEED_MEASUREMENTS.at(-1)!.weightKg,
      experience: 'Intermediate',
      goal: 'Muscle building',
      location: 'Both',
      availableEquipment: ['Barbell', 'Dumbbells', 'Pull-Up Bar', 'Bench', 'Kettlebell'],
      daysPerWeek: 4,
      sessionDurationMin: 45,
      targetMuscles: ['Chest', 'Back', 'Quadriceps', 'Shoulders'],
      limitations: 'Keep elbows tucked 45 degrees on heavy pressing.',
      onboardingCompleted: true,
      avatarUrl: MEDIA_ASSETS.avatarAthlete,
    },
  });
  await user.save();

  // Shift the example history so it always ends yesterday.
  const newest = Math.max(...SEED_SESSIONS.map((s) => Date.parse(s.completedAt)));
  const shift = Math.floor((Date.now() - newest) / DAY - 1) * DAY;
  const shifted = (iso: string) => new Date(Date.parse(iso) + shift);

  const planIds = new Map<string, string>();
  await WorkoutPlanModel.insertMany(
    SEED_PLANS.map((plan, i) => {
      const id = newId('plan');
      planIds.set(plan.id, id);
      // The first plan must list first (newest) on the dashboard.
      return { ...plan, _id: id, id: undefined, userId, createdAt: new Date(Date.now() - i * 1000), expiresAt };
    }) as any
  );

  // Totals and records are calculated from the logged sets so every screen agrees.
  const records: PersonalRecord[] = [];
  const sessions = [...SEED_SESSIONS]
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt))
    .map((s) => {
      const completedAt = shifted(s.completedAt);
      const exercises = fullSession(s);
      const newPRs = detectNewPersonalRecords(exercises, records, completedAt.toISOString());
      records.push(...newPRs);
      return {
        ...s,
        ...calculateSessionMetrics(exercises),
        exercises,
        _id: newId('sess'),
        id: undefined,
        userId,
        planId: s.planId ? planIds.get(s.planId) : undefined,
        newPRs,
        completedAt,
        expiresAt,
      };
    });
  await WorkoutSessionModel.insertMany(sessions as any);

  await BodyMeasurementModel.insertMany(
    SEED_MEASUREMENTS.map((m) => ({
      ...m,
      _id: newId('m'),
      id: undefined,
      userId,
      date: shifted(`${m.date}T00:00:00Z`).toISOString().slice(0, 10),
      expiresAt,
    })) as any
  );

  return user;
}

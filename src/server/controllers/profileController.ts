import { isAvatarId } from '../../data/avatars.ts';
import { GeneratorError } from '../../utils/workoutGen/index.ts';
import { addStarterPlan } from '../services/savedPlans.ts';
import { generateFor } from '../services/workoutGenerator.ts';
import { isAvoidList, isDayList, isRestChoice, normalizeWorkoutPrefs } from '../../utils/preferences.ts';
import { normalizeUnits } from '../../utils/units.ts';
import type { AuthedRequest } from '../auth.ts';
import { BodyMeasurementModel, UserModel, WorkoutPlanModel } from '../models/index.ts';
import { EXPERIENCE_LEVELS, FITNESS_GOALS, LOCATIONS, MUSCLE_GROUPS } from '../models/shared.ts';
import { serializeUser } from '../repository.ts';
import { HttpError, numberInRange, oneOf, route, text } from '../utils/http.ts';
import { sampleExpiry, today } from './helpers.ts';

export const updateProfile = route(async (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const body = req.body ?? {};
  const profile = { ...user.profile };
  const has = (key: string) => body[key] !== undefined;

  if (has('name')) {
    const name = text(body.name, 80);
    if (name.length < 2) throw new HttpError(400, 'Please enter your name (at least 2 characters).');
    profile.name = name;
  }
  if (has('age')) profile.age = numberInRange(body.age, 13, 100, 'Age');
  if (has('heightCm')) profile.heightCm = numberInRange(body.heightCm, 90, 250, 'Height (cm)');
  if (has('weightKg')) profile.weightKg = numberInRange(body.weightKg, 25, 350, 'Weight (kg)');
  if (has('targetWeightKg')) {
    if (body.targetWeightKg === null || body.targetWeightKg === '') delete profile.targetWeightKg;
    else profile.targetWeightKg = numberInRange(body.targetWeightKg, 25, 350, 'Target weight (kg)');
  }
  if (has('daysPerWeek')) profile.daysPerWeek = numberInRange(body.daysPerWeek, 1, 7, 'Training days');
  if (has('sessionDurationMin')) {
    profile.sessionDurationMin = numberInRange(body.sessionDurationMin, 15, 150, 'Session duration');
  }
  if (has('experience')) profile.experience = oneOf(body.experience, EXPERIENCE_LEVELS, 'experience level');
  if (has('goal')) profile.goal = oneOf(body.goal, FITNESS_GOALS, 'goal');
  if (has('location')) profile.location = oneOf(body.location, LOCATIONS, 'location');
  if (Array.isArray(body.availableEquipment)) {
    profile.availableEquipment = body.availableEquipment
      .map((e: unknown) => text(e, 50))
      .filter(Boolean)
      .slice(0, 20);
  }
  if (Array.isArray(body.targetMuscles) && body.targetMuscles.length > 0) {
    profile.targetMuscles = body.targetMuscles.map((m: unknown) => oneOf(m, MUSCLE_GROUPS, 'muscle group'));
  }
  if (typeof body.limitations === 'string') profile.limitations = text(body.limitations, 1000);
  if (has('avatarId')) {
    if (body.avatarId === null || body.avatarId === '') delete profile.avatarId;
    else if (isAvatarId(body.avatarId)) profile.avatarId = body.avatarId;
    else throw new HttpError(400, 'That avatar is not available. Please choose one from the gallery.');
  }
  if (has('units')) {
    const u = body.units;
    if (!u || typeof u !== 'object' || (u.weight !== undefined && !['kg', 'lb'].includes(u.weight)) || (u.length !== undefined && !['cm', 'in'].includes(u.length))) throw new HttpError(400, 'Units must be kg or lb, and cm or in.');
    profile.units = normalizeUnits({ ...profile.units, ...u });
  }
  if (has('workoutPrefs')) {
    const w = body.workoutPrefs;
    if (!w || typeof w !== 'object' || (w.autoRest !== undefined && typeof w.autoRest !== 'boolean') || (w.defaultRestSec !== undefined && w.defaultRestSec !== null && !isRestChoice(w.defaultRestSec))) throw new HttpError(400, 'Rest must be between 10 and 900 seconds.');
    if (w.avoidExerciseIds !== undefined && !isAvoidList(w.avoidExerciseIds)) throw new HttpError(400, 'You can hide up to 100 exercises.');
    if (w.trainingDays !== undefined && !isDayList(w.trainingDays)) throw new HttpError(400, 'Choose training days from Monday to Sunday.');
    profile.workoutPrefs = normalizeWorkoutPrefs({ ...profile.workoutPrefs, ...w });
  }
  if (has('onboardingCompleted')) profile.onboardingCompleted = Boolean(body.onboardingCompleted);

  const updated = await UserModel.findByIdAndUpdate(
    user.id,
    { $set: { name: profile.name, profile } },
    { returnDocument: 'after', runValidators: true },
  );

  // First completion of onboarding: build a starter plan and record the starting weight.
  if (profile.onboardingCompleted && !(await WorkoutPlanModel.exists({ userId: user.id }))) {
    const me = { ...user, profile } as typeof user;
    // The starter follows every rule of the generator; if a very narrow profile leaves nothing suitable, the person can still build one later.
    const starter = await generateFor(me, {}).then((r) => r.sessions[0], (err) => { if (err instanceof GeneratorError || err instanceof HttpError) return null; throw err; });
    const expiresAt = await sampleExpiry(user);
    if (starter) await addStarterPlan(user, { ...starter, generation: { ...starter.generation, checks: [] }, expiresAt });
    await BodyMeasurementModel.updateOne(
      { userId: user.id, date: today() },
      { $setOnInsert: { _id: `m-${user.id}-start`, weightKg: profile.weightKg, expiresAt } },
      { upsert: true },
    );
  }

  res.json({ user: serializeUser(updated) });
});

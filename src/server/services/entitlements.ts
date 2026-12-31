import { DEFAULT_PLAN_LIMITS, planFeatureName, type PlanFeatureId, type PlanLimits } from '../../data/planFeatures.ts';
import { HttpError } from '../utils/http.ts';

const fromEnv = (name: string, fallback: number): number => Number(process.env[name]) || fallback;

/** The limits this server enforces. The same object is sent to the clients, so a comparison can never show another number. */
export const planLimits: PlanLimits = {
  ...DEFAULT_PLAN_LIMITS,
  foodPhotosPerDay: {
    free: fromEnv('RECOGNITION_DAILY_FREE', DEFAULT_PLAN_LIMITS.foodPhotosPerDay.free),
    pro: fromEnv('RECOGNITION_DAILY_PRO', DEFAULT_PLAN_LIMITS.foodPhotosPerDay.pro),
  },
};

/** The one answer to "this needs Pro". `gate` is the row of the plan comparison, so the apps can explain exactly this feature. */
export const proRequired = (gate: PlanFeatureId, message?: string): HttpError =>
  new HttpError(403, message ?? `${planFeatureName(gate)}: this is part of REPWISE Pro.`, { upgradeRequired: true, code: 'PRO_REQUIRED', feature: planFeatureName(gate), gate });

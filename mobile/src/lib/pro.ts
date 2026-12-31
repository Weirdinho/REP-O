import { router } from 'expo-router';
import type { PlanFeatureId } from '@shared/data/planFeatures';
import { ApiError } from '@/lib/api';

/** Explains a Pro feature on a screen that slides over this one; going back leaves everything as it was. Call it from a tap only. */
export const openPro = (feature: PlanFeatureId): void => router.push({ pathname: '/pro', params: { feature } });

/** The feature a refused request needs, as named by the server, or null when the error is about something else. */
export const gateOf = (err: unknown): PlanFeatureId | null =>
  err instanceof ApiError && err.data?.upgradeRequired === true && typeof err.data.gate === 'string' ? (err.data.gate as PlanFeatureId) : null;

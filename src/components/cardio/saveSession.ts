import type { CardioActivity, CardioSession, CardioTrackingMethod, CardioSummary } from '../../types/cardio';
import type { RewardSummary } from '../../types/engagement';
import { activityInfo } from '../../utils/cardioMath';
import { parseDurationFields, parseOptionalNumber } from '../../utils/cardioClient';
import { apiRequest } from '../../utils/api';
import type { DetailValues } from './SessionFields';

export interface SaveResult {
  session: CardioSession;
  rewards?: RewardSummary | null;
  summary: CardioSummary;
}

/** Validates the form values and builds the POST /api/cardio body. Server validation still has the final word. */
export function buildPayload(opts: {
  activity: CardioActivity;
  method: CardioTrackingMethod;
  startedAt: Date;
  values: DetailValues;
  pausedSec?: number;
}): { payload: Record<string, unknown> } | { error: string } {
  const { activity, method, startedAt, values, pausedSec } = opts;
  const info = activityInfo(activity);
  const durationSec = parseDurationFields(values.h, values.m, values.s);
  if (durationSec === null) return { error: 'Duration must be made of positive numbers.' };
  if (durationSec < 60) return { error: 'Duration must be at least 1 minute.' };
  if (durationSec > 86_400) return { error: 'Duration cannot be more than 24 hours.' };
  const distance = info.usesDistance ? parseOptionalNumber(values.distance) : undefined;
  const incline = info.usesIncline ? parseOptionalNumber(values.incline) : undefined;
  const elevation = info.usesElevation ? parseOptionalNumber(values.elevation) : undefined;
  const calories = parseOptionalNumber(values.calories);
  if (distance === null) return { error: 'Distance must be a positive number of kilometres.' };
  if (incline === null) return { error: 'Incline must be a positive number.' };
  if (elevation === null) return { error: 'Elevation gain must be a positive number of metres.' };
  if (calories === null) return { error: 'Calories must be a positive number.' };
  if (Number.isNaN(startedAt.getTime())) return { error: 'Choose a valid start date and time.' };
  let timezone: string | undefined;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timezone = undefined;
  }
  return {
    payload: {
      activity,
      method,
      startedAt: startedAt.toISOString(),
      durationSec,
      ...(pausedSec ? { pausedSec } : {}),
      ...(distance !== undefined ? { distanceKm: distance } : {}),
      ...(incline !== undefined ? { inclinePercent: incline } : {}),
      ...(elevation !== undefined ? { elevationGainM: elevation } : {}),
      ...(calories !== undefined ? { calories } : {}),
      notes: values.notes.trim(),
      ...(timezone ? { timezone } : {}),
    },
  };
}

export const postSession = (payload: Record<string, unknown>) =>
  apiRequest<SaveResult>('/api/cardio', { method: 'POST', body: JSON.stringify(payload) });

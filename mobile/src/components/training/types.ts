/** Response shapes of GET /training/recommendations, /training/recommendations/history and /recovery/*. */
import type { ProgressionAction, Confidence, EvidencePoint, EquipmentKind } from '@shared/utils/progressionEngine';
import type { ReadinessStatus, ReadinessGuidance, PerMuscleReadiness } from '@shared/utils/recoveryEngine';

export type RecStatus = 'pending' | 'accepted' | 'modified' | 'dismissed' | 'superseded' | 'none';
export type Rating = 'too_easy' | 'about_right' | 'too_hard';
export type RecAction = ProgressionAction;

export interface Substitution { exerciseId: string; name: string; equipment?: string; reason?: string }

export interface RecItem {
  recommendationId: string | null;
  status: RecStatus;
  userNextWeightKg?: number;
  feedback?: { rating?: Rating; note?: string };
  createdAt?: string;
  respondedAt?: string;
  exerciseId: string;
  exerciseName?: string;
  muscleGroup?: string;
  action: RecAction;
  nextWeightKg: number | null;
  targetReps: number | null;
  targetRepRange: { min: number; max: number } | null;
  targetSets: number | null;
  confidence: Confidence;
  reasons: string[];
  evidence: EvidencePoint[];
  sessionsAnalysed: number;
  progressionDetected: boolean;
  equipmentKind: EquipmentKind;
  incrementKg: number | null;
  basisDate?: string;
  stalled?: boolean;
  substitutions?: Substitution[];
}

export interface WeeklyHardSetsData {
  windowDays: number; from: string; to: string; totalHardSets: number;
  byMuscle: Array<{ muscle: string; hardSets: number; primarySets: number; secondarySets: number; unknownIntensitySets: number }>;
  unknownIntensityShare: number; flagged: boolean; method: string;
}

export interface RecommendationsResponse {
  plan: 'free' | 'pro';
  date: string;
  activePlan: { id: string; title: string } | null;
  recommendations: RecItem[];
  method?: string;
  proLocked: string[];
  stalledLifts?: Array<{ exerciseId: string; exerciseName?: string; sessionsAnalysed: number; reasons: string[]; substitutions?: Substitution[] }>;
  deloadAdvice?: Array<{ exerciseId: string; exerciseName?: string; nextWeightKg: number | null; targetSets: number | null; reasons: string[] }>;
  weeklyHardSets?: WeeklyHardSetsData;
  explanation?: string | null;
  explanationSource?: 'ai' | 'deterministic';
}

export interface HistoryResponse { items: RecItem[]; nextBefore: string | null }

export interface ReadinessData {
  date: string;
  plan: 'free' | 'pro';
  status: ReadinessStatus;
  guidance: ReadinessGuidance;
  reasons: string[];
  basis: { hasCheckIn: boolean; hasHistory: boolean; plannedMuscles: string[] };
  disclaimer: string;
  proLocked: string[];
  perMuscle?: PerMuscleReadiness[];
  suggestedMuscles?: string[];
}

/** Answers saved for the day, as returned with readiness. */
export interface SavedCheckIn { soreness: Record<string, number>; fatigue: number; sleepHours?: number | null }
export interface CheckInPayload { soreness: Record<string, number>; fatigue: number; sleepHours?: number }

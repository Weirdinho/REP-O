/** Shared (server, web, mobile) types for cardio tracking. */

export type CardioActivity =
  | 'running'
  | 'walking'
  | 'treadmill'
  | 'cycling'
  | 'stationary_cycling'
  | 'elliptical'
  | 'stair_climber'
  | 'rowing'
  | 'swimming'
  | 'jump_rope'
  | 'hiking'
  | 'other';

export interface CardioActivityInfo {
  id: CardioActivity;
  label: string;
  /** Distance is meaningful for this activity. */
  usesDistance: boolean;
  /** Incline / elevation fields apply. */
  usesIncline: boolean;
  usesElevation: boolean;
  /** Outdoors, so GPS tracking can be offered. */
  gpsCapable: boolean;
  /** "pace" = min per km, "speed" = km per h. */
  paceStyle: 'pace' | 'speed' | 'none';
  /** Used to check entered distances are physically plausible (km per hour). */
  maxPlausibleKmh: number;
}

export const CARDIO_ACTIVITIES: CardioActivityInfo[] = [
  { id: 'running', label: 'Running', usesDistance: true, usesIncline: false, usesElevation: true, gpsCapable: true, paceStyle: 'pace', maxPlausibleKmh: 26 },
  { id: 'walking', label: 'Walking', usesDistance: true, usesIncline: false, usesElevation: true, gpsCapable: true, paceStyle: 'pace', maxPlausibleKmh: 9 },
  { id: 'treadmill', label: 'Treadmill', usesDistance: true, usesIncline: true, usesElevation: false, gpsCapable: false, paceStyle: 'pace', maxPlausibleKmh: 26 },
  { id: 'cycling', label: 'Cycling', usesDistance: true, usesIncline: false, usesElevation: true, gpsCapable: true, paceStyle: 'speed', maxPlausibleKmh: 60 },
  { id: 'stationary_cycling', label: 'Stationary bike', usesDistance: true, usesIncline: false, usesElevation: false, gpsCapable: false, paceStyle: 'speed', maxPlausibleKmh: 60 },
  { id: 'elliptical', label: 'Elliptical', usesDistance: true, usesIncline: true, usesElevation: false, gpsCapable: false, paceStyle: 'speed', maxPlausibleKmh: 25 },
  { id: 'stair_climber', label: 'Stair climber', usesDistance: false, usesIncline: false, usesElevation: true, gpsCapable: false, paceStyle: 'none', maxPlausibleKmh: 0 },
  { id: 'rowing', label: 'Rowing', usesDistance: true, usesIncline: false, usesElevation: false, gpsCapable: false, paceStyle: 'pace', maxPlausibleKmh: 22 },
  { id: 'swimming', label: 'Swimming', usesDistance: true, usesIncline: false, usesElevation: false, gpsCapable: false, paceStyle: 'pace', maxPlausibleKmh: 8 },
  { id: 'jump_rope', label: 'Jump rope', usesDistance: false, usesIncline: false, usesElevation: false, gpsCapable: false, paceStyle: 'none', maxPlausibleKmh: 0 },
  { id: 'hiking', label: 'Hiking', usesDistance: true, usesIncline: false, usesElevation: true, gpsCapable: true, paceStyle: 'pace', maxPlausibleKmh: 9 },
  { id: 'other', label: 'Other cardio', usesDistance: true, usesIncline: false, usesElevation: false, gpsCapable: false, paceStyle: 'none', maxPlausibleKmh: 60 },
];

/** How the numbers got into the app. */
export type CardioTrackingMethod = 'manual' | 'timer' | 'gps' | 'device';
/** Where a single value came from. Never mix these up in the UI. */
export type ValueSource = 'entered' | 'recorded' | 'estimated';

export interface CardioSession {
  id: string;
  activity: CardioActivity;
  /** ISO timestamp the session started. */
  startedAt: string;
  /** YYYY-MM-DD in the person's own timezone at start. */
  date: string;
  durationSec: number;
  /** Seconds the timer was paused (included in elapsed, not in durationSec). */
  pausedSec?: number;
  distanceKm?: number;
  /** Seconds per km; derived on the server from distance and duration. */
  paceSecPerKm?: number;
  /** km/h, derived. */
  speedKmh?: number;
  inclinePercent?: number;
  elevationGainM?: number;
  calories?: number;
  /** "estimated" calories come from a MET formula using the profile weight. */
  caloriesSource?: ValueSource;
  distanceSource?: ValueSource;
  durationSource: ValueSource;
  method: CardioTrackingMethod;
  /** Counts toward challenges and leaderboards: app-timed or device-recorded, never a typed-in session. */
  verified: boolean;
  notes: string;
  /** Reserved for native health integrations (Apple Health, Health Connect). Unique per user when present. */
  externalId?: string;
  createdAt: string;
}

export interface CardioGoals {
  weeklyDistanceKm?: number;
  weeklyMinutes?: number;
  weeklySessions?: number;
}

export interface CardioPeriodSummary {
  sessions: number;
  minutes: number;
  distanceKm: number;
  calories: number;
}

export interface CardioSummary {
  week: CardioPeriodSummary;
  previousWeek: CardioPeriodSummary;
  month: CardioPeriodSummary;
  previousMonth: CardioPeriodSummary;
  goals: CardioGoals;
  /** 0-1 progress of this week against each goal that is set. */
  goalProgress: { distance?: number; minutes?: number; sessions?: number };
  /** Last 12 weeks, oldest first: weekStart (YYYY-MM-DD, Monday), minutes, distanceKm, sessions. */
  weekly: Array<{ weekStart: string; minutes: number; distanceKm: number; sessions: number }>;
}

/** Pro: advanced cardio analytics. */
export interface CardioAnalytics {
  byActivity: Array<{ activity: CardioActivity; sessions: number; minutes: number; distanceKm: number }>;
  /** Best efforts from recorded distance (running/walking/cycling...). */
  personalBests: Array<{ activity: CardioActivity; label: string; value: number; unit: 'min/km' | 'km/h' | 'km' | 'min'; sessionId: string; date: string }>;
  /** Per activity trend of pace or speed, oldest first, last 30 sessions with distance. */
  paceTrend: Array<{ activity: CardioActivity; points: Array<{ date: string; paceSecPerKm?: number; speedKmh?: number; distanceKm: number }> }>;
  /** Average weekly minutes for the last 4 weeks vs the 4 before. */
  fourWeekChange: { currentAvgMinutes: number; previousAvgMinutes: number };
}

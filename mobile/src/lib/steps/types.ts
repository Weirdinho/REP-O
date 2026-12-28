import type { StepDayTotal } from '@shared/utils/stepSync';

/** What the Steps card needs to know, whichever platform is underneath. */
export type PlatformState =
  | 'unsupported' // web, or a platform with no health store
  | 'unavailable' // HealthKit missing, Health Connect not installed, or the native module is not in this build (Expo Go)
  | 'update_required' // Health Connect app needs an update
  | 'needs_permission' // available, permission not yet asked or not granted
  | 'ready';

export type PlatformId = 'healthkit' | 'health_connect';

/** The one interface the rest of REPWISE talks to. Each platform implements it; neither leaks into the UI. */
export interface StepPlatform {
  id: PlatformId;
  /** "Apple Health" or "Health Connect". */
  label: string;
  state(): Promise<PlatformState>;
  /** Shows the system permission prompt. Resolves true when step access is (now) allowed as far as the platform will say. */
  requestPermission(): Promise<boolean>;
  /**
   * Daily totals for the given local calendar dates (oldest first), cut at the device's local midnight and aggregated by the
   * platform itself, which resolves overlapping sources. Never sums raw records. Dates with no data are returned as 0.
   */
  readDailyTotals(dates: string[]): Promise<StepDayTotal[]>;
  /** Opens the place where the person can review or revoke access. */
  openManage(): void;
}

export class StepPlatformError extends Error {
  code: 'permission' | 'unavailable' | 'failed';
  constructor(code: 'permission' | 'unavailable' | 'failed', message: string) {
    super(message);
    this.code = code;
  }
}

import { Platform, TurboModuleRegistry } from 'react-native';
import type { StepDayTotal } from '@shared/utils/stepSync';
import { startOfLocalDay, startOfNextLocalDay } from './dates';
import { StepPlatformError, type PlatformState, type StepPlatform } from './types';

const STEPS_READ = { accessType: 'read', recordType: 'Steps' } as const;

let cached: typeof import('react-native-health-connect') | null | undefined;

/** Loaded only when the native Health Connect module is in this build (it is not in Expo Go or older development builds). */
function hc(): typeof import('react-native-health-connect') | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS !== 'android') return null;
  try {
    if (!TurboModuleRegistry.get('HealthConnect')) return null;
    cached = require('react-native-health-connect');
  } catch {
    cached = null;
  }
  return cached ?? null;
}

let initialised = false;
async function init(m: NonNullable<ReturnType<typeof hc>>): Promise<boolean> {
  if (initialised) return true;
  initialised = await m.initialize();
  return initialised;
}

export const healthConnect: StepPlatform = {
  id: 'health_connect',
  label: 'Health Connect',
  async state(): Promise<PlatformState> {
    const m = hc();
    if (!m) return 'unavailable';
    try {
      const status = await m.getSdkStatus();
      // Android 14 and later ship Health Connect with the system. Android 9 to 13 need the Health Connect app from Google Play.
      if (status === m.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'update_required';
      if (status !== m.SdkAvailabilityStatus.SDK_AVAILABLE) return 'unavailable';
      if (!(await init(m))) return 'unavailable';
      const granted = await m.getGrantedPermissions();
      return granted.some((p) => p.recordType === 'Steps' && p.accessType === 'read') ? 'ready' : 'needs_permission';
    } catch {
      return 'unavailable';
    }
  },
  async requestPermission() {
    const m = hc();
    if (!m) throw new StepPlatformError('unavailable', 'Health Connect is not available in this build of the app.');
    try {
      if (!(await init(m))) throw new StepPlatformError('unavailable', 'Health Connect could not be started.');
      const granted = await m.requestPermission([STEPS_READ]);
      return granted.some((p) => p.recordType === 'Steps');
    } catch (e) {
      if (e instanceof StepPlatformError) throw e;
      throw new StepPlatformError('failed', e instanceof Error ? e.message : 'Health Connect did not respond.');
    }
  },
  async readDailyTotals(dates: string[]): Promise<StepDayTotal[]> {
    const m = hc();
    if (!m) throw new StepPlatformError('unavailable', 'Health Connect is not available in this build of the app.');
    if (dates.length === 0) return [];
    try {
      if (!(await init(m))) throw new StepPlatformError('unavailable', 'Health Connect could not be started.');
      // Health Connect's own aggregation merges overlapping records using the person's data-source priority. The native layer
      // slices the range into whole local days in the device's zone, so we pass local midnights and read one total per day.
      const groups = await m.aggregateGroupByPeriod({
        recordType: 'Steps',
        timeRangeFilter: { operator: 'between', startTime: startOfLocalDay(dates[0]).toISOString(), endTime: startOfNextLocalDay(dates[dates.length - 1]).toISOString() },
        timeRangeSlicer: { period: 'DAYS', length: 1 },
      });
      const byDate = new Map<string, number>();
      for (const g of groups) byDate.set(String(g.startTime).slice(0, 10), Math.round(g.result.COUNT_TOTAL ?? 0));
      return dates.map((date) => ({ date, steps: byDate.get(date) ?? 0 }));
    } catch (e) {
      if (e instanceof StepPlatformError) throw e;
      const msg = e instanceof Error ? e.message : 'Could not read steps from Health Connect.';
      // A revoked permission surfaces as a SecurityException from the native side.
      throw new StepPlatformError(/permission|security/i.test(msg) ? 'permission' : 'failed', msg);
    }
  },
  openManage() {
    const m = hc();
    try {
      m?.openHealthConnectDataManagement();
    } catch {
      try {
        m?.openHealthConnectSettings();
      } catch {
        // Nothing more can be done from here.
      }
    }
  },
};

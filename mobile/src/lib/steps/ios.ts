import { Platform } from 'react-native';
import { Linking } from 'react-native';
import type { StepDayTotal } from '@shared/utils/stepSync';
import { startOfLocalDay, ymd } from './dates';
import { StepPlatformError, type PlatformState, type StepPlatform } from './types';

const STEPS = 'HKQuantityTypeIdentifierStepCount' as const;

/** The module is loaded lazily so Expo Go and web builds, which do not contain it, simply report "unavailable". */
function hk(): typeof import('@kingstinct/react-native-healthkit') | null {
  if (Platform.OS !== 'ios') return null;
  try {
    return require('@kingstinct/react-native-healthkit');
  } catch {
    return null;
  }
}

export const healthKit: StepPlatform = {
  id: 'healthkit',
  label: 'Apple Health',
  async state(): Promise<PlatformState> {
    const m = hk();
    if (!m) return 'unavailable';
    try {
      if (!(await m.isHealthDataAvailableAsync())) return 'unavailable';
      // Apple deliberately hides whether READ access was granted. All we can learn is whether the prompt still needs to be shown.
      const need = await m.getRequestStatusForAuthorization({ toRead: [STEPS] });
      return need === 1 /* shouldRequest */ ? 'needs_permission' : 'ready';
    } catch {
      return 'unavailable';
    }
  },
  async requestPermission() {
    const m = hk();
    if (!m) throw new StepPlatformError('unavailable', 'Apple Health is not available in this build of the app.');
    try {
      // Read-only, steps only. No write access and no other data types are requested.
      await m.requestAuthorization({ toRead: [STEPS] });
      return true;
    } catch (e) {
      throw new StepPlatformError('failed', e instanceof Error ? e.message : 'Apple Health did not respond.');
    }
  },
  async readDailyTotals(dates: string[]): Promise<StepDayTotal[]> {
    const m = hk();
    if (!m) throw new StepPlatformError('unavailable', 'Apple Health is not available in this build of the app.');
    if (dates.length === 0) return [];
    const first = startOfLocalDay(dates[0]);
    try {
      // A statistics collection query is Apple's own aggregation: where an iPhone and an Apple Watch both counted the same
      // steps, HealthKit resolves the overlap using the person's source priority, so nothing is double counted here.
      const rows = await m.queryStatisticsCollectionForQuantity(STEPS, ['cumulativeSum'], first, { day: 1 }, { filter: { date: { startDate: first, endDate: new Date() } }, unit: 'count' });
      const byDate = new Map<string, number>();
      for (const r of rows) if (r.startDate) byDate.set(ymd(new Date(r.startDate)), Math.round(r.sumQuantity?.quantity ?? 0));
      return dates.map((date) => ({ date, steps: byDate.get(date) ?? 0 }));
    } catch (e) {
      throw new StepPlatformError('failed', e instanceof Error ? e.message : 'Could not read steps from Apple Health.');
    }
  },
  openManage() {
    // iOS has no deep link to Health's Data Access screen. The app's own Settings page is the closest supported place.
    void Linking.openURL('app-settings:').catch(() => undefined);
  },
};

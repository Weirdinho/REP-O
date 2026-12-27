/**
 * Foreground-only GPS tracking for a cardio session (expo-location watchPositionAsync; no background location).
 * Never asks for permission itself: the start flow already did, after the explainer. If permission is missing it reports a problem
 * so the screen can offer Settings or the timer fallback.
 */
import { useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { activityInfo, createGpsAccumulator } from '@shared/utils/cardioMath';
import type { CardioActivity } from '@shared/types/cardio';
import { GPS_MAX_ACCURACY_M, gpsFixFromLocation, type GpsProblem } from '@shared/utils/cardioForm';

export interface GpsStatus {
  watching: boolean;
  accuracy?: number;
  lastFixAt?: number;
  startedWatchAt: number;
  problem: GpsProblem | null;
  /** The person can open system Settings to fix it. */
  canOpenSettings: boolean;
}

const IDLE: GpsStatus = { watching: false, startedWatchAt: 0, problem: null, canOpenSettings: false };

export function useGpsTracker(opts: {
  /** True while a GPS-method session is running (not paused, not finished). */
  enabled: boolean;
  activity: CardioActivity;
  /** Distance and elevation already recorded when tracking (re)starts, so pauses keep the total. */
  getBase: () => { distanceKm: number; elevationGainM: number };
  onUpdate: (distanceKm: number, elevationGainM: number) => void;
}): GpsStatus {
  const { enabled, activity } = opts;
  const [status, setStatus] = useState<GpsStatus>(IDLE);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    if (!enabled) {
      setStatus((s) => ({ ...s, watching: false }));
      return;
    }
    let cancelled = false;
    let sub: Location.LocationSubscription | null = null;
    const fail = (problem: GpsProblem, canOpenSettings = false) => {
      if (!cancelled) setStatus({ watching: false, startedWatchAt: Date.now(), problem, canOpenSettings });
    };

    (async () => {
      try {
        if (!(await Location.hasServicesEnabledAsync())) return fail('services_off', true);
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.status !== 'granted') return fail(perm.canAskAgain ? 'denied' : 'blocked', !perm.canAskAgain);
        if (cancelled) return;
        const { distanceKm: baseKm, elevationGainM: baseElev } = optsRef.current.getBase();
        const acc = createGpsAccumulator(activityInfo(activity).maxPlausibleKmh || 30);
        const startedWatchAt = Date.now();
        setStatus({ watching: true, startedWatchAt, problem: null, canOpenSettings: false });
        const s = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 3 },
          (loc) => {
            if (cancelled) return;
            const fix = gpsFixFromLocation(loc.coords, loc.timestamp);
            acc.add(fix);
            const weak = fix.accuracy !== undefined && fix.accuracy > GPS_MAX_ACCURACY_M;
            setStatus((cur) => ({ ...cur, watching: true, accuracy: fix.accuracy, lastFixAt: Date.now(), problem: weak ? 'weak' : null }));
            optsRef.current.onUpdate(baseKm + acc.distanceKm, baseElev + acc.elevationGainM);
          },
          () => fail('unavailable')
        );
        if (cancelled) s.remove();
        else sub = s;
      } catch {
        fail('unavailable');
      }
    })();

    return () => {
      cancelled = true;
      try {
        sub?.remove();
      } catch {
        // already removed
      }
      sub = null;
    };
  }, [enabled, activity]);

  return status;
}

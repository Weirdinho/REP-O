import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MapPin, Pause, Play, Square, Timer as TimerIcon } from 'lucide-react';
import { activityInfo, createGpsAccumulator, deriveMetrics, formatPace } from '../../utils/cardioMath';
import {
  formatClock, gpsErrorMessage, movingSec, pauseActive, pausedSec, resumeActive, saveActive,
} from '../../utils/cardioClient';
import type { ActiveCardio } from '../../utils/cardioClient';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED } from '../nutrition/ui';
import { SourceTag } from './shared';

export interface FinishedSession {
  active: ActiveCardio;
  movingSec: number;
  pausedSec: number;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export const ActiveSession: React.FC<{
  active: ActiveCardio;
  setActive: (s: ActiveCardio) => void;
  /** True when the page was refreshed mid-session. */
  recovered: boolean;
  onFinish: (f: FinishedSession) => void;
  onDiscard: () => void;
}> = ({ active, setActive, recovered, onFinish, onDiscard }) => {
  const info = activityInfo(active.activity);
  const [now, setNow] = useState(() => Date.now());
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [tooShort, setTooShort] = useState(false);
  const [gps, setGps] = useState<{ accuracy?: number; lastFixAt?: number; error?: { text: string; fatal: boolean }; watching: boolean }>({ watching: false });
  const activeRef = useRef(active);
  activeRef.current = active;
  const watchId = useRef<number | null>(null);
  const acc = useRef<ReturnType<typeof createGpsAccumulator> | null>(null);
  const baseKm = useRef(0);
  const baseElev = useRef(0);
  const startedWatchAt = useRef(0);
  const [announce, setAnnounce] = useState('');

  // Persist so a refresh can recover the session.
  useEffect(() => {
    saveActive(active);
  }, [active]);

  // Re-render from timestamps; the displayed time is always derived from Date.now(), never counted.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  // Guard against accidental close while a session is running.
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, []);

  // Wake lock (best effort).
  useEffect(() => {
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
        if (!wl || document.visibilityState !== 'visible') return;
        const s = await wl.request('screen');
        if (cancelled) void s.release().catch(() => undefined);
        else sentinel = s;
      } catch {
        /* not supported or refused: the session keeps working */
      }
    };
    void request();
    const onVis = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release().catch(() => undefined);
    };
  }, []);

  const stopWatch = useCallback(() => {
    if (watchId.current !== null) {
      try {
        navigator.geolocation.clearWatch(watchId.current);
      } catch {
        /* ignore */
      }
      watchId.current = null;
    }
    setGps((g) => ({ ...g, watching: false }));
  }, []);

  const startWatch = useCallback(() => {
    if (watchId.current !== null) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGps({ watching: false, error: gpsErrorMessage(0) });
      return;
    }
    const cur = activeRef.current;
    baseKm.current = cur.distanceKm;
    baseElev.current = cur.elevationGainM;
    acc.current = createGpsAccumulator(activityInfo(cur.activity).maxPlausibleKmh || 30);
    startedWatchAt.current = Date.now();
    setGps({ watching: true });
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        const c = activeRef.current;
        if (c.pausedAtMs !== null || !acc.current) return;
        const { latitude, longitude, accuracy, altitude } = pos.coords;
        acc.current.add({ lat: latitude, lon: longitude, accuracy, altitude, at: pos.timestamp || Date.now() });
        const distanceKm = baseKm.current + acc.current.distanceKm;
        const elevationGainM = baseElev.current + acc.current.elevationGainM;
        setGps({ watching: true, accuracy, lastFixAt: Date.now() });
        if (distanceKm !== c.distanceKm || elevationGainM !== c.elevationGainM) setActive({ ...c, distanceKm, elevationGainM });
      },
      (err) => {
        const m = gpsErrorMessage(err.code);
        setGps((g) => ({ ...g, error: m, watching: !m.fatal }));
        if (m.fatal) {
          if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
          watchId.current = null;
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  }, [setActive]);

  // Start GPS when a GPS session opens. A fresh session was just consented to; a recovered one only restarts if permission is already granted.
  useEffect(() => {
    if (active.method !== 'gps') return;
    let off = false;
    if (!recovered) {
      if (active.pausedAtMs === null) startWatch();
    } else if (active.pausedAtMs === null) {
      const perms = (navigator as unknown as { permissions?: { query: (d: { name: 'geolocation' }) => Promise<{ state: string }> } }).permissions;
      perms?.query({ name: 'geolocation' }).then((r) => {
        if (!off && r.state === 'granted') startWatch();
      }).catch(() => undefined);
    }
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => stopWatch, [stopWatch]);

  const paused = active.pausedAtMs !== null;
  const moving = movingSec(active, now);
  const distance = active.distanceKm;
  const m = deriveMetrics(moving, distance >= 0.02 ? distance : undefined);

  const togglePause = () => {
    const t = Date.now();
    if (paused) {
      setActive(resumeActive(active, t));
      setAnnounce('Resumed');
      if (active.method === 'gps' && !gps.error?.fatal) startWatch();
    } else {
      setActive(pauseActive(active, t));
      setAnnounce('Paused');
      stopWatch();
    }
  };

  const finish = () => {
    const t = Date.now();
    const closed = paused ? active : pauseActive(active, t);
    const sec = movingSec(closed, t);
    if (sec < 60) {
      setTooShort(true);
      return;
    }
    stopWatch();
    onFinish({ active: closed, movingSec: sec, pausedSec: pausedSec(closed, t) });
  };

  const fallbackToTimer = () => {
    stopWatch();
    setGps({ watching: false });
    setActive({ ...activeRef.current, method: 'timer' });
  };

  const noFix = active.method === 'gps' && gps.watching && !paused && !gps.error && now - (gps.lastFixAt ?? startedWatchAt.current) > 20_000;
  const weak = active.method === 'gps' && gps.accuracy !== undefined && gps.accuracy > 30 && !paused;

  return (
    <section data-fab-hide className={`${CARD} p-5 sm:p-8 space-y-6`} aria-labelledby="active-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className={`flex items-center gap-1.5 text-xs font-medium ${MUTED}`}>
            {active.method === 'gps' ? <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> : <TimerIcon className="h-3.5 w-3.5" aria-hidden="true" />}
            {active.method === 'gps' ? 'GPS session' : 'Timer session'}
          </p>
          <h2 id="active-heading" className="font-display text-xl font-bold">{info.label}</h2>
        </div>
        <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${paused ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-[#B7F36B]/20 text-[#2f5d0a] dark:text-[#B7F36B]'}`}>
          {paused ? 'Paused' : 'Running'}
        </span>
      </div>

      <div className="text-center">
        <p role="timer" aria-label={`Elapsed time ${formatClock(moving)}`} className="font-mono-tabular text-6xl sm:text-8xl font-bold tracking-tight">
          {formatClock(moving)}
        </p>
        <p className={`mt-1 text-xs ${MUTED}`}>Moving time{pausedSec(active, now) > 0 ? ` · paused ${formatClock(pausedSec(active, now))}` : ''}</p>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>

      {active.method === 'gps' && (
        <div className="grid grid-cols-3 gap-3 rounded-xl border border-black/8 dark:border-white/10 p-3 text-center">
          <div>
            <p className={`text-xs ${MUTED}`}>Distance</p>
            <p className="font-mono-tabular text-lg font-bold whitespace-nowrap">{distance.toFixed(2)}<span className="text-xs font-semibold"> km</span></p>
            <SourceTag source="recorded" />
          </div>
          <div>
            <p className={`text-xs ${MUTED}`}>{info.paceStyle === 'speed' ? 'Speed' : 'Pace'}</p>
            <p className="font-mono-tabular text-lg font-bold whitespace-nowrap">
              {m.paceSecPerKm ? (info.paceStyle === 'speed' ? m.speedKmh?.toFixed(1) : formatPace(m.paceSecPerKm)) : '–'}
              <span className="text-xs font-semibold"> {info.paceStyle === 'speed' ? 'km/h' : '/km'}</span>
            </p>
          </div>
          <div>
            <p className={`text-xs ${MUTED}`}>Elevation</p>
            <p className="font-mono-tabular text-lg font-bold whitespace-nowrap">{Math.round(active.elevationGainM)}<span className="text-xs font-semibold"> m</span></p>
          </div>
        </div>
      )}

      {active.method === 'gps' && (
        <div className="space-y-2" aria-live="polite">
          {gps.error && (
            <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs space-y-2">
              <p>{gps.error.text}</p>
              {gps.error.fatal && (
                <button type="button" onClick={fallbackToTimer} className={BTN_GHOST}>Continue with timer only</button>
              )}
            </div>
          )}
          {!gps.error && weak && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              Weak GPS signal (accuracy about ±{Math.round(gps.accuracy ?? 0)} m). Distance is not counted until the signal improves.
            </p>
          )}
          {!gps.error && noFix && !weak && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              Still waiting for a GPS signal. Try moving outdoors with a clear view of the sky.
            </p>
          )}
          {!gps.error && !gps.watching && !paused && (
            <div className="rounded-xl border border-black/10 dark:border-white/12 px-3 py-2.5 text-xs space-y-2">
              <p>{recovered ? 'The page was refreshed, so GPS stopped. The distance recorded before that is kept; distance covered in the gap is not counted.' : 'GPS is not running.'}</p>
              <button type="button" onClick={startWatch} className={BTN_GHOST}>Restart GPS</button>
            </div>
          )}
          {!gps.error && gps.watching && !weak && !noFix && !paused && (
            <p className={`text-xs ${MUTED}`}>
              {gps.lastFixAt ? `GPS signal good (about ±${Math.round(gps.accuracy ?? 0)} m).` : 'Looking for GPS signal…'}
            </p>
          )}
          {!gps.error && !paused && (
            <button type="button" onClick={fallbackToTimer} className="text-xs underline text-[#5A635C] dark:text-[#929B94]">
              Stop GPS and continue with timer only
            </button>
          )}
        </div>
      )}

      {recovered && active.method === 'timer' && (
        <p className={`rounded-xl border border-black/10 dark:border-white/12 px-3 py-2 text-xs ${MUTED}`}>Session recovered after a refresh. Time kept counting from when you started.</p>
      )}

      {tooShort && (
        <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
          Sessions shorter than 1 minute cannot be saved. Keep going, or discard this session.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={togglePause} className={`${BTN_GHOST} !min-h-[56px] !px-6 !text-sm`}>
          {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button type="button" onClick={finish} className={`${BTN_PRIMARY} !min-h-[56px] !px-8`}>
          <Square className="h-4 w-4" aria-hidden="true" /> Finish
        </button>
      </div>

      <div className="text-center">
        {confirmDiscard ? (
          <div className="inline-flex flex-wrap items-center justify-center gap-2 text-xs">
            <span>Discard this session without saving?</span>
            <button type="button" onClick={onDiscard} className="min-h-[44px] rounded-xl border border-red-500/50 px-3 font-semibold text-red-700 dark:text-red-300">Discard</button>
            <button type="button" onClick={() => setConfirmDiscard(false)} className={BTN_GHOST}>Keep going</button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmDiscard(true)} className={`min-h-[44px] px-3 text-xs underline ${MUTED}`}>Discard session</button>
        )}
      </div>
    </section>
  );
};

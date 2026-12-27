import { useCallback, useEffect, useRef, useState } from 'react';

const MUTE_KEY = 'repwise.circuit.muted';

const readMuted = (): boolean => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};

type WakeLockLike = { release: () => Promise<void> };

/**
 * Sound (Web Audio oscillator), vibration and screen wake lock for the circuit runner.
 * Everything is optional: unsupported or blocked APIs are ignored and never throw.
 */
export function useCircuitCues(active: boolean) {
  const [muted, setMutedState] = useState<boolean>(readMuted);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const ctxRef = useRef<AudioContext | null>(null);

  const setMuted = useCallback((m: boolean) => {
    setMutedState(m);
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      // storage unavailable: the choice just lasts for this session
    }
  }, []);

  /** Create/resume the audio context. Call from a click handler so browsers allow sound. */
  const unlock = useCallback(() => {
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      if (!ctxRef.current) ctxRef.current = new Ctor();
      if (ctxRef.current.state === 'suspended') void ctxRef.current.resume().catch(() => undefined);
    } catch {
      // audio unsupported
    }
  }, []);

  const beep = useCallback((freq = 880, ms = 120) => {
    if (mutedRef.current) return;
    try {
      const ctx = ctxRef.current;
      if (!ctx || ctx.state !== 'running') return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + ms / 1000 + 0.02);
    } catch {
      // ignore
    }
  }, []);

  const vibrate = useCallback((pattern: number | number[]) => {
    if (mutedRef.current) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
    } catch {
      // ignore
    }
  }, []);

  /** 3-2-1 countdown tick. */
  const countdownCue = useCallback(() => {
    beep(660, 100);
    vibrate(40);
  }, [beep, vibrate]);

  /** Start/change of phase. */
  const phaseCue = useCallback(() => {
    beep(1040, 260);
    vibrate([120, 60, 120]);
  }, [beep, vibrate]);

  // Keep the screen awake while a circuit is running.
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockLike | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<WakeLockLike> } }).wakeLock;
        if (!wl) return;
        const l = await wl.request('screen');
        if (cancelled) void l.release().catch(() => undefined);
        else lock = l;
      } catch {
        // denied or unsupported
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void request();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      try {
        void lock?.release().catch(() => undefined);
      } catch {
        // ignore
      }
    };
  }, [active]);

  useEffect(
    () => () => {
      try {
        void ctxRef.current?.close().catch(() => undefined);
      } catch {
        // ignore
      }
    },
    []
  );

  return { muted, setMuted, unlock, countdownCue, phaseCue };
}

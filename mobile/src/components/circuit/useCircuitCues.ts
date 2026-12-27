/** Haptic + vibration cues for the circuit runner. There is no audio library in this app, so there is no sound. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';
import { loadPref, savePref } from '@/lib/storage';

const MUTE_PREF = 'circuit_muted';

export function useCircuitCues() {
  const [muted, setMutedState] = useState(false);
  const mutedRef = useRef(false);
  mutedRef.current = muted;

  useEffect(() => {
    let off = false;
    void loadPref(MUTE_PREF).then((v) => { if (!off && v === '1') setMutedState(true); });
    return () => { off = true; };
  }, []);

  const setMuted = useCallback((m: boolean) => {
    setMutedState(m);
    void savePref(MUTE_PREF, m ? '1' : '0');
  }, []);

  /** 3-2-1 countdown tick. */
  const countdownCue = useCallback(() => {
    if (mutedRef.current || Platform.OS === 'web') return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  /** Start or change of phase (work, rest, next round). */
  const phaseCue = useCallback(() => {
    if (mutedRef.current || Platform.OS === 'web') return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (Platform.OS === 'android') {
      try { Vibration.vibrate([0, 120, 60, 120]); } catch { /* vibration unavailable */ }
    }
  }, []);

  return { muted, setMuted, countdownCue, phaseCue };
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { errorMessage } from '@/lib/api';
import { localToday } from '@/lib/steps/dates';
import { stepPlatform, type PlatformState } from '@/lib/steps';
import { connectSteps, disconnectSteps, fetchStepStatus, loadStepCache, saveStepGoal, syncSteps, type ServerStepStatus } from '@/lib/steps/sync';
import { EMPTY_CACHE, summariseSteps, type StepCache } from '@shared/utils/stepSync';

export type StepsView = 'loading' | 'unsupported' | 'unavailable' | 'update_required' | 'off' | 'revoked' | 'ready';

/** Everything the Steps card and screen need. Numbers come from the phone's cache first, so they show instantly and offline. */
export function useSteps() {
  const platform = stepPlatform();
  const [cache, setCache] = useState<StepCache>(EMPTY_CACHE);
  const [status, setStatus] = useState<ServerStepStatus | null>(null);
  const [pstate, setPstate] = useState<PlatformState | null>(platform ? null : 'unsupported');
  const [loaded, setLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [noData, setNoData] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const refresh = useCallback(async (force = false) => {
    if (!platform) { setLoaded(true); return; }
    setError(null);
    const [c, ps] = await Promise.all([loadStepCache(), platform.state()]);
    if (!alive.current) return;
    setCache(c); setPstate(ps);
    let st: ServerStepStatus | null = null;
    try { st = await fetchStepStatus(); if (alive.current) { setStatus(st); setOffline(false); } } catch { if (alive.current) setOffline(true); }
    if (alive.current) setLoaded(true);
    if (st?.consent && ps === 'ready') {
      setSyncing(true);
      const r = await syncSteps({ force });
      if (!alive.current) return;
      setSyncing(false);
      setCache(await loadStepCache());
      setOffline(!r.uploaded);
      setNoData(r.readAllZero);
      if (r.xp > 0) setNote(`+${r.xp} XP for your steps`);
      if (!r.ok && r.error && r.uploaded) setError(r.error);
    }
  }, [platform]);

  useEffect(() => {
    void refresh(false);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void refresh(false); });
    return () => sub.remove();
  }, [refresh]);

  const connect = useCallback(async () => {
    setBusy(true); setError(null);
    try {
      const r = await connectSteps();
      if (!r.ok) setError(r.error ?? 'Could not connect.');
      else {
        if (r.result?.xp) setNote(`+${r.result.xp} XP for your steps`);
        setNoData(Boolean(r.result?.readAllZero));
      }
      await refresh(false);
    } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  }, [refresh]);

  const disconnect = useCallback(async () => {
    setBusy(true); setError(null);
    try { await disconnectSteps(); setCache(EMPTY_CACHE); await refresh(false); } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  }, [refresh]);

  const setGoal = useCallback(async (goal: number) => {
    setBusy(true); setError(null);
    try { setStatus(await saveStepGoal(goal)); } catch (e) { setError(errorMessage(e)); }
    setBusy(false);
  }, []);

  const view: StepsView = !platform ? 'unsupported' : !loaded ? 'loading' : pstate === 'unavailable' ? 'unavailable' : pstate === 'update_required' ? 'update_required' : !status?.consent ? 'off' : pstate === 'needs_permission' ? 'revoked' : 'ready';
  const goal = status?.goal ?? 8000;
  const summary = useMemo(() => summariseSteps(cache.days, goal, localToday()), [cache, goal]);
  return { view, platformLabel: platform?.label ?? '', summary, goal, status, syncing, busy, error, note, offline, noData, connect, disconnect, setGoal, refresh, openManage: () => platform?.openManage(), hasData: Object.keys(cache.days).length > 0 };
}

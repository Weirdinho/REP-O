import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../utils/api';
import { lastAnswer } from '../../utils/answers';
import { buildMapQuery, type MapQuery, type MuscleDetailResponse, type MuscleMapResponse } from '../../utils/muscleMapClient';
import type { FineMuscleId } from '../../data/anatomy/muscles';

const REFOCUS_MIN_MS = 4000;

/** Bumps a counter when the tab becomes visible again or the window regains focus (throttled), so the map is never stale. */
function useRefocusNonce(): number {
  const [n, setN] = useState(0);
  const last = useRef(Date.now());
  useEffect(() => {
    const bump = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - last.current < REFOCUS_MIN_MS) return;
      last.current = Date.now();
      setN((v) => v + 1);
    };
    document.addEventListener('visibilitychange', bump);
    window.addEventListener('focus', bump);
    return () => {
      document.removeEventListener('visibilitychange', bump);
      window.removeEventListener('focus', bump);
    };
  }, []);
  return n;
}

interface Fetched<T> {
  data: T | null;
  error: string | null;
  /** True while a request is in flight, including refetches (the previous data stays in `data`). */
  loading: boolean;
  retry: () => void;
}

/**
 * GET /api/progress/muscle-map. Refetches when the period/range changes, when `refreshKey` changes (sessions were added
 * or edited) and when the tab regains focus. The previous response stays available while refetching or after an error.
 */
export function useMuscleMap(query: MapQuery | null, refreshKey: string): Fetched<MuscleMapResponse> {
  const [data, setData] = useState<MuscleMapResponse | null>(() => (query ? lastAnswer(`/api/progress/muscle-map?${buildMapQuery(query)}`) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!query);
  const [nonce, setNonce] = useState(0);
  const focusNonce = useRefocusNonce();
  const seq = useRef(0);
  const qs = query ? buildMapQuery(query) : null;

  useEffect(() => {
    if (!qs) {
      setLoading(false);
      return;
    }
    const mine = ++seq.current;
    setLoading(true);
    apiRequest<MuscleMapResponse>(`/api/progress/muscle-map?${qs}`)
      .then((r) => {
        if (mine !== seq.current) return;
        setData(r);
        setError(null);
      })
      .catch((e) => {
        if (mine !== seq.current) return;
        setError(e instanceof Error && e.message ? e.message : 'Could not load your muscle map.');
      })
      .finally(() => {
        if (mine === seq.current) setLoading(false);
      });
  }, [qs, refreshKey, nonce, focusNonce]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, retry };
}

/** GET /api/progress/muscle-map/:muscle (Pro). Pass `enabled=false` for Free members so no request is made. */
export function useMuscleDetail(muscle: FineMuscleId | null, query: MapQuery | null, enabled: boolean, refreshKey: string): Fetched<MuscleDetailResponse> {
  const [state, setState] = useState<{ muscle: FineMuscleId; data: MuscleDetailResponse } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const focusNonce = useRefocusNonce();
  const seq = useRef(0);
  const qs = query ? buildMapQuery(query) : null;

  useEffect(() => {
    if (!enabled || !muscle || !qs) {
      seq.current++;
      setLoading(false);
      setError(null);
      return;
    }
    const mine = ++seq.current;
    setLoading(true);
    apiRequest<MuscleDetailResponse>(`/api/progress/muscle-map/${encodeURIComponent(muscle)}?${qs}`)
      .then((r) => {
        if (mine !== seq.current) return;
        setState({ muscle, data: r });
        setError(null);
      })
      .catch((e) => {
        if (mine !== seq.current) return;
        setError(e instanceof Error && e.message ? e.message : 'Could not load the muscle detail.');
      })
      .finally(() => {
        if (mine === seq.current) setLoading(false);
      });
  }, [muscle, qs, enabled, refreshKey, nonce, focusNonce]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  // Never show another muscle's numbers under this muscle's heading.
  const data = state && state.muscle === muscle ? state.data : null;
  return { data, error, loading, retry };
}

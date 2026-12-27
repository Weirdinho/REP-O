import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../utils/api';
import type { AdvancedInsights, BasicInsights } from '../../utils/insights';

export interface WorkoutMix {
  strength: number;
  circuit: number;
  superset: number;
  cardio: number;
}

export type InsightsResponse = BasicInsights & { plan: 'free' | 'pro'; advanced: AdvancedInsights | null; workoutMix?: WorkoutMix };

/** Fetches GET /api/progress/insights. `refreshKey` re-fetches when the user's data changes (new workout/measurement). */
export function useInsights(refreshKey: string | number) {
  const [data, setData] = useState<InsightsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest<InsightsResponse>('/api/progress/insights')
      .then((r) => !cancelled && setData(r))
      .catch((e) => !cancelled && setError(e instanceof Error && e.message ? e.message : 'Could not load your insights.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [refreshKey, nonce]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, retry };
}

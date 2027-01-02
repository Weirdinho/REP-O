import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../utils/api';
import { lastAnswer } from '../../utils/answers';
import type { RecommendationsPayload } from '../../utils/trainingClient';

/** Fetches GET /api/training/recommendations. `explain` (Pro) asks for the AI-reworded explanation. */
export function useRecommendations(refreshKey: string | number = 0, explain = false) {
  const [data, setData] = useState<RecommendationsPayload | null>(() => lastAnswer('/api/training/recommendations'));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest<RecommendationsPayload>(`/api/training/recommendations${explain ? '?explain=true' : ''}`)
      .then((r) => !cancelled && setData(r))
      .catch((e) => !cancelled && setError(e instanceof Error && e.message ? e.message : 'Could not load your training recommendations.'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [refreshKey, nonce, explain]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { data, setData, error, loading, retry };
}

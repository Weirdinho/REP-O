import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../utils/api';
import { lastAnswer } from '../../utils/answers';
import type { TrainingInsightsResponse } from '../../utils/insightsClient';

/** GET /api/training/insights. The last answer stays on screen while a new one loads or if a refresh fails. */
export function useTrainingInsights(refreshKey: string | number) {
  const [data, setData] = useState<TrainingInsightsResponse | null>(() => lastAnswer('/api/training/insights'));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let gone = false;
    setLoading(true);
    apiRequest<TrainingInsightsResponse>('/api/training/insights')
      .then((r) => { if (!gone) { setData(r); setError(null); } })
      .catch((e) => { if (!gone) setError(e instanceof Error && e.message ? e.message : 'Could not load your training insights.'); })
      .finally(() => { if (!gone) setLoading(false); });
    return () => { gone = true; };
  }, [refreshKey, nonce]);
  return { data, error, loading, retry: useCallback(() => setNonce((n) => n + 1), []) };
}

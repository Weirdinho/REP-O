import { useCallback, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { useFocusEffect } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import type { TrainingInsightsResponse } from '@shared/utils/insightsClient';

/** GET /api/training/insights, refreshed whenever the screen is opened again. The last answer stays while a new one loads. */
export function useTrainingInsights(refreshKey: string) {
  const [data, setData] = useState<TrainingInsightsResponse | null>(() => lastAnswer('/api/training/insights'));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await api<TrainingInsightsResponse>('/api/training/insights')); setError(null); } catch (e) { setError(errorMessage(e, 'Could not load your training insights.')); } finally { setLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { void load(); }, [load, refreshKey]));
  return { data, error, loading, load };
}
export type TrainingInsightsState = ReturnType<typeof useTrainingInsights>;

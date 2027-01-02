import { useCallback, useRef, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { useFocusEffect } from 'expo-router';
import { api, errorMessage } from '@/lib/api';

/** Loads on focus; keeps the last good data when a refresh fails. */
export function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(() => lastAnswer<T>(path));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const load = useCallback(async (p: string = path) => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await api<T>(p);
      if (mine !== seq.current) return;
      setData(res);
      setError(null);
    } catch (err) {
      if (mine !== seq.current) return;
      setError(errorMessage(err, 'Could not load this right now.'));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [path]);
  useFocusEffect(useCallback(() => { void load(); return () => { seq.current++; }; }, [load]));
  return { data, setData, error, loading, reload: load };
}

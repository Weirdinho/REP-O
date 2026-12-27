import { useEffect, useState } from 'react';
import { apiRequest } from '../../utils/api';

export interface PublicStats {
  exercises: number;
  foods: number;
}

/** Real catalogue sizes from GET /api/public/config → stats. `null` until loaded (or if the call fails). */
export function usePublicStats(): { stats: PublicStats | null; failed: boolean } {
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    apiRequest<{ stats?: PublicStats }>('/api/public/config')
      .then((cfg) => {
        if (!alive) return;
        if (cfg.stats && Number.isFinite(cfg.stats.exercises) && Number.isFinite(cfg.stats.foods)) setStats(cfg.stats);
        else setFailed(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  return { stats, failed };
}

export const fmtCount = (n: number | undefined) => (typeof n === 'number' ? `${n.toLocaleString('en-US')}` : '—');

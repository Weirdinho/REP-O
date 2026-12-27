import React, { useCallback, useState } from 'react';
import { History, TrendingUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest } from '../../utils/api';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, MUTED, errMsg } from '../nutrition/ui';
import { RATING_LABEL, effectiveWeight, formatTarget, type RecItem } from '../../utils/trainingClient';
import { useRecommendations } from './useRecommendations';
import { ActionBadge, RecommendationRow, StatusPill } from './RecommendationRow';
import { DeloadBanner, ExplanationPanel, LockedProPanel, StalledLifts, WeeklyHardSetsPanel } from './ProPanels';

const HistoryList: React.FC = () => {
  const { openExerciseDetail } = useApp();
  const [items, setItems] = useState<RecItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async (before: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const qs = `limit=10${before ? `&before=${encodeURIComponent(before)}` : ''}`;
      const r = await apiRequest<{ items: RecItem[]; nextBefore: string | null }>(`/api/training/recommendations/history?${qs}`);
      setItems((prev) => (before && prev ? [...prev, ...r.items] : r.items));
      setNext(r.nextBefore);
    } catch (e) {
      setError(errMsg(e, 'Could not load history.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const toggle = () => {
    const willOpen = !open;
    setOpen(willOpen);
    if (willOpen && items === null) void load(null);
  };

  return (
    <div className={`${CARD} p-5 space-y-3`}>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left">
        <span className="flex items-center gap-2 font-display text-base font-bold"><History className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" />Recommendation history</span>
        <span className="text-xs font-semibold">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <>
          {error && <ErrorState message={error} onRetry={() => load(null)} />}
          {items === null && loading && <p className={`text-sm ${MUTED}`} role="status">Loading history…</p>}
          {items && items.length === 0 && <p className={`text-sm ${MUTED}`}>No past recommendations yet.</p>}
          {items && items.length > 0 && (
            <ul className="divide-y divide-black/8 dark:divide-white/8">
              {items.map((h, i) => (
                <li key={`${h.recommendationId ?? 'x'}-${i}`} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={() => openExerciseDetail(h.exerciseId)} className="max-w-full truncate text-left text-sm font-semibold hover:underline">{h.exerciseName ?? 'Exercise'}</button>
                    <div className="flex items-center gap-1.5"><ActionBadge action={h.action} /><StatusPill status={h.status} /></div>
                  </div>
                  <p className={`font-mono-tabular text-xs ${MUTED}`}>
                    {(h.createdAt ?? h.basisDate ?? '').slice(0, 10)} · {formatTarget(h, effectiveWeight(h))}
                    {h.feedback?.rating ? ` · ${RATING_LABEL[h.feedback.rating]}` : ''}
                  </p>
                  {h.feedback?.note && <p className="text-xs">“{h.feedback.note}”</p>}
                </li>
              ))}
            </ul>
          )}
          {next && (
            <button type="button" disabled={loading} onClick={() => load(next)} className={BTN_GHOST}>{loading ? 'Loading…' : 'Load more'}</button>
          )}
        </>
      )}
    </div>
  );
};

/** Full 'Training recommendations' section for the Progress page. */
export const RecommendationsSection: React.FC = () => {
  const { sessions, setConsumerTab } = useApp();
  const [explain, setExplain] = useState(false);
  const { data, setData, error, loading, retry } = useRecommendations(sessions.length, explain);

  const patch = (next: RecItem) =>
    setData((d) => (d ? { ...d, recommendations: d.recommendations.map((r) => (r.exerciseId === next.exerciseId ? next : r)) } : d));

  return (
    <section className="space-y-4" aria-labelledby="rec-h" aria-busy={loading}>
      <div>
        <p className={`text-xs font-medium ${MUTED}`}>Built from your own logged sets{data?.activePlan ? ` · ${data.activePlan.title}` : ''}</p>
        <h2 id="rec-h" className="font-display text-xl font-bold">Training recommendations</h2>
      </div>

      {loading && !data ? (
        <div className={`${CARD} p-5 space-y-3`} role="status" aria-label="Loading recommendations">
          {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-black/6 dark:bg-white/8" />)}
        </div>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={retry} />
      ) : data ? (
        <>
          {data.recommendations.length === 0 ? (
            <div className={`${CARD} p-6 text-center space-y-3`}>
              <TrendingUp className="mx-auto h-6 w-6 text-[#B7F36B]" aria-hidden="true" />
              <p className="text-sm font-semibold">No recommendations yet</p>
              <p className={`mx-auto max-w-md text-sm ${MUTED}`}>Log strength workouts with weights and reps. After two sessions of an exercise, REPWISE suggests your next weight and reps.</p>
              <button type="button" onClick={() => setConsumerTab('workouts')} className={BTN_PRIMARY}>Start a workout</button>
            </div>
          ) : (
            <>
              {data.recommendations.some((r) => r.action !== 'insufficient_data') && (
                <div className={`${CARD} px-5`}>
                  <ul className="divide-y divide-black/8 dark:divide-white/8">
                    {data.recommendations.filter((r) => r.action !== 'insufficient_data').map((r) => (
                      <RecommendationRow key={`${r.exerciseId}-${r.recommendationId ?? 'none'}`} item={r} onChanged={patch} onStale={retry} />
                    ))}
                  </ul>
                </div>
              )}
              {data.recommendations.some((r) => r.action === 'insufficient_data') && (
                <div className={`${CARD} p-5 space-y-2`}>
                  <h3 className="font-display text-base font-bold">Not enough data yet</h3>
                  <p className={`text-xs ${MUTED}`}>Log these lifts in at least two sessions with working sets to get a target.</p>
                  <ul className="flex flex-wrap gap-2">
                    {data.recommendations.filter((r) => r.action === 'insufficient_data').map((r) => (
                      <li key={r.exerciseId} className="rounded-full border border-dashed border-black/20 dark:border-white/20 px-3 py-1 text-xs font-medium">{r.exerciseName ?? 'Exercise'}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
          {data.method && <p className={`text-xs ${MUTED}`}><span className="font-semibold">How targets are chosen: </span>{data.method}</p>}

          {data.plan === 'free' || data.proLocked.length > 0 ? (
            <LockedProPanel locked={data.proLocked} />
          ) : null}
          {data.deloadAdvice && <DeloadBanner advice={data.deloadAdvice} />}
          {data.stalledLifts && <StalledLifts lifts={data.stalledLifts} />}
          {data.weeklyHardSets && <WeeklyHardSetsPanel data={data.weeklyHardSets} />}
          {data.plan === 'pro' && data.explanationSource !== undefined && (
            <ExplanationPanel source={data.explanationSource} text={data.explanation} loading={loading} requested={explain} onRequest={() => setExplain(true)} />
          )}
          <HistoryList />
        </>
      ) : null}
    </section>
  );
};

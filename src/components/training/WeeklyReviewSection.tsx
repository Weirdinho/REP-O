import { vol } from '../../utils/units';
import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { apiRequest } from '../../utils/api';
import { SkeletonCard } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import type { WeeklyReview } from '../../utils/weeklyReview';
import { BTN_GHOST, CARD, MUTED } from '../nutrition/ui';
import { ProNote } from '../plans/ProNote';
import { MonthlyReport } from '../insights/InsightSections';
import type { AdvancedInsights } from '../../utils/insights';
import { RichResponse } from '../RichResponse';

interface ReviewResponse {
  plan: 'free' | 'pro';
  review: WeeklyReview;
  previousWeekStart: string;
  nextWeekStart: string | null;
  explanation?: string | null;
  explanationSource?: 'ai' | 'deterministic';
  proLocked: string[];
}

const STATUS_LABEL = { low: 'Low', on_track: 'On track', high: 'High' } as const;

/** Weekly training review: rule-built from the person's own logs; Pro can ask for AI wording of the same facts. */
export const WeeklyReviewSection: React.FC<{ refreshKey?: number; monthly?: AdvancedInsights['report'] }> = ({ refreshKey = 0, monthly }) => {
  const [week, setWeek] = useState<string>('last');
  const [explain, setExplain] = useState(false);
  const [data, setData] = useState<ReviewResponse | null>(() => lastAnswer('/api/training/weekly-review?week=last'));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiRequest<ReviewResponse>(`/api/training/weekly-review?week=${encodeURIComponent(week)}${explain ? '&explain=true' : ''}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your weekly review.');
    } finally {
      setLoading(false);
    }
  }, [week, explain]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const r = data?.review;
  return (
    <section className="space-y-4" aria-labelledby="wr-h" aria-busy={loading}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className={`text-xs font-medium ${MUTED}`}>Built from your own logs</p>
          <h2 id="wr-h" className="font-display text-xl font-bold">Weekly review</h2>
        </div>
        {data && (
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Previous week" onClick={() => { setExplain(false); setWeek(data.previousWeekStart); }} className={BTN_GHOST}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
            <button type="button" aria-label="Next week" disabled={!data.nextWeekStart} onClick={() => { setExplain(false); setWeek(data.nextWeekStart!); }} className={`${BTN_GHOST} disabled:opacity-40`}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        )}
      </div>

      {loading && !data ? <SkeletonCard lines={5} label="Loading weekly review" /> : null}
      {error && !data ? (
        <div className={`${CARD} space-y-3 p-6 text-center`} role="alert">
          <p className="text-sm font-semibold">{error}</p>
          <button type="button" onClick={() => void load()} className={BTN_GHOST}>Try again</button>
        </div>
      ) : null}

      {r ? (
        <>
          <p className={`text-sm ${MUTED}`}>{r.weekStart} to {r.weekEnd}{r.complete ? '' : ' (week in progress)'}</p>
          {!r.hasData ? (
            <div className={`${CARD} p-6 text-center`}><p className="text-sm font-semibold">No workouts or cardio logged this week.</p></div>
          ) : (
            <>
              <div className={`${CARD} grid grid-cols-2 gap-3 p-5 sm:grid-cols-4`}>
                {([
                  ['Workouts', `${r.consistency.workouts} / ${r.consistency.target}`],
                  ['Sets', `${r.volume.sets}${r.volume.setsChangePct !== null ? ` (${r.volume.setsChangePct > 0 ? '+' : ''}${r.volume.setsChangePct}%)` : ''}`],
                  ['Volume', vol(r.volume.volumeKg)],
                  ['Cardio', `${r.cardio.minutes} min`],
                ] as const).map(([l, v]) => (
                  <div key={l}><div className={`text-xs ${MUTED}`}>{l}</div><div className="font-mono text-lg font-bold">{v}</div></div>
                ))}
              </div>
              {r.highlights.length > 0 && (
                <div className={`${CARD} space-y-2 p-5`}>
                  <h3 className="font-display text-base font-bold">What went well</h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm">{r.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
                </div>
              )}
              {r.focus.length > 0 && (
                <div className={`${CARD} space-y-2 p-5`}>
                  <h3 className="font-display text-base font-bold">Focus for next week</h3>
                  <ul className="list-disc space-y-1 pl-5 text-sm">{r.focus.map((f) => <li key={f.id}>{f.text}</li>)}</ul>
                </div>
              )}
              {r.muscles.length > 0 && (
                <details className={`${CARD} p-5`}>
                  <summary className="min-h-[44px] cursor-pointer content-center font-display text-base font-bold">Hard sets per muscle</summary>
                  <ul className="divide-y divide-black/8 text-sm dark:divide-white/8">
                    {r.muscles.map((m) => (
                      <li key={m.muscle} className="flex items-center justify-between py-2"><span>{m.muscle}</span><span className="font-mono">{m.hardSets} · {STATUS_LABEL[m.status]}</span></li>
                    ))}
                  </ul>
                </details>
              )}
              {r.feedback.responses > 0 && (
                <p className={`text-sm ${MUTED}`}>Your feedback: {r.feedback.responses} {r.feedback.responses === 1 ? 'response' : 'responses'}, average effort {r.feedback.avgEffort} out of 5.</p>
              )}
            </>
          )}
          {r.dataNotes.length > 0 && <ul className={`space-y-1 text-xs ${MUTED}`}>{r.dataNotes.map((n) => <li key={n}>{n}</li>)}</ul>}

          {data.plan === 'pro' && r.hasData ? (
            <div className={`${CARD} space-y-2 p-5`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-display text-base font-bold"><Sparkles className="h-4 w-4 text-[#B7F36B]" aria-hidden="true" />Plain-language summary</h3>
                {data.explanationSource !== 'ai' && <button type="button" disabled={loading} onClick={() => setExplain(true)} className={BTN_GHOST}>{loading && explain ? 'Asking…' : 'Explain with AI'}</button>}
              </div>
              {data.explanationSource === 'ai' && data.explanation ? (
                <RichResponse content={data.explanation} idPrefix="wk-" outline={false} />
              ) : (
                <p className={`text-sm ${MUTED}`}>{explain ? 'AI wording is not available right now. The review above is unchanged.' : 'The review above comes from fixed rules. You can also ask for an AI-reworded summary of the same numbers.'}</p>
              )}
            </div>
          ) : null}
          <p className={`text-xs ${MUTED}`}><span className="font-semibold">How this is calculated: </span>{r.method}</p>
        </>
      ) : null}
      {monthly && <MonthlyReport report={monthly} />}
      {data?.plan === 'free' && <ProNote feature="advanced_analytics" title="Look back at the whole month" text="Pro adds a monthly report with your top lifts and the target muscles that got too little work, and can put each weekly review into plain words." />}
    </section>
  );
};

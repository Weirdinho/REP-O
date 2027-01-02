import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { CardioActivity, CardioAnalytics } from '../../types/cardio';
import { activityInfo, formatPace } from '../../utils/cardioMath';
import { apiRequest } from '../../utils/api';
import { SkeletonChart } from '../Skeleton';
import { lastAnswer } from '../../utils/answers';
import type { ApiError } from '../../utils/api';
import { TrendLineChart } from '../Charts';
import { BTN_GHOST, CARD, INPUT, MUTED, errMsg } from '../nutrition/ui';
import { ProNote } from '../plans/ProNote';
import { fmtMinutes } from './shared';

export const CardioAnalyticsSection: React.FC<{ refreshKey: number }> = ({ refreshKey }) => {
  const { user } = useApp();
  const isPro = user?.planTier === 'pro';
  const [data, setData] = useState<CardioAnalytics | null>(() => lastAnswer('/api/cardio/analytics'));
  const [error, setError] = useState<string | null>(null);
  const [lockedByServer, setLockedByServer] = useState(false);
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [activity, setActivity] = useState<CardioActivity | ''>('');

  useEffect(() => {
    if (!isPro) return;
    let off = false;
    setLoading(true);
    setError(null);
    apiRequest<CardioAnalytics>('/api/cardio/analytics')
      .then((r) => !off && setData(r))
      .catch((e: ApiError) => {
        if (off) return;
        if (e.status === 403 && e.data?.code === 'PRO_REQUIRED') setLockedByServer(true);
        else setError(errMsg(e, 'Could not load your cardio analytics.'));
      })
      .finally(() => !off && setLoading(false));
    return () => {
      off = true;
    };
  }, [isPro, refreshKey, nonce]);

  if (!isPro || lockedByServer) return <ProNote feature="cardio_analytics" title="See whether you are getting faster" text="Pro adds your personal bests, pace trend, time by activity and the change over 4 weeks." />;

  return (
    <section className="space-y-4" aria-labelledby="cardio-adv-heading">
      <h2 id="cardio-adv-heading" className="font-display text-xl font-bold">Cardio analytics</h2>
      {error && !data ? (
        <div className={`${CARD} p-6 text-center space-y-3`} role="alert">
          <p className="text-sm font-semibold">{error}</p>
          <button type="button" onClick={() => setNonce((n) => n + 1)} className={BTN_GHOST}>Try again</button>
        </div>
      ) : !data || loading && !data ? (
        <SkeletonChart label="Loading analytics" />
      ) : data.byActivity.length === 0 ? (
        <div className={`${CARD} p-8 text-center`}>
          <p className="text-sm font-semibold">Nothing to analyse yet</p>
          <p className={`mx-auto mt-1 max-w-md text-sm ${MUTED}`}>Log a few cardio sessions and your activity split, personal bests and pace trends will appear here.</p>
        </div>
      ) : (
        <Analytics data={data} activity={activity} setActivity={setActivity} />
      )}
    </section>
  );
};

const Analytics: React.FC<{ data: CardioAnalytics; activity: CardioActivity | ''; setActivity: (a: CardioActivity) => void }> = ({ data, activity, setActivity }) => {
  const maxMin = Math.max(1, ...data.byActivity.map((a) => a.minutes));
  const trendActs = data.paceTrend.map((t) => t.activity);
  const sel = (activity && trendActs.includes(activity) ? activity : trendActs[0]) as CardioActivity | undefined;
  const trend = data.paceTrend.find((t) => t.activity === sel);
  const speedPts = (trend?.points ?? []).filter((p) => p.speedKmh);
  const { currentAvgMinutes: cur, previousAvgMinutes: prev } = data.fourWeekChange;
  const diff = cur - prev;
  const pct = prev > 0 ? Math.round((diff / prev) * 100) : null;
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  const first = speedPts[0];
  const last = speedPts[speedPts.length - 1];
  const paced = sel ? activityInfo(sel).paceStyle === 'pace' : false;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
      <section className={`${CARD} p-5 space-y-4`} aria-labelledby="by-act">
        <h3 id="by-act" className="font-display text-lg font-bold">Time by activity</h3>
        <ul className="space-y-3">
          {data.byActivity.map((a) => (
            <li key={a.activity} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium">{activityInfo(a.activity).label}</span>
                <span className={`font-mono-tabular ${MUTED}`}>{fmtMinutes(a.minutes)}{a.distanceKm > 0 ? ` · ${a.distanceKm.toFixed(1)} km` : ''} · {a.sessions}×</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-black/8 dark:bg-white/10" aria-hidden="true">
                <div className="h-full rounded-full bg-[#B7F36B]" style={{ width: `${Math.max(3, (a.minutes / maxMin) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className={`${CARD} p-5 space-y-4`} aria-labelledby="pbs">
        <div>
          <h3 id="pbs" className="font-display text-lg font-bold">Personal bests</h3>
          <p className={`text-xs ${MUTED}`}>From your logged sessions. Pace and speed bests need at least 10 minutes.</p>
        </div>
        {data.personalBests.length === 0 ? (
          <p className={`text-sm ${MUTED}`}>No personal bests yet.</p>
        ) : (
          <ul className="divide-y divide-black/8 dark:divide-white/8">
            {data.personalBests.map((pb) => (
              <li key={`${pb.label}-${pb.sessionId}`} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{pb.label}</p>
                  <p className={`font-mono-tabular text-xs ${MUTED}`}>{pb.date}</p>
                </div>
                <span className="font-mono-tabular text-sm font-bold">
                  {pb.unit === 'min/km' ? `${formatPace(pb.value * 60)} /km` : pb.unit === 'min' ? `${pb.value} min` : `${pb.value} ${pb.unit}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${CARD} p-5 space-y-4`} aria-labelledby="trend">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 id="trend" className="font-display text-lg font-bold">Pace and speed trend</h3>
            <p className={`text-xs ${MUTED}`}>Speed (km/h) per session, last 30 with distance. Higher is faster.</p>
          </div>
          {trendActs.length > 0 && (
            <div>
              <label htmlFor="trend-act" className="sr-only">Activity</label>
              <select id="trend-act" value={sel} onChange={(e) => setActivity(e.target.value as CardioActivity)} className={`${INPUT} !min-h-[40px] !py-1 !text-xs`}>
                {trendActs.map((a) => <option key={a} value={a} className="text-black">{activityInfo(a).label}</option>)}
              </select>
            </div>
          )}
        </div>
        {speedPts.length === 0 ? (
          <p className={`flex h-32 items-center justify-center text-center text-sm ${MUTED}`}>Log sessions with a distance to see a trend.</p>
        ) : (
          <>
            <TrendLineChart data={speedPts.map((p) => ({ label: p.date.slice(5), value: Math.round((p.speedKmh ?? 0) * 10) / 10 }))} unit=" km/h" height={150} />
            {paced && first?.paceSecPerKm && last?.paceSecPerKm && speedPts.length > 1 && (
              <p className={`font-mono-tabular text-xs ${MUTED}`}>Pace: {formatPace(first.paceSecPerKm)} → {formatPace(last.paceSecPerKm)} /km</p>
            )}
          </>
        )}
      </section>

      <section className={`${CARD} p-5 space-y-3`} aria-labelledby="chg">
        <h3 id="chg" className="font-display text-lg font-bold">4-week change</h3>
        <p className={`text-xs ${MUTED}`}>Average weekly minutes, last 4 weeks against the 4 before.</p>
        <p className="flex items-center gap-2 font-mono-tabular text-3xl font-bold">
          <Icon className="h-6 w-6 text-[#B7F36B]" aria-hidden="true" />
          {pct === null ? (diff === 0 ? '0' : `+${Math.round(diff)} min`) : `${diff > 0 ? '+' : ''}${pct}%`}
        </p>
        <p className={`font-mono-tabular text-xs ${MUTED}`}>{Math.round(cur)} min/week now · {Math.round(prev)} min/week before</p>
      </section>
    </div>
  );
};

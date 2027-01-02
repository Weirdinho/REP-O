/** Advanced cardio analytics (Pro). Free accounts see one note about it; a 403 PRO_REQUIRED does the same. */
import React, { useEffect, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { activityInfo, formatPace } from '@shared/utils/cardioMath';
import type { CardioActivity, CardioAnalytics } from '@shared/types/cardio';
import { fonts, radius, useTheme } from '@/theme';
import { Badge, Button, Card, Chip, ChipRow, ErrorBanner, Icon, ProgressBar, Text, SkeletonChart } from '@/components/ui';
import { TrendLineChart } from '@/components/Charts';
import { fmtMinutes } from './shared';
import { gateOf } from '@/lib/pro';
import { ProNote } from '@/components/plans/ProNote';

export const AnalyticsSection: React.FC<{ refreshKey: number }> = ({ refreshKey }) => {
  const { user } = useApp();
  const isPro = user?.planTier === 'pro';
  const [data, setData] = useState<CardioAnalytics | null>(() => lastAnswer('/api/cardio/analytics'));
  const [error, setError] = useState<string | null>(null);
  const [lockedByServer, setLockedByServer] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [activity, setActivity] = useState<CardioActivity | ''>('');

  useEffect(() => {
    if (!isPro) return;
    let off = false;
    setError(null);
    api<CardioAnalytics>('/api/cardio/analytics')
      .then((r) => { if (!off) { setData(r); setLockedByServer(false); } })
      .catch((e) => {
        if (off) return;
        if (gateOf(e)) setLockedByServer(true);
        else setError(errorMessage(e, 'Could not load your cardio analytics.'));
      });
    return () => { off = true; };
  }, [isPro, refreshKey, nonce]);

  if (!isPro || lockedByServer) return <ProNote feature="cardio_analytics" title="See whether you are getting faster" text="Pro adds your personal bests, pace trend, time by activity and the change over 4 weeks." />;
  return (
    <View style={{ gap: 12 }}>
      <Text v="title" accessibilityRole="header">Cardio analytics</Text>
      {error && !data ? (
        <ErrorBanner message={error} onRetry={() => setNonce((n) => n + 1)} />
      ) : !data ? (
        <SkeletonChart label="Loading analytics" />
      ) : data.byActivity.length === 0 ? (
        <Card><Text v="bodyStrong">Nothing to analyse yet</Text><Text v="small" tone="muted">Log a few cardio sessions and your activity split, personal bests and pace trends will appear here.</Text></Card>
      ) : (
        <Analytics data={data} activity={activity} setActivity={setActivity} />
      )}
    </View>
  );
};

const Analytics: React.FC<{ data: CardioAnalytics; activity: CardioActivity | ''; setActivity: (a: CardioActivity) => void }> = ({ data, activity, setActivity }) => {
  const maxMin = Math.max(1, ...data.byActivity.map((a) => a.minutes));
  const trendActs = data.paceTrend.map((x) => x.activity);
  const sel = (activity && trendActs.includes(activity) ? activity : trendActs[0]) as CardioActivity | undefined;
  const trend = data.paceTrend.find((x) => x.activity === sel);
  const speedPts = (trend?.points ?? []).filter((p) => p.speedKmh);
  const { currentAvgMinutes: cur, previousAvgMinutes: prev } = data.fourWeekChange;
  const diff = cur - prev;
  const pct = prev > 0 ? Math.round((diff / prev) * 100) : null;
  const first = speedPts[0];
  const last = speedPts[speedPts.length - 1];
  const paced = sel ? activityInfo(sel).paceStyle === 'pace' : false;
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Text v="heading">Time by activity</Text>
        {data.byActivity.map((a) => (
          <View key={a.activity} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text v="bodyStrong" style={{ flexShrink: 1 }}>{activityInfo(a.activity).label}</Text>
              <Text v="small" tone="muted" style={{ fontFamily: fonts.mono, flexShrink: 1, textAlign: 'right' }}>{fmtMinutes(a.minutes)}{a.distanceKm > 0 ? ` · ${a.distanceKm.toFixed(1)} km` : ''} · {a.sessions}×</Text>
            </View>
            <ProgressBar value={Math.max(0.03, a.minutes / maxMin)} />
          </View>
        ))}
      </Card>

      <Card>
        <View>
          <Text v="heading">Personal bests</Text>
          <Text v="small" tone="muted">From your logged sessions. Pace and speed bests need at least 10 minutes.</Text>
        </View>
        {data.personalBests.length === 0 ? <Text v="small" tone="muted">No personal bests yet.</Text> : data.personalBests.map((pb) => (
          <View key={`${pb.label}-${pb.sessionId}`} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text v="bodyStrong">{pb.label}</Text>
              <Text v="small" tone="muted">{pb.date}</Text>
            </View>
            <Text v="mono" tone="accent">{pb.unit === 'min/km' ? `${formatPace(pb.value * 60)} /km` : `${pb.value} ${pb.unit}`}</Text>
          </View>
        ))}
      </Card>

      <Card>
        <View>
          <Text v="heading">Pace and speed trend</Text>
          <Text v="small" tone="muted">Speed (km/h) per session, last 30 with distance. Higher is faster.</Text>
        </View>
        {trendActs.length > 1 ? (
          <ChipRow>{trendActs.map((a) => <Chip key={a} label={activityInfo(a).label} selected={a === sel} onPress={() => setActivity(a)} />)}</ChipRow>
        ) : null}
        {speedPts.length === 0 ? (
          <Text v="small" tone="muted">Log sessions with a distance to see a trend.</Text>
        ) : (
          <>
            <TrendLineChart data={speedPts.map((p) => ({ label: p.date.slice(5), value: Math.round((p.speedKmh ?? 0) * 10) / 10 }))} height={140} />
            {paced && first?.paceSecPerKm && last?.paceSecPerKm && speedPts.length > 1 ? (
              <Text v="small" tone="muted">Pace: {formatPace(first.paceSecPerKm)} → {formatPace(last.paceSecPerKm)} /km</Text>
            ) : null}
          </>
        )}
      </Card>

      <Card>
        <Text v="heading">4-week change</Text>
        <Text v="small" tone="muted">Average weekly minutes, last 4 weeks against the 4 before.</Text>
        <Text v="title" style={{ fontFamily: fonts.mono }}>{pct === null ? (diff === 0 ? '0' : `+${Math.round(diff)} min`) : `${diff > 0 ? '+' : ''}${pct}%`}</Text>
        <Text v="small" tone="muted">{Math.round(cur)} min/week now · {Math.round(prev)} min/week before</Text>
      </Card>
    </View>
  );
};

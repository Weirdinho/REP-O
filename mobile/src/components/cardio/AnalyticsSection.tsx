/** Advanced cardio analytics (Pro). Free accounts see a locked preview; a 403 PRO_REQUIRED also locks it. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { activityInfo, formatPace } from '@shared/utils/cardioMath';
import type { CardioActivity, CardioAnalytics } from '@shared/types/cardio';
import { fonts, radius, useTheme } from '@/theme';
import { Badge, Button, Card, Chip, ChipRow, ErrorBanner, Icon, Loading, ProgressBar, Text } from '@/components/ui';
import { TrendLineChart } from '@/components/Charts';
import { isProRequired } from '@/components/nutritionLocked';
import { fmtMinutes } from './shared';

const Locked: React.FC = () => {
  const t = useTheme();
  return (
    <Card alt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}>
          <Icon name="lock-closed-outline" size={18} color={t.accentText} />
        </View>
        <Text v="heading" style={{ flex: 1 }}>Advanced cardio analytics are part of Pro</Text>
      </View>
      {['Time and distance by activity', 'Personal bests from your own logs', 'Pace and speed trend over your last sessions', '4-week change in weekly minutes'].map((b) => (
        <View key={b} style={{ flexDirection: 'row', gap: 8 }}>
          <Icon name="checkmark" size={16} color={t.accentText} />
          <Text v="small" tone="soft" style={{ flex: 1 }}>{b}</Text>
        </View>
      ))}
      <View style={{ opacity: 0.55, gap: 8, marginVertical: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[0.8, 0.56, 0.34, 0.18].map((f) => (
          <View key={f} style={{ height: 8, borderRadius: 4, backgroundColor: t.surface }}>
            <View style={{ width: `${f * 100}%`, height: 8, borderRadius: 4, backgroundColor: t.border }} />
          </View>
        ))}
        <View style={{ height: 56, borderRadius: 6, backgroundColor: t.surface }} />
      </View>
      <Button title="Upgrade to Pro" icon="arrow-forward" onPress={() => router.push('/subscription')} />
    </Card>
  );
};

export const AnalyticsSection: React.FC<{ refreshKey: number }> = ({ refreshKey }) => {
  const { user } = useApp();
  const isPro = user?.planTier === 'pro';
  const [data, setData] = useState<CardioAnalytics | null>(null);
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
        if (isProRequired(e)) setLockedByServer(true);
        else setError(errorMessage(e, 'Could not load your cardio analytics.'));
      });
    return () => { off = true; };
  }, [isPro, refreshKey, nonce]);

  const locked = !isPro || lockedByServer;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text v="title" accessibilityRole="header">Advanced analytics</Text>
        <Badge label="Pro" />
      </View>
      {locked ? <Locked /> : error && !data ? (
        <ErrorBanner message={error} onRetry={() => setNonce((n) => n + 1)} />
      ) : !data ? (
        <View style={{ height: 120 }}><Loading label="Loading analytics…" /></View>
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

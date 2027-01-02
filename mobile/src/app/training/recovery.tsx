/** Rest advice, build-up signs, muscle recovery and history. Data: GET /api/recovery/overview. Every number says whether it was logged, entered or estimated. */
import React, { useCallback, useMemo, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Button, Card, Divider, ErrorBanner, Header, Screen, Text, tap, SkeletonCards } from '@/components/ui';
import { AnatomyMap, IntensityLegend } from '@/components/anatomy/AnatomyMap';
import { CheckInSheet } from '@/components/training/ReadinessCard';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import type { BodyView, FineMuscleId } from '@shared/data/anatomy/body';
import { FINE_MUSCLE_BY_ID } from '@shared/data/anatomy/muscles';
import { shortDay } from '@shared/utils/muscleMapClient';
import { KIND_LABEL, TRENDS, readyText, recoveryIntensity, recoveryOf, sortRecovery, trendPoints, type RecoveryOverviewResponse } from '@shared/utils/recoveryClient';
import { ProNote } from '@/components/plans/ProNote';

const WARN = '#E0A526';

const WeekTrend: React.FC<{ points: Array<{ start: string; value: number | null }>; label: string; unit: string }> = ({ points, label, unit }) => {
  const t = useTheme();
  const max = Math.max(1, ...points.map((p) => p.value ?? 0)), last = [...points].reverse().find((p) => p.value);
  return (
    <View accessible accessibilityLabel={`${label} by week: ${points.map((p) => `${shortDay(p.start)} ${p.value === null ? 'no data' : `${p.value} ${unit}`}`).join(', ')}`} style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 60 }}>{points.map((p) => <View key={p.start} style={{ flex: 1, borderRadius: 3, height: p.value ? Math.max(5, (p.value / max) * 60) : 2, backgroundColor: p.value ? t.accent : t.border }} />)}</View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text v="caption" tone="muted">{shortDay(points[0].start)}</Text><Text v="caption" tone="muted">{last ? `Latest: ${last.value} ${unit}` : ''}</Text></View>
    </View>
  );
};

export default function RecoveryScreen() {
  const t = useTheme();
  const [data, setData] = useState<RecoveryOverviewResponse | null>(() => lastAnswer('/api/recovery/overview'));
  const [error, setError] = useState<string | null>(null);
  const [checkIn, setCheckIn] = useState(false);
  const [view, setView] = useState<BodyView>('front');
  const [picked, setPicked] = useState<FineMuscleId | null>(null);
  const [allDays, setAllDays] = useState(false);
  const [method, setMethod] = useState(false);
  const load = useCallback(async () => {
    try { setData(await api<RecoveryOverviewResponse>('/api/recovery/overview')); setError(null); } catch (e) { setError(errorMessage(e, 'Could not load your recovery.')); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const intensity = useMemo(() => recoveryIntensity(data?.muscles ?? []), [data]);
  const valueLabel = useCallback((id: FineMuscleId) => { const m = data ? recoveryOf(data.muscles, id) : undefined; return m ? readyText(m).toLowerCase() : 'no data'; }, [data]);
  const sel = picked && data ? recoveryOf(data.muscles, picked) : undefined;
  const a = data?.advice, isPro = data?.plan === 'pro';
  return (
    <Screen onRefresh={load}>
      <Header title="Recovery" subtitle="A guide, not a medical assessment" onBack={() => router.back()} />
      <ErrorBanner message={error} onRetry={() => void load()} />
      {!data || !a ? (error ? null : <SkeletonCards cards={2} lines={5} label="Loading recovery" />) : (
        <>
          <Card style={a.level === 'rest' || a.level === 'ease' ? { borderColor: WARN } : undefined}>
            <Text v="title">{a.title}</Text>
            {a.reasons.map((r) => <Text key={r} v="small" tone="soft">• {r}</Text>)}
          </Card>
          <Card>
            <Text v="heading">How are you feeling today?</Text>
            <Text v="small" tone="muted">{data.checkedIn ? 'You have checked in today. You can change your answers.' : 'Tiredness, soreness and sleep make this page more accurate. It takes a few seconds.'}</Text>
            <Button title={data.checkedIn ? "Edit today's check-in" : 'Check in'} small variant={data.checkedIn ? 'secondary' : 'primary'} icon="create-outline" onPress={() => setCheckIn(true)} />
          </Card>
          {data.signs.length ? (
            <Card style={{ gap: 10 }}>
              <Text v="heading">Signs of building fatigue</Text>
              {data.signs.map((s, i) => (
                <React.Fragment key={s.id}>{i > 0 ? <Divider /> : null}
                  <View accessible style={{ flexDirection: 'row', gap: 12 }}><View style={{ flex: 1 }}><Text v="bodyStrong">{s.label}</Text><Text v="small" tone="muted" style={s.watch ? { color: WARN } : undefined}>{s.note}</Text><Text v="caption" tone="muted">{KIND_LABEL[s.kind]}</Text></View><Text v="heading">{s.value}</Text></View>
                </React.Fragment>
              ))}
            </Card>
          ) : null}
          {isPro ? (
            <>
              <Card style={{ gap: 10 }}>
                <View><Text v="heading">Muscle recovery</Text><Text v="caption" tone="muted">Estimate from your last sessions</Text></View>
                <AnatomyMap view={view} onViewChange={setView} mode="heatmap" intensity={intensity} valueLabel={valueLabel} selected={picked} onSelect={setPicked} />
                <IntensityLegend lowLabel="Almost ready" highLabel="Needs rest" noTrainingLabel="Rested" />
                {picked && sel ? <Text v="small" accessibilityLiveRegion="polite">{FINE_MUSCLE_BY_ID[picked].label}: {readyText(sel).toLowerCase()}. {sel.why}</Text> : null}
              </Card>
              <Card style={{ gap: 10 }}>
                <Text v="heading">When each muscle is ready</Text>
                {sortRecovery(data.muscles).map((m, i) => (
                  <React.Fragment key={m.muscle}>{i > 0 ? <Divider /> : null}
                    <View accessible><View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}><Text v="bodyStrong">{m.muscle}</Text><Text v="small" tone="muted" style={m.daysLeft ? { color: WARN } : undefined}>{readyText(m)}</Text></View>{m.state !== 'not_trained' ? <Text v="caption" tone="muted">{m.why}</Text> : null}</View>
                  </React.Fragment>
                ))}
              </Card>
              <Card style={{ gap: 16 }}>
                <Text v="heading">Last 12 weeks</Text>
                {TRENDS.map((x) => { const pts = trendPoints(data.weeks, x.key); return <View key={x.key} style={{ gap: 6 }}><View><Text v="bodyStrong">{x.label}</Text><Text v="caption" tone="muted">{KIND_LABEL[x.kind]}</Text></View>{pts.some((p) => p.value) ? <WeekTrend points={pts} label={x.label} unit={x.unit} /> : <Text v="small" tone="muted">{x.empty}</Text>}</View>; })}
              </Card>
            </>
          ) : (
            <ProNote feature="muscle_recovery" title="See when each muscle is ready again" text="Pro adds a recovery map of your body and 12 weeks of training, tiredness and sleep." />
          )}
          <Card style={{ gap: 8 }}>
            <Text v="heading">Day by day</Text>
            {[...data.days].reverse().slice(0, allDays ? undefined : 7).map((d) => (
              <View key={d.date} accessible style={{ flexDirection: 'row', minHeight: 36, alignItems: 'center', borderTopWidth: 1, borderTopColor: t.border }}>
                <Text v="bodyStrong" style={{ flex: 1 }}>{shortDay(d.date)}</Text><Text v="small" style={{ flex: 1 }}>{d.trained ? (d.sets ? `${d.sets} hard sets` : 'Trained') : 'Rest'}</Text><Text v="small" tone="muted">{[d.fatigue ? `tired ${d.fatigue}/5` : '', d.sleepHours !== null ? `${d.sleepHours} h` : ''].filter(Boolean).join(' · ') || '–'}</Text>
              </View>
            ))}
            {data.days.length > 7 && !allDays ? <Button title={`Show ${data.days.length} days`} small variant="ghost" onPress={() => setAllDays(true)} /> : null}
          </Card>
          <Pressable onPress={() => { tap(); setMethod((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: method }} style={{ minHeight: 44, justifyContent: 'center' }}><Text v="caption" tone="muted" style={{ textDecorationLine: 'underline' }}>How this is worked out</Text></Pressable>
          {method ? <Text v="small" tone="muted">{data.method}</Text> : null}
        </>
      )}
      <CheckInSheet visible={checkIn} date={data?.date ?? null} onClose={() => setCheckIn(false)} onSaved={() => void load()} />
    </Screen>
  );
}

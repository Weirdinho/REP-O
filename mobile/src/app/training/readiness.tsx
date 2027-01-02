import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Badge, Button, Card, ChipRow, Chip, Divider, ErrorBanner, Header, Screen, Text, SkeletonCards } from '@/components/ui';
import { CheckInSheet, ReadinessResult, useReadiness } from '@/components/training/ReadinessCard';
import { ProLockedPanel } from '@/components/training/ui';
import { SORENESS_LABEL } from '@/components/training/labels';

const LOAD_TONE = { low: 'muted', moderate: 'accent', high: 'danger' } as const;

export default function ReadinessScreen() {
  const { data, setData, error, loading, reload } = useReadiness();
  const [open, setOpen] = useState(false);
  return (
    <Screen onRefresh={() => reload()}>
      <Header title="Readiness" subtitle={data ? data.date : 'Based on your check-in and logs'} onBack={() => router.back()} />
      {loading && !data ? <SkeletonCards cards={2} lines={3} label="Loading readiness" /> : null}
      {error ? <ErrorBanner message={error} onRetry={() => reload()} /> : null}
      {data ? (
        <>
          <Card>
            <ReadinessResult r={data} />
            <Text v="small" tone="muted">{data.disclaimer}</Text>
            <Button title={data.basis.hasCheckIn ? "Edit today's check-in" : 'Check in'} icon="create-outline" small onPress={() => setOpen(true)} />
          </Card>

          {data.basis.plannedMuscles.length > 0 ? (
            <Card alt>
              <Text v="label" tone="muted">Planned for today</Text>
              <Text v="small">{data.basis.plannedMuscles.join(', ')}</Text>
            </Card>
          ) : null}

          {data.plan === 'pro' && data.perMuscle ? (
            <>
              {data.suggestedMuscles && data.suggestedMuscles.length > 0 ? (
                <Card>
                  <Text v="heading">Suggested muscle groups</Text>
                  <Text v="small" tone="muted">Least loaded and not reported sore, from your log.</Text>
                  <ChipRow wrap>{data.suggestedMuscles.map((m) => <Chip key={m} label={m} selected />)}</ChipRow>
                </Card>
              ) : null}
              <Card>
                <Text v="heading">Per muscle</Text>
                <Text v="small" tone="muted">Load is a heuristic on your logged hard sets in the last 7 days. It is not a measurement of recovery.</Text>
                {data.perMuscle.map((m, i) => (
                  <View
                    key={m.muscle}
                    accessible
                    accessibilityLabel={`${m.muscle}: ${m.load} load, ${m.recentHardSets} hard sets in 7 days, ${m.daysSince === null ? 'not trained recently' : `last trained ${m.daysSince} days ago`}, soreness ${m.sorenessReported === null ? 'not reported' : SORENESS_LABEL[m.sorenessReported]}`}
                    style={{ gap: 4 }}
                  >
                    {i > 0 ? <Divider /> : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text v="bodyStrong" style={{ flex: 1 }}>{m.muscle}</Text>
                      <Badge label={`${m.load} load`} tone={LOAD_TONE[m.load]} />
                    </View>
                    <Text v="small" tone="muted">
                      {m.daysSince === null ? 'Not trained recently' : m.daysSince === 0 ? 'Trained today' : `Last trained ${m.daysSince}d ago`} · {m.recentHardSets} hard sets (7d) · soreness {m.sorenessReported === null ? 'not reported' : SORENESS_LABEL[m.sorenessReported].toLowerCase()}
                    </Text>
                  </View>
                ))}
              </Card>
            </>
          ) : (
            <ProLockedPanel feature="readiness_detail" title="Per-muscle breakdown" items={['Days since each muscle was trained and its recent hard sets', 'Load level per muscle from your log', 'Suggested muscle groups for today']} />
          )}
        </>
      ) : null}
      <CheckInSheet visible={open} date={data?.date ?? null} onClose={() => setOpen(false)} onSaved={setData} />
    </Screen>
  );
}

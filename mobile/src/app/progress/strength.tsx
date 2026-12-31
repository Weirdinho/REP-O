/** Where each lift is heading over the last 12 weeks, and what to do about the ones that stopped. Data: GET /api/training/insights. */
import { amount, toW } from '@shared/utils/units';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Button, Card, EmptyState, ErrorBanner, Header, Loading, Row, Screen, Text } from '@/components/ui';
import { TrendLineChart } from '@/components/Charts';
import { useTrainingInsights } from '@/components/insights/useTrainingInsights';
import { STATUS_LABEL, askAboutLift, milestoneText } from '@shared/utils/insightsClient';
import type { LiftTrend } from '@shared/utils/strengthTrends';
import { sessionsKey, shortDay } from '@shared/utils/muscleMapClient';
import { openPro } from '@/lib/pro';

const openExercise = (id: string) => router.push(`/exercise/${id}`);

const Lift: React.FC<{ lift: LiftTrend }> = ({ lift }) => {
  const t = useTheme();
  const next = milestoneText(lift);
  const color = lift.status === 'progressing' ? t.accentText : lift.status === 'plateau' || lift.status === 'slipping' ? '#E0A526' : t.muted;
  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <Pressable onPress={() => openExercise(lift.exerciseId)} accessibilityRole="button" accessibilityHint="Opens the exercise" style={{ flex: 1, minHeight: 44 }}>
          <Text v="heading">{lift.name}</Text>
          <Text v="bodyStrong" style={{ color }}>{STATUS_LABEL[lift.status]}</Text>
        </Pressable>
        <View style={{ alignItems: 'flex-end' }} accessible accessibilityLabel={`Best ${amount(lift.best, lift.unit)}`}>
          <Text v="title">{amount(lift.best, lift.unit)}</Text>
          <Text v="caption" tone="muted">{lift.unit === 'kg' ? 'best est. 1RM' : 'best set'}</Text>
        </View>
      </Row>
      <Text v="small">{lift.note}</Text>
      {lift.points.length > 1 ? (
        <View accessible accessibilityLabel={`History: ${lift.points.map((p) => `${shortDay(p.date)} ${amount(p.value, lift.unit)}`).join(', ')}`}>
          <TrendLineChart data={lift.points.map((p) => ({ label: shortDay(p.date), value: lift.unit === 'kg' ? toW(p.value) : p.value }))} height={110} />
        </View>
      ) : null}
      {next ? <Text v="small" tone="muted">{next}</Text> : null}
      {lift.options.length ? (
        <Card alt style={{ gap: 12 }}>
          <Text v="bodyStrong">Ways to get moving again</Text>
          {lift.options.map((o) => (
            <Pressable key={o.kind} disabled={!o.exerciseId} onPress={() => o.exerciseId && openExercise(o.exerciseId)} accessibilityRole={o.exerciseId ? 'button' : 'text'} style={{ gap: 2 }}>
              <Text v="bodyStrong" style={o.exerciseId ? { textDecorationLine: 'underline' } : undefined}>{o.title}</Text>
              <Text v="small" tone="muted">{o.why}</Text>
            </Pressable>
          ))}
          <Text v="caption" tone="muted">Pick one and give it a few weeks before trying another.</Text>
        </Card>
      ) : null}
      {lift.status !== 'new' ? <Button title="Ask the coach" small variant="secondary" icon="chatbubble-outline" onPress={() => router.push({ pathname: '/coach', params: { ask: askAboutLift(lift) } })} /> : null}
    </Card>
  );
};

export default function StrengthScreen() {
  const { user, sessions } = useApp();
  const { data, error, loading, load } = useTrainingInsights(`${sessionsKey(sessions)}:${user?.planTier}`);
  const [all, setAll] = useState(false);
  const lifts = data?.strength.lifts ?? [];
  const shown = all ? lifts : lifts.slice(0, 6);
  return (
    <Screen onRefresh={load}>
      <Header title="Strength" subtitle="The last 12 weeks" onBack={() => router.back()} />
      <ErrorBanner message={error} onRetry={() => void load()} />
      {!data ? (loading ? <Loading /> : null) : lifts.length === 0 ? (
        <Card><EmptyState icon="barbell-outline" title="No lifts to follow yet" body="Finish a workout with weights or reps and each exercise will show up here." action={{ label: 'Find a workout', onPress: () => router.push('/plans') }} /></Card>
      ) : (
        <>
          <Text v="small" tone="muted">Estimated one-rep max is worked out from your best set.</Text>
          {shown.map((l) => <Lift key={l.exerciseId} lift={l} />)}
          {lifts.length > shown.length ? <Button title={`Show ${lifts.length - shown.length} more`} variant="secondary" onPress={() => setAll(true)} /> : null}
          {data.plan !== 'pro' ? (
            <Card style={{ gap: 10 }}>
              <Text v="heading">See every lift, and catch a plateau early</Text>
              <Text v="small" tone="muted">{data.strength.total > lifts.length ? `You have ${data.strength.total} lifts with history. ` : ''}Pro adds the full history of each lift, your next milestone, and what to change when progress stops.</Text>
              <Button title="See what Pro adds" icon="lock-closed" onPress={() => openPro('strength_history')} />
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}

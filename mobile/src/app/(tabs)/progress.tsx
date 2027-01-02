/** Progress: how much, how often, body weight and history. Strength, body map, recovery and the weekly review are one tap away. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { sessionsKey } from '@shared/utils/muscleMapClient';
import { useApp } from '@/state/AppContext';
import { radius, useTheme } from '@/theme';
import { Button, Card, EmptyState, ErrorBanner, Icon, Screen, Text, tap, type IconName, SkeletonCards } from '@/components/ui';
import { Milestones, useActivity } from '@/components/ActivityCards';
import { BodyWeightCard, CalendarCard, ConsistencyCard, SummaryCard, useInsights } from '@/components/ProgressInsights';
import { WorkoutHistoryCard } from '@/components/insights/HistoryCards';
import { MeasurementSheet } from '@/components/insights/MeasurementSheet';
import { ScheduleFitCard } from '@/components/insights/ScheduleFitCard';
import { useTrainingInsights } from '@/components/insights/useTrainingInsights';

const SECTIONS: Array<{ title: string; hint: string; icon: IconName; href: Href }> = [
  { title: 'Strength', hint: 'Lifts, next targets and records', icon: 'barbell-outline', href: '/progress/strength' },
  { title: 'Body map', hint: 'Sets for each muscle', icon: 'body-outline', href: '/progress/muscle-map' },
  { title: 'Recovery', hint: 'Train or rest today', icon: 'pulse-outline', href: '/training/recovery' },
  { title: 'Review', hint: 'Last week and what is next', icon: 'clipboard-outline', href: '/training/weekly-review' },
];

export default function ProgressScreen() {
  const t = useTheme();
  const { user, sessions, measurements, refreshUserData } = useApp();
  const key = sessionsKey(sessions);
  const training = useTrainingInsights(`${key}:${user?.planTier}`);
  const insights = useInsights();
  const activity = useActivity(key);
  const [logging, setLogging] = useState(false);
  const fit = training.data?.schedule, data = insights.data;

  return (
    <>
      <Screen onRefresh={async () => { await Promise.all([refreshUserData(), insights.load()]); activity.load(); }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text v="display" style={{ flex: 1 }}>Progress</Text>
          <Button title="Log measurement" icon="add" small onPress={() => setLogging(true)} />
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {SECTIONS.map((s) => (
            <Pressable
              key={s.title} onPress={() => { tap(); router.push(s.href); }} accessibilityRole="button" accessibilityLabel={`${s.title}. ${s.hint}`}
              style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, minHeight: 84, gap: 4, padding: 14, borderCurve: 'continuous', borderRadius: radius.lg, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, opacity: pressed ? 0.7 : 1 })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name={s.icon} size={18} color={t.accentText} /><Text v="bodyStrong" style={{ flex: 1 }}>{s.title}</Text></View>
              <Text v="caption" tone="muted">{s.hint}</Text>
            </Pressable>
          ))}
        </View>

        {insights.error ? <ErrorBanner message={insights.error} onRetry={() => void insights.load()} /> : null}
        {!data && insights.loading ? <SkeletonCards cards={2} lines={4} label="Loading your progress" /> : null}
        {data && sessions.length === 0 ? (
          <Card><EmptyState icon="barbell-outline" title="Your progress starts with workout one" body="Log a workout to see weekly and monthly comparisons, your consistency and a calendar." action={{ label: 'Find a workout', onPress: () => router.navigate('/plans') }} /></Card>
        ) : null}
        {data && sessions.length > 0 ? (
          <>
            <SummaryCard summary={data.summary} sessions={sessions} mix={data.workoutMix} />
            {fit?.suggestion ? <ScheduleFitCard fit={fit} onChanged={() => void training.load()} /> : null}
            <ConsistencyCard c={data.consistency} score={activity.data?.consistency} planned={fit && !fit.suggestion ? `You trained on ${fit.keptPlanned} of ${fit.plannedTotal} planned days in the last ${fit.weeks} weeks.` : undefined} />
            <CalendarCard sessions={sessions} days={activity.data?.calendar} />
          </>
        ) : null}
        {data ? <BodyWeightCard bw={data.bodyweight} measurements={measurements} onLog={() => setLogging(true)} /> : null}
        {sessions.length > 0 ? <WorkoutHistoryCard sessions={sessions} /> : null}
        {activity.data && sessions.length > 0 ? <Milestones items={activity.data.milestones} /> : null}
        {activity.error && !activity.data ? <ErrorBanner message={activity.error} onRetry={activity.load} /> : null}
      </Screen>
      <MeasurementSheet visible={logging} onClose={() => setLogging(false)} />
    </>
  );
}

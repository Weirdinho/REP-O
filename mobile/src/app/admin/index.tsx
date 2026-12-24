import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAdmin } from '@/components/admin/AdminContext';
import { Button, Card, EmptyState, Row, Screen, SectionHeader, Stat, Text } from '@/components/ui';
import { TrendLineChart } from '@/components/Charts';

export default function AdminOverviewScreen() {
  const { overview, reload } = useAdmin();
  const router = useRouter();
  if (!overview) return null;
  const s = overview.stats;
  return (
    <Screen onRefresh={reload} edges={[]}>
      <View style={{ gap: 2 }}>
        <Text v="small" tone="muted">REPWISE Platform Operations</Text>
        <Text v="title">Executive Overview</Text>
      </View>
      <Button title="Open AI Content Studio" icon="sparkles-outline" onPress={() => router.replace('/admin/studio')} />
      <Row style={{ gap: 12 }}>
        <Stat label="Registered / Active" value={`${s.totalUsers} / ${s.activeUsers}`} />
        <Stat label="Pro · MRR" value={`${s.proSubscribers} · $${s.mrrUsd}`} />
      </Row>
      <Row style={{ gap: 12 }}>
        <Stat label="Workout sessions" value={String(s.totalWorkouts)} />
        <Stat label="Views · Conversion" value={`${s.totalContentViews.toLocaleString()} · ${s.conversionRatePct}%`} />
      </Row>
      <Card style={{ gap: 12 }}>
        <Text v="heading">Content-to-Athlete Growth Trajectory</Text>
        <TrendLineChart data={overview.growthTrend} />
      </Card>
      <Card style={{ gap: 8 }}>
        <SectionHeader title="Most Logged Exercises" />
        {overview.popularExercises.length === 0 ? (
          <EmptyState title="No workouts logged yet" />
        ) : (
          overview.popularExercises.map((p) => (
            <Row key={p.name} style={{ justifyContent: 'space-between' }}>
              <Text v="bodyStrong" style={{ flex: 1 }}>{p.name}</Text>
              <Text v="mono" tone="accent">{p.sessions} {p.sessions === 1 ? 'session' : 'sessions'}</Text>
            </Row>
          ))
        )}
      </Card>
    </Screen>
  );
}

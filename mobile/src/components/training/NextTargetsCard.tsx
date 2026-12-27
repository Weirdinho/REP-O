/** Compact "Next session targets" card for Home: the top 3 suggested changes. */
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, SectionHeader, Text } from '@/components/ui';
import { useLoad } from './hooks';
import { ActionBadge } from './ui';
import { isChange, targetLine } from './labels';
import type { RecommendationsResponse } from './types';

export const NextTargetsCard: React.FC = () => {
  const { data, error, loading, reload } = useLoad<RecommendationsResponse>('/api/training/recommendations');
  const open = () => router.push('/training/recommendations');
  const rank = (a: string) => (a === 'reduce' || a === 'deload' ? 0 : a === 'increase_weight' ? 1 : 2);
  const top = (data?.recommendations ?? [])
    .filter((r) => isChange(r.action) && r.status !== 'superseded' && r.status !== 'dismissed')
    .sort((a, b) => rank(a.action) - rank(b.action))
    .slice(0, 3);
  const withData = (data?.recommendations ?? []).filter((r) => r.action !== 'insufficient_data').length;
  return (
    <Card>
      <SectionHeader title="Next session targets" action={{ label: 'See all', onPress: open }} />
      {loading && !data ? <Text v="small" tone="muted">Loading targets…</Text> : null}
      {error && !data ? (
        <View style={{ gap: 6 }}>
          <Text v="small" tone="muted">{error}</Text>
          <Button title="Retry" variant="ghost" small onPress={() => reload()} />
        </View>
      ) : null}
      {data && top.length === 0 ? (
        <Text v="small" tone="muted">
          {data.recommendations.length === 0
            ? 'Log a few sessions and targets for your exercises will appear here.'
            : withData === 0
              ? 'Each exercise needs at least 2 logged sessions before a target can be suggested.'
              : 'No changes suggested right now. Keep the same weights and reps.'}
        </Text>
      ) : null}
      {top.map((r) => (
        <View key={r.exerciseId} accessible accessibilityLabel={`${r.exerciseName ?? 'Exercise'}: ${targetLine(r) ?? ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong" numberOfLines={1}>{r.exerciseName ?? 'Exercise'}</Text>
            <Text v="small" tone="muted" numberOfLines={1}>{targetLine(r)}</Text>
          </View>
          <ActionBadge action={r.action} />
        </View>
      ))}
    </Card>
  );
};

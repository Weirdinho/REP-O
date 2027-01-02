import { totalIn, wUnit } from '@shared/utils/units';
import React from 'react';
import { View } from 'react-native';
import { Button, Icon, Skeleton, Text, type IconName } from '@/components/ui';
import { fonts, useTheme } from '@/theme';
import type { ExerciseTrend, WorkoutSummary } from '@shared/utils/workoutSummary';

const TREND: Record<ExerciseTrend, { icon: IconName; label: string }> = {
  up: { icon: 'arrow-up', label: 'Better than last time' }, same: { icon: 'remove', label: 'Same as last time' },
  down: { icon: 'arrow-down', label: 'Below last time' }, first: { icon: 'sparkles', label: 'First time' },
};
const signed = (n: number, unit = '') => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString()}${unit}`;

/** What the workout meant: against last time, per exercise, muscles, consistency. Same content as the website. */
export const WorkoutResults: React.FC<{ summary: WorkoutSummary | null; error: boolean; onRetry: () => void }> = ({ summary, error, onRetry }) => {
  const t = useTheme();
  if (error) {
    return (
      <View style={{ gap: 6 }} accessibilityRole="alert">
        <Text v="small" tone="muted">Your workout is saved. The comparison could not be loaded.</Text>
        <Button title="Try again" variant="secondary" small onPress={onRetry} />
      </View>
    );
  }
  if (!summary) return <View accessible accessibilityLabel="Comparing with your last workout" style={{ gap: 12 }}><Skeleton width="50%" height={20} /><Skeleton /><Skeleton /><Skeleton width="70%" /></View>;
  const { previousSession: p, consistency: c, muscles } = summary;
  const top = muscles[0]?.sets ?? 1;
  return (
    <View style={{ gap: 22 }}>
      <View style={{ gap: 6 }}>
        <Text v="heading" accessibilityRole="header">Against last time</Text>
        {p ? (
          <Text v="small">
            <Text v="small" style={{ fontFamily: fonts.mono }}>{signed(totalIn(p.volumeChangeKg, 'kg'), ` ${wUnit()}`)}</Text> total volume{p.volumeChangePct !== null ? ` (${signed(p.volumeChangePct, '%')})` : ''},{' '}
            <Text v="small" style={{ fontFamily: fonts.mono }}>{signed(p.repsChange)}</Text> reps compared with {new Date(p.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}.
          </Text>
        ) : <Text v="small" tone="muted">First time you have done this workout. Next time you will see how it compares.</Text>}
        {summary.exercises.map((e) => (
          <View key={e.id} accessible accessibilityLabel={`${e.name}. ${TREND[e.trend].label}. ${e.note}`} style={{ flexDirection: 'row', gap: 12, paddingVertical: 8 }}>
            <View style={{ width: 28, height: 28, borderCurve: 'continuous', borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: e.trend === 'up' ? t.accent : t.surfaceAlt }}>
              <Icon name={TREND[e.trend].icon} size={16} color={e.trend === 'up' ? t.onAccent : t.text} />
            </View>
            <View style={{ flex: 1 }}><Text v="bodyStrong">{e.name}</Text><Text v="small" tone="muted">{e.note}</Text></View>
          </View>
        ))}
      </View>
      {muscles.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Text v="heading" accessibilityRole="header">Muscles trained</Text>
          {muscles.slice(0, 6).map((m) => (
            <View key={m.name} accessible accessibilityLabel={`${m.name}, ${m.sets} sets`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text v="small" numberOfLines={1} style={{ width: 92 }}>{m.name}</Text>
              <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: t.surfaceAlt, overflow: 'hidden' }}><View style={{ width: `${Math.max(4, (m.sets / top) * 100)}%`, height: '100%', borderRadius: 4, backgroundColor: t.accent }} /></View>
              <Text v="small" tone="muted" style={{ width: 74, textAlign: 'right', fontFamily: fonts.mono }}>{m.sets} {m.sets === 1 ? 'set' : 'sets'}</Text>
            </View>
          ))}
          <Text v="caption" tone="muted">Counted from your sets. A muscle that only assists counts as half a set, a stabiliser as a fifth.</Text>
        </View>
      ) : null}
      <View style={{ gap: 4 }}>
        <Text v="heading" accessibilityRole="header">Consistency</Text>
        <Text v="small">
          {c.sessionsThisWeek >= c.weeklyTarget ? `Weekly target reached: ${c.sessionsThisWeek} of ${c.weeklyTarget} training days.` : `${c.sessionsThisWeek} of ${c.weeklyTarget} training days this week.`}
          {c.weeksOnTarget > 1 ? ` That is ${c.weeksOnTarget} weeks in a row on target.` : c.streakDays > 1 ? ` ${c.streakDays} training days without a long gap.` : ''}
        </Text>
      </View>
    </View>
  );
};

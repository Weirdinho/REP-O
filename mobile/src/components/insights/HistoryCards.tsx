import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { PersonalRecord, WorkoutSession } from '@shared/types/repwise';
import { shortDay } from '@shared/utils/muscleMapClient';
import { totalIn, vol, wUnit, wt } from '@shared/utils/units';
import { useTheme } from '@/theme';
import { Button, Card, Row, Text } from '@/components/ui';
import { ActivityBarChart } from '@/components/Charts';

const FEW = 5;
const More: React.FC<{ all: boolean; total: number; onToggle: () => void }> = ({ all, total, onToggle }) =>
  total > FEW ? <Button small variant="secondary" title={all ? 'Show less' : `Show all ${total}`} onPress={onToggle} /> : null;

/** Every saved workout, newest first, with the volume of the last seven on top. */
export const WorkoutHistoryCard: React.FC<{ sessions: WorkoutSession[] }> = ({ sessions }) => {
  const t = useTheme();
  const [all, setAll] = useState(false);
  const bars = sessions.filter((s) => s.totalVolumeKg > 0).slice(0, 7).reverse().map((s) => ({ label: s.completedAt.slice(5, 10), value: totalIn(s.totalVolumeKg, 'kg'), highlight: true }));
  return (
    <Card>
      <Text v="heading">Workout history</Text>
      {bars.length > 1 ? <><Text v="small" tone="muted">Volume of your last {bars.length} workouts ({wUnit()})</Text><ActivityBarChart data={bars} /></> : null}
      {(all ? sessions : sessions.slice(0, FEW)).map((s, i) => (
        <View key={s.id} style={{ gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: t.border, paddingTop: i ? 10 : 0 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{s.title}</Text>
            <Text v="small" tone="muted">{shortDay(s.completedAt)}</Text>
          </Row>
          <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{s.totalSets} sets · {vol(s.totalVolumeKg)} · {Math.round(s.durationSec / 60)} min</Text>
        </View>
      ))}
      <More all={all} total={sessions.length} onToggle={() => setAll((v) => !v)} />
    </Card>
  );
};

/** Best set of every lift. */
export const RecordsCard: React.FC<{ records: PersonalRecord[] }> = ({ records }) => {
  const t = useTheme();
  const [all, setAll] = useState(false);
  const sorted = [...records].sort((a, b) => b.achievedAt.localeCompare(a.achievedAt));
  return (
    <Card>
      <Text v="heading">Personal records</Text>
      {sorted.length === 0 ? <Text v="small" tone="muted">No records with weights yet.</Text> : null}
      {(all ? sorted : sorted.slice(0, FEW)).map((pr, i) => (
        <Pressable key={pr.exerciseId} onPress={() => router.push(`/exercise/${pr.exerciseId}`)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, borderTopWidth: i ? 1 : 0, borderTopColor: t.border, paddingTop: i ? 10 : 0 }}>
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong" numberOfLines={1}>{pr.exerciseName}</Text>
            <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{wt(pr.weightKg)} × {pr.reps} · {shortDay(pr.achievedAt)}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text v="mono" tone="accent" style={{ fontWeight: '700' }}>{wt(pr.estimated1RM)}</Text>
            <Text v="caption" tone="muted">est. 1RM</Text>
          </View>
        </Pressable>
      ))}
      <More all={all} total={sorted.length} onToggle={() => setAll((v) => !v)} />
    </Card>
  );
};

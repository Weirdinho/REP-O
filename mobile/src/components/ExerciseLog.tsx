import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { exerciseLog } from '@shared/utils/exerciseLog';
import { shortDay } from '@shared/utils/muscleMapClient';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Button, Card, Row, Text } from '@/components/ui';

const FEW = 3;

/** The sets this person logged for one exercise, newest first. Shown only once there is something to show. */
export const ExerciseLog: React.FC<{ exerciseId: string }> = ({ exerciseId }) => {
  const t = useTheme();
  const { sessions } = useApp();
  const [all, setAll] = useState(false);
  const log = useMemo(() => exerciseLog(sessions, exerciseId), [sessions, exerciseId]);
  if (!log.length) return null;
  return (
    <Card>
      <Text v="heading">Your history</Text>
      {(all ? log : log.slice(0, FEW)).map((s, i) => (
        <View key={s.id} style={{ gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: t.border, paddingTop: i ? 10 : 0 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{s.workout}</Text>
            <Text v="small" tone="muted">{shortDay(s.date)}</Text>
          </Row>
          <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{s.sets.join(' · ')}</Text>
        </View>
      ))}
      {log.length > FEW ? <Button small variant="secondary" title={all ? 'Show less' : `Show all ${log.length}`} onPress={() => setAll((v) => !v)} /> : null}
    </Card>
  );
};

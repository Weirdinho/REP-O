/** Shared editor rows for a plan's exercises (used by the custom plan editor and the AI/split builder draft). */
import React from 'react';
import { View } from 'react-native';
import type { PlannedExercise } from '@shared/types/repwise';
import { Card, Field, IconButton, Text } from '@/components/ui';

export const PlanExerciseRows: React.FC<{
  exercises: PlannedExercise[];
  onChange: (next: PlannedExercise[]) => void;
  removable?: boolean;
}> = ({ exercises, onChange, removable }) => {
  const patch = (idx: number, p: Partial<PlannedExercise>) =>
    onChange(exercises.map((e, i) => (i === idx ? { ...e, ...p } : e)));
  return (
    <View style={{ gap: 10 }}>
      {exercises.map((ex, idx) => (
        <Card key={`${ex.exerciseId}-${idx}`} alt style={{ padding: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text v="bodyStrong" numberOfLines={2}>{ex.exerciseName}</Text>
              <Text v="small" tone="muted" numberOfLines={1}>
                {ex.targetMuscles.join(' · ')}
                {ex.suggestedWeightKg ? ` · Suggested ${ex.suggestedWeightKg} kg` : ''}
              </Text>
            </View>
            {removable ? (
              <IconButton name="trash-outline" label={`Remove ${ex.exerciseName}`} onPress={() => onChange(exercises.filter((_, i) => i !== idx))} />
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Field
                label="Sets"
                keyboardType="number-pad"
                value={String(ex.sets)}
                onChangeText={(v) => patch(idx, { sets: Math.min(20, Math.max(1, Number(v.replace(/\D/g, '')) || 1)) })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Reps" value={ex.reps} onChangeText={(v) => patch(idx, { reps: v.slice(0, 30) })} />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label="Rest (s)"
                keyboardType="number-pad"
                value={String(ex.restSec)}
                onChangeText={(v) => patch(idx, { restSec: Math.min(900, Number(v.replace(/\D/g, '')) || 0) })}
              />
            </View>
          </View>
        </Card>
      ))}
    </View>
  );
};

/** Shared editor rows for a plan's exercises (used by the custom plan editor and the AI/split builder draft). */
import { planW, wt } from '@shared/utils/units';
import React from 'react';
import { View } from 'react-native';
import type { PlannedExercise } from '@shared/types/repwise';
import { Pressable } from 'react-native';
import { Button, Card, Field, Icon, IconButton, Text, tap } from '@/components/ui';
import { useTheme } from '@/theme';

/** Superset groups are runs of ≥2 consecutive exercises sharing a number; renumber runs 1..n, clear singletons. */
export function normalizeSupersets(items: PlannedExercise[]): PlannedExercise[] {
  const out = items.map((e) => ({ ...e }));
  let n = 0;
  let i = 0;
  while (i < out.length) {
    const g = out[i].supersetGroup;
    let j = i + 1;
    if (g !== undefined) while (j < out.length && out[j].supersetGroup === g) j++;
    if (g !== undefined && j - i >= 2) {
      n += 1;
      for (let k = i; k < j; k++) out[k].supersetGroup = Math.min(20, n);
    } else {
      for (let k = i; k < j; k++) delete out[k].supersetGroup;
    }
    i = j;
  }
  return out;
}

export const PlanExerciseRows: React.FC<{
  exercises: PlannedExercise[];
  onChange: (next: PlannedExercise[]) => void;
  removable?: boolean;
  onReplace?: (ex: PlannedExercise) => void;
  /** What the person needs for the exercise, in words. */
  needs?: (ex: PlannedExercise) => string;
}> = ({ exercises, onChange, removable, onReplace, needs }) => {
  const t = useTheme();
  const toggleLink = (idx: number) => {
    const next = exercises.map((e) => ({ ...e }));
    const linked = next[idx].supersetGroup !== undefined && next[idx].supersetGroup === next[idx - 1].supersetGroup;
    if (linked) {
      delete next[idx].supersetGroup;
    } else {
      const g = next[idx - 1].supersetGroup ?? Math.max(0, ...next.map((e) => e.supersetGroup ?? 0)) + 1;
      const old = next[idx].supersetGroup;
      next[idx - 1].supersetGroup = g;
      next.forEach((e, i) => { if (i === idx || (old !== undefined && e.supersetGroup === old)) e.supersetGroup = g; });
    }
    onChange(normalizeSupersets(next));
  };
  const patch = (idx: number, p: Partial<PlannedExercise>) =>
    onChange(exercises.map((e, i) => (i === idx ? { ...e, ...p } : e)));
  return (
    <View style={{ gap: 10 }}>
      {exercises.map((ex, idx) => (
        <Card key={`${ex.exerciseId}-${idx}`} alt style={{ padding: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              {ex.supersetGroup !== undefined ? <Text v="caption" tone="accent">Superset {String.fromCharCode(64 + ((ex.supersetGroup - 1) % 26) + 1)}</Text> : null}
              <Text v="bodyStrong" numberOfLines={2}>{ex.exerciseName}</Text>
              <Text v="small" tone="muted" numberOfLines={1}>
                {ex.targetMuscles.join(' · ')}{needs ? ` · ${needs(ex)}` : ''}
                {ex.suggestedWeightKg ? ` · Suggested ${wt(planW(ex.suggestedWeightKg))}` : ''}
              </Text>
            </View>
            {removable ? (
              <IconButton name="trash-outline" label={`Remove ${ex.exerciseName}`} onPress={() => onChange(normalizeSupersets(exercises.filter((_, i) => i !== idx)))} />
            ) : null}
          </View>
          {ex.notes ? <Text v="small">{ex.notes}</Text> : null}
          {ex.why ? <Text v="small" tone="muted">Why: {ex.why}</Text> : null}
          {idx > 0 ? (
            <Pressable
              onPress={() => { tap(); toggleLink(idx); }}
              accessibilityRole="button"
              accessibilityState={{ selected: ex.supersetGroup !== undefined && ex.supersetGroup === exercises[idx - 1].supersetGroup }}
              accessibilityLabel={ex.supersetGroup !== undefined && ex.supersetGroup === exercises[idx - 1].supersetGroup ? `Unlink ${ex.exerciseName} from previous exercise` : `Superset ${ex.exerciseName} with previous exercise`}
              style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: ex.supersetGroup !== undefined && ex.supersetGroup === exercises[idx - 1].supersetGroup ? t.accent : t.border }}
            >
              <Icon name="link" size={16} color={t.accentText} />
              <Text v="caption">{ex.supersetGroup !== undefined && ex.supersetGroup === exercises[idx - 1].supersetGroup ? 'Superset with previous · tap to unlink' : 'Superset with previous'}</Text>
            </Pressable>
          ) : null}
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
          {onReplace ? <Button title="Replace" small variant="secondary" icon="swap-horizontal" onPress={() => onReplace(ex)} /> : null}
        </Card>
      ))}
    </View>
  );
};

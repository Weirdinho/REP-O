/** Shared editor rows for a plan's exercises (used by the custom plan editor and the AI/split builder draft). */
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { FigureThumb } from '@/components/FigureThumb';
import { Button, Card, Icon, IconButton, Text, tap } from '@/components/ui';
import { LinkButton, PickRow, SetRows } from '@/components/workout/SetInputs';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import type { PlannedExercise } from '@shared/types/repwise';
import { moveItem } from '@shared/utils/circuitLogic';
import { bodyOnly, guideFor, plannedSets, setsLine, weightsLine, withSets } from '@shared/utils/setPlan';
import { REST_CHOICES, buildPreviousMap } from '@shared/utils/workoutLogic';

/** Superset groups are runs of ≥2 consecutive exercises sharing a number; renumber runs 1..n, clear singletons. */
export function normalizeSupersets<T extends PlannedExercise>(items: T[]): T[] {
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

const clock = (sec: number) => (sec < 60 ? `${sec} s` : sec % 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec / 60} min`);
/** `uid` keeps an exercise apart from its neighbours while the list is reordered; it is not saved. */
export type PlanRow = PlannedExercise & { uid?: string };

/** One card per exercise: closed it is one line, open it has the sets. Only one is open at a time. */
export const PlanExerciseRows = <T extends PlanRow>({ exercises, onChange, removable, onReplace, needs, open: given, onOpen }: {
  exercises: T[];
  onChange: (next: T[]) => void;
  /** The person's own plan: exercises can also be moved and removed. */
  removable?: boolean;
  onReplace?: (ex: T) => void;
  /** What the person needs for the exercise, in words. */
  needs?: (ex: T) => string;
  open?: number | null;
  onOpen?: (index: number | null) => void;
}) => {
  const t = useTheme();
  const { exercises: library, sessions } = useApp();
  const previous = useMemo(() => buildPreviousMap(sessions), [sessions]);
  const [own, setOwn] = useState<number | null>(null);
  const open = given === undefined ? own : given, setOpen = onOpen ?? setOwn;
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
  const put = (idx: number, next: T) => onChange(exercises.map((e, i) => (i === idx ? next : e)));
  const move = (idx: number, to: number) => { setOpen(to); onChange(normalizeSupersets(moveItem(exercises, idx, to))); };
  return (
    <View style={{ gap: 10 }}>
      {exercises.map((ex, idx) => {
        const cat = library.find((e) => e.id === ex.exerciseId), isOpen = open === idx, guide = guideFor(ex, cat?.recommendedReps), weights = weightsLine(ex);
        const linked = idx > 0 && ex.supersetGroup !== undefined && ex.supersetGroup === exercises[idx - 1].supersetGroup;
        const last = previous.get(ex.exerciseId)?.sets.filter((s) => s.type !== 'warmup' && s.reps > 0).slice(0, 20);
        const redo = last?.length ? withSets(ex, last.map((s) => ({ reps: s.reps, ...(s.weightKg > 0 || !bodyOnly(cat?.equipment) ? { weightKg: s.weightKg } : {}) })), guide) : null;
        return (
          <Card key={ex.uid ?? `${ex.exerciseId}-${idx}`} alt style={{ padding: 12, borderColor: isOpen ? t.accent : t.border }}>
            <Pressable onPress={() => { tap(); setOpen(isOpen ? null : idx); }} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} accessibilityLabel={`${idx + 1}. ${ex.exerciseName}, ${setsLine(ex)}${weights ? `, ${weights}` : ''}. ${isOpen ? 'Close' : 'Change sets, reps and weight'}`} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <FigureThumb exercise={cat} size={48} />
              <View style={{ flex: 1 }}>
                {ex.supersetGroup !== undefined ? <Text v="caption" tone="accent">Superset {String.fromCharCode(64 + ((ex.supersetGroup - 1) % 26) + 1)}</Text> : null}
                <Text v="bodyStrong" numberOfLines={2}>{idx + 1}. {ex.exerciseName}</Text>
                <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{setsLine(ex)}{weights ? ` · ${weights}` : ''}</Text>
                {needs ? <Text v="small" tone="muted">{needs(ex)}</Text> : null}
              </View>
              <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
            </Pressable>
            {isOpen ? (
              <View style={{ gap: 12 }}>
                {redo ? <LinkButton icon="time-outline" label={`Use last time: ${setsLine(redo)}${weightsLine(redo) ? ` · ${weightsLine(redo)}` : ''}`} onPress={() => put(idx, { ...redo, ...(ex.uid ? { uid: ex.uid } : {}) } as T)} /> : null}
                <SetRows key={ex.uid ?? ex.exerciseId} name={ex.exerciseName} rows={plannedSets(ex)} guide={guide} equipment={cat?.equipment} last={last} weighted={!bodyOnly(cat?.equipment)} onChange={(rows) => put(idx, withSets(ex, rows, guide) as T)} />
                <PickRow label="Rest between sets" value={ex.restSec} options={[...REST_CHOICES]} text={clock} onPick={(restSec) => put(idx, { ...ex, restSec })} />
              </View>
            ) : null}
            {ex.notes ? <Text v="small">{ex.notes}</Text> : null}
            {ex.why ? <Text v="small" tone="muted">Why: {ex.why}</Text> : null}
            {(isOpen || !removable) && (idx > 0 || onReplace || removable) ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                {removable ? (
                  <>
                    <IconButton name="arrow-up" label={`Move ${ex.exerciseName} up`} onPress={() => idx > 0 && move(idx, idx - 1)} style={{ opacity: idx === 0 ? 0.3 : 1 }} />
                    <IconButton name="arrow-down" label={`Move ${ex.exerciseName} down`} onPress={() => idx < exercises.length - 1 && move(idx, idx + 1)} style={{ opacity: idx === exercises.length - 1 ? 0.3 : 1 }} />
                    <IconButton name="trash-outline" label={`Remove ${ex.exerciseName}`} onPress={() => { onChange(normalizeSupersets(exercises.filter((_, i) => i !== idx))); setOpen(exercises.length > 1 ? Math.min(idx, exercises.length - 2) : null); }} />
                  </>
                ) : null}
                {onReplace ? <Button title="Replace" small variant="secondary" icon="swap-horizontal" onPress={() => onReplace(ex)} /> : null}
                {idx > 0 ? <LinkButton icon="link" label={linked ? 'Unlink superset' : 'Superset with previous'} a11y={linked ? `Unlink ${ex.exerciseName} from previous exercise` : `Superset ${ex.exerciseName} with previous exercise`} onPress={() => toggleLink(idx)} /> : null}
              </View>
            ) : null}
            {isOpen && removable && exercises[idx + 1] ? <Button title={`Next: ${exercises[idx + 1].exerciseName}`} small variant="secondary" onPress={() => setOpen(idx + 1)} /> : null}
          </Card>
        );
      })}
    </View>
  );
};

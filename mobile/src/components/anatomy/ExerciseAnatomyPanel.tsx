/**
 * "Muscles worked" panel for the exercise detail screen: anatomical map in targeting mode, role legend, muscle chips grouped
 * by role and an info sheet per muscle (with other exercises for it). Roles come from `exercise.anatomy` (server) and fall back
 * to the shared resolver, so it also works for exercises without server data.
 */
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { nearestView, viewsForMuscle, SHORT_LABELS, type BodyView, type FineMuscleId } from '@shared/data/anatomy/body';
import { exerciseAnatomy, exercisesTargeting, roleRecord } from '@shared/utils/muscleMapClient';
import type { Exercise } from '@shared/types/repwise';
import { radius, useTheme } from '@/theme';
import { Badge, Card, Row, Sheet, Text, tap } from '@/components/ui';
import { AnatomyInfoCard, AnatomyMap, MuscleLegend, type MapRole } from './AnatomyMap';

const ROLES: Array<{ role: MapRole; title: string; hint: string }> = [
  { role: 'primary', title: 'Primary', hint: 'Do most of the work' },
  { role: 'secondary', title: 'Secondary', hint: 'Help the movement' },
  { role: 'stabiliser', title: 'Stabilising', hint: 'Hold position' },
];
const ROLE_NAME: Record<MapRole, string> = { primary: 'Primary', secondary: 'Secondary', stabiliser: 'Stabilising' };

/** A chip whose border says the role without colour: solid thick = primary, solid thin = secondary, dashed = stabilising. */
const MuscleChip = memo(function MuscleChip({ id, role, selected, onPress }: { id: FineMuscleId; role: MapRole; selected: boolean; onPress: (id: FineMuscleId) => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => { tap(); onPress(id); }}
      accessibilityRole="button"
      accessibilityLabel={`${SHORT_LABELS[id]}, ${ROLE_NAME[role].toLowerCase()} muscle. Opens details`}
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        minHeight: 40,
        paddingHorizontal: 12,
        borderRadius: radius.pill,
        justifyContent: 'center',
        borderWidth: role === 'primary' ? 2 : 1.25,
        borderStyle: role === 'stabiliser' ? 'dashed' : 'solid',
        borderColor: selected ? t.text : role === 'primary' ? t.accentText : t.border,
        backgroundColor: role === 'primary' ? (t.isDark ? 'rgba(183,243,107,0.14)' : 'rgba(183,243,107,0.35)') : selected ? t.surfaceAlt : t.surface,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text v="caption" style={{ fontWeight: role === 'primary' ? '700' : '600' }}>{SHORT_LABELS[id]}</Text>
    </Pressable>
  );
});

export const ExerciseAnatomyPanel: React.FC<{ exercise: Exercise; exercises: Exercise[]; onOpenExercise: (id: string) => void }> = ({ exercise, exercises, onOpenExercise }) => {
  const t = useTheme();
  const anatomy = useMemo(() => exerciseAnatomy(exercise), [exercise]);
  const roles = useMemo(() => roleRecord(anatomy), [anatomy]);
  const all = useMemo(() => [...anatomy.primary, ...anatomy.secondary, ...anatomy.stabilisers], [anatomy]);
  const [view, setView] = useState<BodyView>(() => nearestView(all));
  const [selected, setSelected] = useState<FineMuscleId | null>(null);
  useEffect(() => { setView(nearestView(all)); setSelected(null); }, [exercise.id, all]);

  const onSelect = useCallback((id: FineMuscleId | null) => setSelected(id), []);
  const onChip = useCallback((id: FineMuscleId) => {
    const views = viewsForMuscle(id);
    setView((v) => (views.length && !views.includes(v) ? views[0] : v));
    setSelected(id);
  }, []);

  const note = anatomy.note;
  const present = ROLES.filter((r) => (r.role === 'primary' ? anatomy.primary : r.role === 'secondary' ? anatomy.secondary : anatomy.stabilisers).length > 0);
  const others = useMemo(
    () => (selected ? exercisesTargeting(exercises, selected, { excludeId: exercise.id, limit: 6 }) : []),
    [exercises, selected, exercise.id],
  );
  const selectedRole = selected ? roles[selected] : undefined;
  const hover = useCallback((id: FineMuscleId) => `${SHORT_LABELS[id]}${roles[id] ? ` · ${ROLE_NAME[roles[id]!].toLowerCase()}` : ''}`, [roles]);

  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Text v="heading" style={{ flex: 1 }}>Muscles worked</Text>
          {anatomy.basis === 'derived' ? <Badge label="Less specific mapping" tone="muted" /> : null}
        </Row>
        {anatomy.basis === 'derived' ? (
          <Text v="small" tone="muted">This exercise uses a broader muscle region because no detailed mapping exists for it yet.</Text>
        ) : null}
      </View>

      <AnatomyMap view={view} onViewChange={setView} mode="targeting" roles={roles} selected={selected} onSelect={onSelect} hoverLabel={hover} />
      <MuscleLegend present={present.map((p) => p.role)} />

      {present.length === 0 ? (
        <Text v="small" tone="muted">No muscle mapping is available for this exercise yet.</Text>
      ) : (
        <View style={{ gap: 12 }}>
          {present.map(({ role, title, hint }) => {
            const ids = role === 'primary' ? anatomy.primary : role === 'secondary' ? anatomy.secondary : anatomy.stabilisers;
            return (
              <View key={role} style={{ gap: 6 }} accessibilityRole="summary">
                <Text v="label" tone="muted" accessibilityRole="header">{title} · {hint}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {ids.map((id) => <MuscleChip key={id} id={id} role={role} selected={selected === id} onPress={onChip} />)}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {note ? (
        <View style={{ gap: 4, padding: 12, borderCurve: 'continuous', borderRadius: radius.md, backgroundColor: t.surfaceAlt }}>
          <Text v="label" tone="muted">Why these muscles</Text>
          <Text v="small" tone="soft">{note}</Text>
        </View>
      ) : null}

      <Text v="caption" tone="muted">Shows which muscles the exercise is commonly described as working. It is not measured muscle activation.</Text>

      <Sheet visible={!!selected} onClose={() => setSelected(null)} title={selected ? SHORT_LABELS[selected] : undefined}>
        <AnatomyInfoCard muscle={selected} role={selectedRole} />
        <View style={{ gap: 8 }}>
          <Text v="heading">Other exercises for this muscle</Text>
          {others.length === 0 ? (
            <Text v="small" tone="muted">No other exercises in the library are mapped to this muscle.</Text>
          ) : (
            others.map(({ exercise: o, role }) => (
              <Card
                key={o.id}
                alt
                onPress={() => { setSelected(null); onOpenExercise(o.id); }}
                style={{ gap: 2 }}
              >
                <Text v="bodyStrong">{o.name}</Text>
                <Text v="small" tone="muted">{ROLE_NAME[role]} muscle · {o.equipment}</Text>
              </Card>
            ))
          )}
        </View>
      </Sheet>
    </Card>
  );
};

export default ExerciseAnatomyPanel;

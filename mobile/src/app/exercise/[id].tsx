import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { useExercisePrefs } from '@/lib/exercisePrefs';
import { useTheme } from '@/theme';
import { FigureThumb } from '@/components/FigureThumb';
import { Badge, Button, Card, EmptyState, Header, Icon, IconButton, Row, Screen, Segmented, Text } from '@/components/ui';
import { ExerciseFigure } from '@/components/ExerciseFigure';
import { ExerciseAnatomyPanel } from '@/components/anatomy/ExerciseAnatomyPanel';
import { movementPattern } from '@shared/utils/movementPattern';
import { findAlternatives } from '@shared/utils/alternatives';
import { canDoAtHome } from '@shared/utils/workoutGen/metadata';
import { userEquipmentTags } from '@shared/utils/exerciseFilters';
import type { Exercise } from '@shared/types/repwise';
import { ExerciseLog } from '@/components/ExerciseLog';

const Dots: React.FC<{ items: string[]; color: string }> = ({ items, color }) => (
  <View style={{ gap: 10 }}>
    {items.map((s, i) => (
      <Row key={i} style={{ alignItems: 'flex-start', gap: 10 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color, marginTop: 7 }} />
        <Text v="small" tone="soft" style={{ flex: 1 }}>{s}</Text>
      </Row>
    ))}
  </View>
);

const FormGuide: React.FC<{ ex: Exercise }> = ({ ex }) => {
  const t = useTheme();
  const [tab, setTab] = useState<'form' | 'steps'>('form');
  return (
    <View style={{ gap: 12 }}>
      <Segmented options={[{ value: 'form', label: 'Form' }, { value: 'steps', label: 'Steps' }]} value={tab} onChange={(v) => setTab(v as 'form' | 'steps')} />
      {tab === 'form' ? (
        <>
          <Card style={{ gap: 12 }}>
            <Row style={{ gap: 8 }}><Icon name="checkmark-circle" size={18} color={t.accentText} /><Text v="heading">Do</Text></Row>
            <Dots items={ex.correctTechnique} color={t.accent} />
          </Card>
          {ex.commonMistakes.length > 0 ? (
            <Card style={{ gap: 12, borderColor: 'rgba(239,68,68,0.35)', backgroundColor: 'rgba(239,68,68,0.06)' }}>
              <Row style={{ gap: 8 }}><Icon name="close-circle" size={18} color="#EF4444" /><Text v="heading">Avoid</Text></Row>
              <Dots items={ex.commonMistakes} color="#EF4444" />
            </Card>
          ) : null}
          {ex.safetyTips.length > 0 ? (
            <Card style={{ gap: 12, borderColor: 'rgba(245,158,11,0.4)', backgroundColor: 'rgba(245,158,11,0.07)' }}>
              <Row style={{ gap: 8 }}><Icon name="shield-checkmark" size={18} color="#F59E0B" /><Text v="heading">Stay safe</Text></Row>
              <View style={{ gap: 8 }}>{ex.safetyTips.map((x, i) => <Text key={i} v="small" tone="soft">{x}</Text>)}</View>
            </Card>
          ) : null}
        </>
      ) : (
        <Card style={{ gap: 16 }}>
          <View style={{ gap: 6 }}>
            <Text v="heading">Set up</Text>
            <Text v="small" tone="soft">{ex.startingPosition}</Text>
          </View>
          <View style={{ gap: 10 }}>
            <Text v="heading">Move</Text>
            {ex.movementSequence.map((step, i) => (
              <Row key={i} style={{ alignItems: 'flex-start', gap: 12 }}>
                <View style={{ width: 24, height: 24, borderCurve: 'continuous', borderRadius: 12, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Text v="mono" style={{ color: t.onAccent, fontSize: 12, fontWeight: '700' }}>{i + 1}</Text>
                </View>
                <Text v="small" tone="soft" style={{ flex: 1, paddingTop: 2 }}>{step}</Text>
              </Row>
            ))}
          </View>
          <View style={{ height: 1, backgroundColor: t.border }} />
          <View style={{ gap: 4 }}>
            <Text v="heading">Breathe</Text>
            <Text v="small" tone="soft">{ex.breathingInstructions}</Text>
          </View>
        </Card>
      )}
    </View>
  );
};

const Disclosure: React.FC<{ title: string; count: number; children: React.ReactNode }> = ({ title, count, children }) => {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ gap: 10, padding: 0 }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}, ${count}`}
        style={{ minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Text v="heading">{title} <Text v="small" tone="muted">({count})</Text></Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
      </Pressable>
      {open ? <View style={{ gap: 10, padding: 16, paddingTop: 0 }}>{children}</View> : null}
    </Card>
  );
};

export default function ExerciseDetail() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { exercises, user, notify, setActivePlan } = useApp();
  const ex = exercises.find((e) => e.id === id);
  const { favorites, toggleFavorite, markViewed } = useExercisePrefs(!!user, (m) => notify(m, 'error'));
  const viewedId = ex?.id;
  React.useEffect(() => { if (viewedId) markViewed(viewedId); }, [viewedId, markViewed]);
  const equip = user?.profile.availableEquipment;
  const alternatives = useMemo(
    () => (ex ? findAlternatives(ex, exercises, { owned: equip?.length ? userEquipmentTags(equip) : undefined, canDo: user?.profile.location === 'Home' ? canDoAtHome(equip) : undefined, limit: 6 }) : []),
    [ex, exercises, equip],
  );

  if (!ex) {
    return (
      <Screen>
        <Header title="Exercise" onBack={() => router.back()} />
        <EmptyState title="Exercise not found" body="It may have been removed from the library." action={{ label: 'All Exercises', onPress: () => router.replace('/library') }} />
      </Screen>
    );
  }

  const related = exercises.filter((e) => ex.relatedIds.includes(e.id));

  const train = (e: Exercise) => {
    const plan = {
      id: `quick-${e.id}`,
      title: `Focused Drill: ${e.name}`,
      split: 'Full Body',
      goal: user?.profile.goal || 'General fitness',
      experience: e.difficulty,
      location: e.location,
      durationMin: 15,
      scheduledDays: ['Today'],
      source: 'custom',
      createdAt: new Date().toISOString(),
      exercises: [{
        exerciseId: e.id,
        exerciseName: e.name,
        targetMuscles: [e.muscleGroup],
        sets: e.recommendedSets,
        reps: e.recommendedReps,
        restSec: e.recommendedRestSec,
      }],
    } as unknown as Parameters<typeof setActivePlan>[0];
    setActivePlan(plan);
    notify(`Started workout with ${e.name}.`, 'success');
    router.push(`/workout/quick-${e.id}`);
  };

  return (
    <Screen>
      <Header title={ex.name} onBack={() => router.back()} right={user ? <IconButton name={favorites.includes(ex.id) ? 'heart' : 'heart-outline'} label={favorites.includes(ex.id) ? 'Remove from favourites' : 'Save to favourites'} onPress={() => void toggleFavorite(ex.id)} /> : undefined} />
      <View style={{ gap: 8 }}>
        <Row style={{ flexWrap: 'wrap', gap: 6 }}>
          {[ex.muscleGroup, movementPattern(ex), ex.exerciseType, ex.difficulty, ex.location, ex.equipment].filter((c): c is NonNullable<typeof c> => !!c).map((c) => <Badge key={c} label={c} tone="muted" />)}
        </Row>
        {ex.secondaryMuscles.length > 0 ? <Text v="small" tone="muted">Also works: {ex.secondaryMuscles.join(', ')}</Text> : null}
      </View>

      <Button title="Train This Exercise" icon="add" onPress={() => train(ex)} />

      <ExerciseFigure exercise={ex} legend={false} />

      <ExerciseAnatomyPanel exercise={ex} exercises={exercises} onOpenExercise={(oid) => router.push(`/exercise/${oid}`)} />

      <Card>
        <Text v="heading">Suggested</Text>
        <Row style={{ gap: 10 }}>
          {[['Sets', String(ex.recommendedSets)], ['Reps', ex.recommendedReps], ['Rest', `${ex.recommendedRestSec}s`]].map(([l, v]) => (
            <View key={l} style={{ flex: 1, alignItems: 'center', padding: 10, borderCurve: 'continuous', borderRadius: 12, backgroundColor: t.surfaceAlt }}>
              <Text v="title" style={{ fontSize: 18 }}>{v}</Text>
              <Text v="caption" tone="muted">{l}</Text>
            </View>
          ))}
        </Row>
      </Card>

      <ExerciseLog exerciseId={ex.id} />

      <FormGuide key={ex.id} ex={ex} />

      {alternatives.length > 0 ? (
      <Disclosure title="Alternatives" count={alternatives.length}>
        {alternatives.map((a) => (
          <Card key={a.exercise.id} alt onPress={() => router.push(`/exercise/${a.exercise.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
            <FigureThumb exercise={a.exercise} size={60} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text v="small" tone="muted">{a.exercise.muscleGroup} · {a.exercise.equipment}</Text>
              <Text v="heading">{a.exercise.name}</Text>
              <Text v="small" tone="accent">{a.reason}</Text>
            </View>
          </Card>
        ))}
      </Disclosure>
      ) : null}

      {related.length > 0 ? (
        <Disclosure title="Variations" count={related.length}>
          {related.map((rel) => (
            <Card key={rel.id} alt onPress={() => router.push(`/exercise/${rel.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
              <FigureThumb exercise={rel} size={60} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text v="small" tone="muted">{rel.muscleGroup} · {rel.equipment}</Text>
                <Text v="heading">{rel.name}</Text>
              </View>
            </Card>
          ))}
        </Disclosure>
      ) : null}
    </Screen>
  );
}

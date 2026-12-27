import { track } from '@/lib/telemetry';
import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Button, Card, EmptyState, Header, Icon, Row, Screen, Text } from '@/components/ui';
import { StickFigure } from '@/components/StickFigure';
import { ExerciseAnatomyPanel } from '@/components/anatomy/ExerciseAnatomyPanel';
import { findAlternatives } from '@shared/utils/alternatives';
import { userEquipmentTags } from '@shared/utils/exerciseFilters';
import type { Exercise } from '@shared/types/repwise';

const Bullets: React.FC<{ items: string[]; check?: boolean }> = ({ items, check }) => {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      {items.map((s, i) => (
        <Row key={i} style={{ alignItems: 'flex-start', gap: 8 }}>
          {check ? <Icon name="checkmark-circle" size={18} color={t.accentText} /> : <Text v="small" tone="muted">•</Text>}
          <Text v="small" tone="soft" style={{ flex: 1 }}>{s}</Text>
        </Row>
      ))}
    </View>
  );
};

export default function ExerciseDetail() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { exercises, user, notify, setActivePlan } = useApp();
  const ex = exercises.find((e) => e.id === id);
  useEffect(() => { if (ex) track('exercise_viewed', { exercise_id: ex.id, muscle_group: ex.muscleGroup }); }, [ex?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const equip = user?.profile.availableEquipment;
  const alternatives = useMemo(
    () => (ex ? findAlternatives(ex, exercises, { owned: equip?.length ? userEquipmentTags(equip) : undefined, limit: 6 }) : []),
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

  const lockedPro = ex.isPro && user?.planTier !== 'pro';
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
      <Header title={ex.name} onBack={() => router.back()} />
      <View style={{ gap: 4 }}>
        <Text v="small" tone="muted">{ex.muscleGroup} · {ex.exerciseType} · {ex.difficulty} · {ex.location}</Text>
        <Text v="small" tone="muted">
          Equipment: {ex.equipment}
          {ex.secondaryMuscles.length > 0 && ` · Secondary: ${ex.secondaryMuscles.join(', ')}`}
        </Text>
      </View>

      {lockedPro ? (
        <Button title="Unlock Pro Breakdown" icon="lock-closed" onPress={() => router.push('/subscription')} />
      ) : (
        <Button title="Train This Exercise" icon="add" onPress={() => train(ex)} />
      )}

      <StickFigure exercise={ex} hideMuscles />

      <ExerciseAnatomyPanel exercise={ex} exercises={exercises} onOpenExercise={(oid) => router.push(`/exercise/${oid}`)} />

      <Card>
        <Text v="heading">Prescription Baseline</Text>
        <Row style={{ gap: 10 }}>
          {[['Sets', String(ex.recommendedSets)], ['Reps', ex.recommendedReps], ['Rest', `${ex.recommendedRestSec}s`]].map(([l, v]) => (
            <View key={l} style={{ flex: 1, alignItems: 'center', padding: 10, borderRadius: 12, backgroundColor: t.surfaceAlt }}>
              <Text v="title" style={{ fontSize: 18 }}>{v}</Text>
              <Text v="caption" tone="muted">{l}</Text>
            </View>
          ))}
        </Row>
      </Card>

      <Card style={{ gap: 18 }}>
        <View style={{ gap: 6 }}>
          <Text v="heading">1. Starting Position</Text>
          <Text v="small" tone="soft">{ex.startingPosition}</Text>
        </View>
        <View style={{ gap: 8 }}>
          <Text v="heading">2. Movement Sequence</Text>
          {ex.movementSequence.map((step, i) => (
            <Row key={i} style={{ alignItems: 'flex-start', gap: 10 }}>
              <Text v="mono" tone="accent" style={{ fontSize: 12, fontWeight: '700' }}>0{i + 1}.</Text>
              <Text v="small" tone="soft" style={{ flex: 1 }}>{step}</Text>
            </Row>
          ))}
        </View>
        <View style={{ gap: 8 }}>
          <Text v="heading">3. Correct Technique Cues</Text>
          <Bullets items={ex.correctTechnique} check />
        </View>
        <View style={{ gap: 6 }}>
          <Text v="heading">4. Breathing Pattern</Text>
          <Text v="small" tone="soft">{ex.breathingInstructions}</Text>
        </View>
        <View style={{ height: 1, backgroundColor: t.border }} />
        <View style={{ gap: 8 }}>
          <Text v="heading">Common Mistakes</Text>
          <Bullets items={ex.commonMistakes} />
        </View>
        <View style={{ gap: 8 }}>
          <Row style={{ gap: 6 }}>
            <Icon name="shield-checkmark" size={18} color={t.accentText} />
            <Text v="heading">Safety Tips</Text>
          </Row>
          <Bullets items={ex.safetyTips} />
        </View>
      </Card>

      <View style={{ gap: 10 }}>
        <Text v="title">Alternatives</Text>
        {alternatives.length === 0 ? (
          <Card alt><Text v="small" tone="muted">No similar exercises found in the library.</Text></Card>
        ) : (
          <>
            <Text v="small" tone="muted">Train the same muscles{equip?.length ? ', ranked by the equipment you own' : ''}.</Text>
            {alternatives.map((a) => (
              <Card key={a.exercise.id} onPress={() => router.push(`/exercise/${a.exercise.id}`)} style={{ gap: 2 }}>
                <Text v="small" tone="muted">{a.exercise.muscleGroup} · {a.exercise.equipment}</Text>
                <Text v="heading">{a.exercise.name}</Text>
                <Text v="small" tone="accent">{a.reason}</Text>
              </Card>
            ))}
          </>
        )}
      </View>

      {related.length > 0 && (
        <View style={{ gap: 10 }}>
          <Text v="title">Variations & Related Exercises</Text>
          {related.map((rel) => (
            <Card key={rel.id} onPress={() => router.push(`/exercise/${rel.id}`)} style={{ gap: 2 }}>
              <Text v="small" tone="muted">{rel.muscleGroup} · {rel.equipment}</Text>
              <Text v="heading">{rel.name}</Text>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

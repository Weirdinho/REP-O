import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts } from '@/theme';
import { Button, Card, ConfirmSheet, EmptyState, IconButton, Screen, Text } from '@/components/ui';
import type { WorkoutPlan } from '@shared/types/repwise';

export default function PlansScreen() {
  const { plans, setPlans, user, notify, refreshUserData } = useApp();
  const [openId, setOpenId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<WorkoutPlan | null>(null);
  const [deleting, setDeleting] = useState(false);
  const expanded = openId ?? plans[0]?.id;

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api(`/api/plans/${toDelete.id}`, { method: 'DELETE' });
      setPlans((prev) => prev.filter((p) => p.id !== toDelete.id));
      notify('Workout plan deleted.', 'info');
      setToDelete(null);
    } catch (err) {
      notify(errorMessage(err, 'Could not delete plan.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  // Free accounts are capped at 3 saved plans (the server enforces it; this just sends them to upgrade sooner).
  const atFreeLimit = user?.planTier === 'free' && plans.length >= 3;
  const create = (path: '/plan/edit' | '/plan/ai') => {
    if (atFreeLimit) {
      notify('Free plan is limited to 3 saved workout plans. Upgrade to REPWISE Pro for unlimited plans.', 'error');
      router.push('/subscription');
      return;
    }
    router.push(path);
  };

  return (
    <Screen onRefresh={refreshUserData}>
      <View>
        <Text v="small" tone="muted">Personalized Routine Builder · {plans.length} Saved Plans</Text>
        <Text v="display">Workout Planner</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Build / AI plan" icon="sparkles" onPress={() => create('/plan/ai')} style={{ flex: 1 }} />
        <Button title="Custom plan" icon="add" variant="secondary" onPress={() => create('/plan/edit')} style={{ flex: 1 }} />
      </View>

      {plans.length === 0 ? (
        <EmptyState icon="calendar-outline" title="No saved routines yet" body="Build or generate one above." />
      ) : (
        plans.map((plan) => {
          const isOpen = expanded === plan.id;
          return (
            <Card key={plan.id} style={isOpen ? { borderColor: '#B7F36B' } : undefined}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4 }}>
                <View style={{ flex: 1 }}>
                  <Text v="small" tone="muted">{plan.split} · {plan.durationMin} min · {plan.scheduledDays.join(', ')}</Text>
                  <Text v="heading" onPress={() => setOpenId(isOpen ? '' : plan.id)}>{plan.title}</Text>
                  <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{plan.exercises.length} exercises</Text>
                </View>
                <IconButton name="create-outline" label={`Edit ${plan.title}`} onPress={() => router.push({ pathname: '/plan/edit', params: { id: plan.id } })} />
                <IconButton name="trash-outline" label={`Delete ${plan.title}`} onPress={() => setToDelete(plan)} />
              </View>
              {isOpen ? (
                <View style={{ gap: 10 }}>
                  <Text v="small" tone="muted">{plan.goal} · {plan.experience} · {plan.location}</Text>
                  {plan.exercises.map((ex, i) => (
                    <View key={`${ex.exerciseId}-${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text v="bodyStrong" onPress={() => router.push(`/exercise/${ex.exerciseId}`)}>0{i + 1}. {ex.exerciseName}</Text>
                        <Text v="small" tone="muted">{ex.targetMuscles.join(' · ')}{ex.notes ? ` — ${ex.notes}` : ''}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text v="small" style={{ fontFamily: fonts.mono }}>{ex.sets} × {ex.reps}</Text>
                        <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{ex.restSec}s rest</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
              <Button title="Start Session" icon="play" onPress={() => router.push(`/workout/${plan.id}`)} />
            </Card>
          );
        })
      )}
      <Text v="small" tone="muted">Training routines are informational guidance—not medical prescriptions or guaranteed fitness outcomes.</Text>

      <ConfirmSheet
        visible={!!toDelete}
        title="Delete this plan?"
        body={toDelete ? `“${toDelete.title}” will be permanently removed.` : undefined}
        confirmLabel="Delete plan"
        destructive
        loading={deleting}
        onConfirm={remove}
        onClose={() => setToDelete(null)}
      />
    </Screen>
  );
}

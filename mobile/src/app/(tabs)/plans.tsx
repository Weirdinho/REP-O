import { planW, wt } from '@shared/utils/units';
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts } from '@/theme';
import { FigureThumb } from '@/components/FigureThumb';
import { Badge, Button, Card, ConfirmSheet, EmptyState, IconButton, Screen, Text } from '@/components/ui';
import type { WorkoutPlan } from '@shared/types/repwise';
import { ResumeWorkoutCard } from '@/components/ResumeWorkoutCard';
import { SyncStatusPill } from '@/components/SyncStatus';
import { estimatePlanSeconds, formatEstimate, stationFromPlanned, targetLabel } from '@shared/utils/circuitLogic';
import { buildDuplicateBody } from '@shared/utils/planDuplicate';
import { planDraftKey, readPlanDraft, setsLine, weightsLine } from '@shared/utils/setPlan';
import { loadRaw, removeRaw } from '@/lib/storage';
import { planUsage } from '@shared/utils/planUsage';
import { gateOf, openPro } from '@/lib/pro';
import { ProgrammeCard } from '@/components/training/ProgrammeCard';

export default function PlansScreen() {
  const { plans, setPlans, user, notify, refreshUserData, planLimits } = useApp();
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
      void removeRaw(planDraftKey(user?.id ?? '', toDelete.id));
      notify('Workout plan deleted.', 'info');
      setToDelete(null);
    } catch (err) {
      notify(errorMessage(err, 'Could not delete plan.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  // Free accounts have a limit on saved plans. The server decides; Pro is explained when someone saves one too many, not before.
  const isPro = user?.planTier === 'pro', usage = planUsage(plans.length, isPro, planLimits.savedPlans);
  // A workout that was being made by hand and not saved yet.
  const [unfinished, setUnfinished] = useState(false);
  useFocusEffect(useCallback(() => {
    let live = true;
    void loadRaw(planDraftKey(user?.id ?? '')).then((raw) => { if (live) setUnfinished(!!readPlanDraft(raw)); });
    return () => { live = false; };
  }, [user?.id]));
  const [duplicating, setDuplicating] = useState<string | null>(null);
  const duplicate = async (plan: WorkoutPlan) => {
    if (duplicating) return;
    setDuplicating(plan.id);
    try {
      const res = await api<{ plan: WorkoutPlan }>('/api/plans', { method: 'POST', body: buildDuplicateBody(plan) });
      setPlans((prev) => [res.plan, ...prev]);
      notify('Circuit duplicated.', 'success');
    } catch (err) {
      notify(errorMessage(err, 'Could not duplicate the circuit.'), 'error');
      const gate = gateOf(err);
      if (gate) openPro(gate);
    } finally {
      setDuplicating(null);
    }
  };

  return (
    <Screen onRefresh={refreshUserData}>
      <Text v="display">Workouts</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Exercises" icon="barbell-outline" variant="secondary" small onPress={() => router.navigate('/library')} style={{ flex: 1 }} />
        <Button title="Cardio & mobility" icon="heart-outline" variant="secondary" small onPress={() => router.push('/cardio')} style={{ flex: 1 }} />
      </View>
      <ResumeWorkoutCard />
      <SyncStatusPill />
      <Button title="Build a workout" icon="sparkles" onPress={() => router.push('/plan/ai')} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title={unfinished ? 'Continue plan' : 'Custom plan'} icon={unfinished ? 'create-outline' : 'add'} variant="secondary" onPress={() => router.push('/plan/edit')} style={{ flex: 1 }} />
        <Button title="New circuit" icon="repeat" variant="secondary" onPress={() => router.push({ pathname: '/plan/edit', params: { kind: 'circuit' } })} style={{ flex: 1 }} />
      </View>

      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 }}>
          <Text v="title" accessibilityRole="header">Saved plans{isPro && plans.length > 0 ? ` (${plans.length})` : ''}</Text>
          {isPro ? null : <Text v="bodyStrong" style={{ fontFamily: fonts.mono, fontSize: 13 }}>{usage.label}</Text>}
        </View>
        {usage.note ? <Text v="small" tone="muted">{usage.note}</Text> : null}
      </View>
      {plans.length === 0 ? (
        <EmptyState icon="calendar-outline" title="No saved plans yet" body="Build your first one above." />
      ) : (
        plans.map((plan) => {
          const isOpen = expanded === plan.id;
          const circuit = plan.kind === 'circuit' && !!plan.circuit;
          return (
            <Card key={plan.id} style={isOpen ? { borderColor: '#B7F36B' } : undefined}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 4 }}>
                <View style={{ flex: 1 }}>
                  {circuit ? <Badge label="Circuit" /> : null}
                  <Text v="small" tone="muted">
                    {circuit ? `${formatEstimate(estimatePlanSeconds(plan))} est.` : `${plan.split} · ${plan.durationMin} min`}
                    {plan.scheduledDays.length ? ` · ${plan.scheduledDays.join(', ')}` : ''}
                  </Text>
                  <Text v="heading" onPress={() => setOpenId(isOpen ? '' : plan.id)}>{plan.title}</Text>
                  <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>
                    {circuit ? `${plan.circuit!.rounds} ${plan.circuit!.rounds === 1 ? 'round' : 'rounds'} · ${plan.exercises.length} stations` : `${plan.exercises.length} exercises`}
                  </Text>
                </View>
                {circuit ? <IconButton name="copy-outline" label={`Duplicate ${plan.title}`} onPress={() => void duplicate(plan)} /> : null}
                <IconButton name="create-outline" label={`Edit ${plan.title}`} onPress={() => router.push({ pathname: '/plan/edit', params: { id: plan.id } })} />
                <IconButton name="trash-outline" label={`Delete ${plan.title}`} onPress={() => setToDelete(plan)} />
              </View>
              {isOpen ? (
                <View style={{ gap: 10 }}>
                  {circuit ? (
                    <Text v="small" tone="muted">
                      {plan.circuit!.intensity} intensity · {plan.circuit!.restBetweenExercisesSec}s rest between exercises · {plan.circuit!.restBetweenRoundsSec}s between rounds
                    </Text>
                  ) : (
                    <Text v="small" tone="muted">{plan.goal} · {plan.experience} · {plan.location}</Text>
                  )}
                  {plan.generation ? (
                    <>
                      <Text v="small">{plan.generation.summary}</Text>
                      {plan.generation.limitations.map((l) => <Text key={l} v="small" tone="soft">{l}</Text>)}
                      <Text v="small" tone="soft">Warm-up ({plan.generation.estimate.warmupMin} min): {plan.generation.warmup.join(' ')}</Text>
                    </>
                  ) : null}
                  {plan.exercises.map((ex, i) => (
                    <View key={`${ex.exerciseId}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <FigureThumb id={ex.exerciseId} />
                      <View style={{ flex: 1 }}>
                        <Text v="bodyStrong" onPress={() => router.push(`/exercise/${ex.exerciseId}`)}>{i + 1}. {ex.exerciseName}</Text>
                        <Text v="small" tone="muted">{ex.targetMuscles.join(' · ')}{ex.notes ? ` — ${ex.notes}` : ''}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', maxWidth: '50%' }}>
                        {circuit ? (
                          <Text v="small" style={{ fontFamily: fonts.mono }}>{targetLabel(stationFromPlanned(ex))}{ex.suggestedWeightKg ? ` · ${wt(planW(ex.suggestedWeightKg))}` : ''}</Text>
                        ) : (
                          <>
                            <Text v="small" style={{ fontFamily: fonts.mono, textAlign: 'right' }}>{setsLine(ex)}</Text>
                            {weightsLine(ex) ? <Text v="small" tone="muted" style={{ fontFamily: fonts.mono, textAlign: 'right' }}>{weightsLine(ex)}</Text> : null}
                            <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{ex.restSec}s rest</Text>
                          </>
                        )}
                      </View>
                    </View>
                  ))}
                  {plan.generation ? <Text v="small" tone="soft">Cooldown ({plan.generation.estimate.cooldownMin} min): {plan.generation.cooldown.join(' ')}</Text> : null}
                </View>
              ) : null}
              <Button title={circuit ? 'Start Circuit' : 'Start Session'} icon="play" onPress={() => router.push(circuit ? `/workout/circuit/${plan.id}` : `/workout/${plan.id}`)} />
            </Card>
          );
        })
      )}
      {plans.length > 0 ? <ProgrammeCard /> : null}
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

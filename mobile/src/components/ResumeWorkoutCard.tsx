import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { Badge, Button, Card, ConfirmSheet, Text } from '@/components/ui';
import { clearDraft, loadDraft, subscribeDraft } from '@/lib/workoutDraft';
import { localSummary, type WorkoutDraft } from '@shared/utils/workoutDraftCore';

/** "Resume workout" for a session that was in progress when the app closed. Renders nothing without a saved draft. */
export const ResumeWorkoutCard: React.FC = () => {
  const { user, boot } = useApp();
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [confirm, setConfirm] = useState(false);
  const userId = user?.id;

  const load = useCallback(() => {
    if (!userId) { setDraft(null); return; }
    void loadDraft(userId).then(setDraft);
  }, [userId]);
  useFocusEffect(load);
  useEffect(() => subscribeDraft(load), [load]);
  useEffect(() => { if (boot === 'ready') load(); }, [boot, load]);

  if (!draft || !userId) return null;
  const done = localSummary(draft.items).sets;
  const total = draft.items.reduce((a, e) => a + e.sets.length, 0);
  const ago = Math.max(1, Math.round((Date.now() - draft.savedAt) / 60000));
  const when = ago < 60 ? `${ago} min ago` : ago < 1440 ? `${Math.round(ago / 60)} h ago` : `${Math.round(ago / 1440)} d ago`;
  return (
    <Card style={{ borderColor: '#B7F36B' }}>
      <Badge label="Workout in progress" />
      <Text v="heading">{draft.plan.title}</Text>
      <Text v="small" tone="muted">{done} of {total} sets logged · saved {when}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Resume workout" icon="play" style={{ flex: 1 }} onPress={() => router.push(`/workout/${draft.planId}`)} />
        <Button title="Discard" variant="secondary" onPress={() => setConfirm(true)} />
      </View>
      <ConfirmSheet
        visible={confirm}
        title="Discard this workout?"
        body="The sets you logged so far will be deleted from this device."
        confirmLabel="Discard workout"
        destructive
        onConfirm={() => { setConfirm(false); void clearDraft(userId); }}
        onClose={() => setConfirm(false)}
      />
    </Card>
  );
};

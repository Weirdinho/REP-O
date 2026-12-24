import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import type { MuscleGroup } from '@shared/types/repwise';
import { useAdmin } from '@/components/admin/AdminContext';
import { Button, Card, Chip, ChipRow, ConfirmSheet, EmptyState, ErrorBanner, Field, IconButton, Screen, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import type { Exercise } from '@shared/types/repwise';

export const MUSCLES: MuscleGroup[] = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Full Body'];

export default function AdminExercises() {
  const { overview, setOverview, reload } = useAdmin();
  const { notify } = useApp();
  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup>('Chest');
  const [equip, setEquip] = useState('Dumbbells');
  const [startPos, setStartPos] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [del, setDel] = useState<Exercise | null>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (overview?.exercises ?? []).filter((e) => !q || e.name.toLowerCase().includes(q) || e.muscleGroup.toLowerCase().includes(q));
  }, [overview, query]);
  if (!overview) return null;

  const add = async () => {
    if (!name.trim()) return setError('Enter an exercise name.');
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ exercise: Exercise }>('/api/admin/exercises', {
        method: 'POST',
        admin: true,
        body: { name: name.trim(), muscleGroup: muscle, equipment: equip.trim(), ...(startPos.trim() ? { startingPosition: startPos.trim() } : {}) },
      });
      setOverview((p) => (p ? { ...p, exercises: [res.exercise, ...p.exercises] } : p));
      setName('');
      setStartPos('');
      notify('Exercise added to catalog.', 'success');
    } catch (err) {
      setError(errorMessage(err, 'Could not add exercise.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await api(`/api/admin/exercises/${del.id}`, { method: 'DELETE', admin: true });
      setOverview((p) => (p ? { ...p, exercises: p.exercises.filter((e) => e.id !== del.id) } : p));
      notify('Exercise removed.', 'info');
      setDel(null);
    } catch (err) {
      notify(errorMessage(err, 'Failed to remove exercise.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen onRefresh={reload} edges={[]} keyboard>
      <Card style={{ gap: 12 }}>
        <Text v="heading">Add exercise</Text>
        <ErrorBanner message={error} />
        <Field label="New Exercise Name" value={name} onChangeText={setName} placeholder="e.g., Cable Face Pull" />
        <Text v="caption" tone="soft">Muscle Group</Text>
        <ChipRow wrap>
          {MUSCLES.map((m) => <Chip key={m} label={m} selected={muscle === m} onPress={() => setMuscle(m)} />)}
        </ChipRow>
        <Field label="Equipment" value={equip} onChangeText={setEquip} />
        <Field label="Starting position (optional)" value={startPos} onChangeText={setStartPos} multiline />
        <Text v="small" tone="muted">Technique cues and poses default to a similar movement until authored.</Text>
        <Button title="Add Exercise" icon="add" onPress={add} loading={busy && !del} />
      </Card>
      <Text v="heading">Catalog ({overview.exercises.length})</Text>
      <Field placeholder="Search catalog" value={query} onChangeText={setQuery} />
      {list.length === 0 && <EmptyState title="No exercises found" />}
      {list.map((ex) => (
        <Card key={ex.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">{ex.name}</Text>
            <Text v="small" tone="muted">{ex.muscleGroup} · {ex.equipment} · {ex.difficulty} · {ex.location}</Text>
          </View>
          <IconButton name="trash-outline" label={`Delete ${ex.name}`} color="#C0392B" onPress={() => setDel(ex)} />
        </Card>
      ))}
      <ConfirmSheet
        visible={!!del}
        title="Delete exercise?"
        body={`“${del?.name}” will be removed from the catalog and from related exercise links.`}
        confirmLabel="Delete"
        destructive
        loading={busy}
        onConfirm={remove}
        onClose={() => setDel(null)}
      />
    </Screen>
  );
}

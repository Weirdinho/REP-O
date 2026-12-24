import React from 'react';
import { useAdmin } from '@/components/admin/AdminContext';
import { Card, EmptyState, Screen, Text } from '@/components/ui';

export default function AdminPrograms() {
  const { overview, reload } = useAdmin();
  if (!overview) return null;
  return (
    <Screen onRefresh={reload} edges={[]}>
      <Text v="title">Workout Program Templates</Text>
      {overview.programs.length === 0 && <EmptyState title="No program templates" />}
      {overview.programs.map((p) => (
        <Card key={p.id} style={{ gap: 4 }}>
          <Text v="caption" tone="accent">{p.split} · {p.goal}</Text>
          <Text v="heading">{p.title}</Text>
          <Text v="small" tone="muted">{p.exercises.length} exercises · {p.durationMin} min · {p.scheduledDays.join(', ')}</Text>
        </Card>
      ))}
    </Screen>
  );
}

import React from 'react';
import { View } from 'react-native';
import { Badge, Button, Card, Text } from '@/components/ui';
import { ACTION_LABEL } from './labels';
import type { RecAction } from './types';
import { openPro } from '@/lib/pro';
import type { PlanFeatureId } from '@shared/data/planFeatures';

export const ActionBadge: React.FC<{ action: RecAction }> = ({ action }) => (
  <Badge label={ACTION_LABEL[action]} tone={action === 'reduce' || action === 'deload' ? 'danger' : action === 'increase_weight' || action === 'increase_reps' ? 'accent' : 'muted'} />
);

/** Locked-feature panel for Free members. The button explains the feature without leaving the screen behind. */
export const ProLockedPanel: React.FC<{ title: string; items: string[]; feature: PlanFeatureId }> = ({ title, items, feature }) => (
  <Card alt>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Badge label="Pro" />
      <Text v="heading" style={{ flex: 1 }}>{title}</Text>
    </View>
    {items.map((i) => <Text key={i} v="small" tone="muted">• {i}</Text>)}
    <Button title="See what Pro adds" icon="arrow-forward" small onPress={() => openPro(feature)} />
  </Card>
);

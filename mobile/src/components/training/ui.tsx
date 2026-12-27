import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Badge, Button, Card, Text } from '@/components/ui';
import { ACTION_LABEL } from './labels';
import type { RecAction } from './types';

export const ActionBadge: React.FC<{ action: RecAction }> = ({ action }) => (
  <Badge label={ACTION_LABEL[action]} tone={action === 'reduce' || action === 'deload' ? 'danger' : action === 'increase_weight' || action === 'increase_reps' ? 'accent' : 'muted'} />
);

/** Locked-feature panel for Free members; upgrades route to /subscription like other locked features. */
export const ProLockedPanel: React.FC<{ title: string; items: string[] }> = ({ title, items }) => (
  <Card alt>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Badge label="Pro" />
      <Text v="heading" style={{ flex: 1 }}>{title}</Text>
    </View>
    {items.map((i) => <Text key={i} v="small" tone="muted">• {i}</Text>)}
    <Button title="Upgrade to Pro" icon="arrow-forward" small onPress={() => router.push('/subscription')} />
  </Card>
);

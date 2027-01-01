import React from 'react';
import { View } from 'react-native';
import type { PlanFeatureId } from '@shared/data/planFeatures';
import { openPro } from '@/lib/pro';
import { useTheme } from '@/theme';
import { Button, Card, Icon, Text } from '@/components/ui';

/** What Pro adds to the screen it is on. One per screen, at the end, in words: no greyed-out charts. */
export const ProNote: React.FC<{ title: string; text: string; feature: PlanFeatureId }> = ({ title, text, feature }) => {
  const t = useTheme();
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Icon name="lock-closed-outline" size={18} color={t.accentText} />
        <Text v="bodyStrong" style={{ flex: 1 }}>{title}</Text>
      </View>
      <Text v="small" tone="muted">{text}</Text>
      <Button title="See what Pro adds" small variant="secondary" onPress={() => openPro(feature)} />
    </Card>
  );
};

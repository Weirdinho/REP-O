import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '@/theme';
import { Card, Icon, Text, tap } from '@/components/ui';

/** A card that is closed until someone wants it. */
export const Collapse: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable onPress={() => { tap(); setOpen((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text v="heading">{title}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
      </Pressable>
      {open ? <View style={{ gap: 12 }}>{children}</View> : null}
    </Card>
  );
};

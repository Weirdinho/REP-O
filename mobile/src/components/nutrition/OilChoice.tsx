import React from 'react';
import { View } from 'react-native';
import { Chip, ChipRow, Text } from '@/components/ui';
import type { OilLevel } from '@shared/types/nutrition';
import { OIL_HINT } from '@shared/utils/nutritionMath';

const LABEL: Record<OilLevel, string> = { less: 'Less oil', usual: 'Usual', more: 'More oil' };

/** For dishes where the cook's oil changes the calories most. */
export const OilChoice: React.FC<{ value: OilLevel; onChange: (v: OilLevel) => void }> = ({ value, onChange }) => (
  <View style={{ gap: 8 }}>
    <Text v="caption" tone="soft">How oily was it?</Text>
    <ChipRow wrap>{(['less', 'usual', 'more'] as const).map((o) => <Chip key={o} label={LABEL[o]} selected={value === o} onPress={() => onChange(o)} />)}</ChipRow>
    {value !== 'usual' ? <Text v="caption" tone="muted">{OIL_HINT} {value === 'more' ? 'added' : 'taken off, up to half of the fat'}.</Text> : null}
  </View>
);

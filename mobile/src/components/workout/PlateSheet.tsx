import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { fonts, useTheme } from '@/theme';
import { Button, Chip, ChipRow, Field, Sheet, Text } from '@/components/ui';
import { BAR_WEIGHTS_KG, DEFAULT_PLATES_KG, calculatePlates } from '@shared/utils/plateCalc';

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** Which plates go on each side of the bar for a target weight (kg). */
export const PlateSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  weightKg: number;
  onUse: (kg: number) => void;
}> = ({ visible, onClose, weightKg, onUse }) => {
  const t = useTheme();
  const [bar, setBar] = useState<number>(20);
  const [raw, setRaw] = useState(String(weightKg));
  useEffect(() => { if (visible) setRaw(String(weightKg)); }, [visible, weightKg]);
  const target = Number(raw.replace(',', '.')) || 0;
  const r = useMemo(() => calculatePlates(target, bar), [target, bar]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Plate calculator">
      <ChipRow>
        {BAR_WEIGHTS_KG.map((b) => <Chip key={b} label={`${b} kg bar`} selected={bar === b} onPress={() => setBar(b)} />)}
      </ChipRow>
      <Field label="Total weight (kg)" keyboardType="decimal-pad" value={raw} onChangeText={setRaw} selectTextOnFocus style={{ fontFamily: fonts.mono }} accessibilityLabel="Total weight in kilograms" />
      {r.belowBar ? (
        <Text tone="soft">That is lighter than the {bar} kg bar. The empty bar is the lightest load.</Text>
      ) : r.perSide.length === 0 ? (
        <Text tone="soft">Just the empty {bar} kg bar.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          <Text v="caption" tone="muted">Each side</Text>
          {r.perSide.map((p) => (
            <View key={p.plateKg} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.surfaceAlt, borderRadius: 12, padding: 12 }}>
              <Text v="bodyStrong" style={{ fontFamily: fonts.mono }}>{fmt(p.plateKg)} kg</Text>
              <Text v="heading" style={{ fontFamily: fonts.mono }}>× {p.count}</Text>
            </View>
          ))}
          <Text v="small" tone="muted">Plates available: {DEFAULT_PLATES_KG.map(fmt).join(', ')} kg. Load the same on both sides.</Text>
        </View>
      )}
      {!r.exact && target > 0 ? (
        <View style={{ borderWidth: 1, borderColor: t.accent, borderRadius: 12, padding: 12, gap: 8 }}>
          <Text v="small">
            {fmt(target)} kg can't be loaded exactly. Nearest: <Text v="small" style={{ fontFamily: fonts.mono }}>{fmt(r.achievedKg)} kg</Text>.
          </Text>
          <Button title={`Use ${fmt(r.achievedKg)} kg`} variant="secondary" onPress={() => { onUse(r.achievedKg); onClose(); }} />
        </View>
      ) : target > 0 ? (
        <Text v="small" tone="muted">Total: <Text v="small" style={{ fontFamily: fonts.mono }}>{fmt(r.achievedKg)} kg</Text></Text>
      ) : null}
      <Button title="Done" variant="ghost" onPress={onClose} />
    </Sheet>
  );
};

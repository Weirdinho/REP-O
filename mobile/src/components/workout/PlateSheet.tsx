import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { fonts, useTheme } from '@/theme';
import { Button, Chip, ChipRow, Sheet, Text } from '@/components/ui';
import { NumEntry } from '@/components/workout/SetInputs';
import { fromW, maxW, toW, wUnit } from '@shared/utils/units';
import { calculatePlates, plateSet } from '@shared/utils/plateCalc';

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** Which plates go on each side of the bar for a target weight (kg). */
export const PlateSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  /** Missing when the set has no weight yet. */
  weightKg?: number;
  onUse: (kg: number) => void;
}> = ({ visible, onClose, weightKg, onUse }) => {
  const t = useTheme();
  // Everything in this sheet is in the person's unit; only the result is converted back.
  const unit = wUnit(), { bars, plates } = plateSet(unit);
  const [bar, setBar] = useState<number>(plateSet(wUnit()).bars[0]);
  const [asked, setAsked] = useState<number | undefined>(undefined);
  useEffect(() => { if (visible) setAsked(weightKg ? toW(weightKg) : undefined); }, [visible, weightKg]);
  // An empty box asks for nothing, so the sheet shows the empty bar until a weight is typed.
  const target = asked ?? bar;
  const r = useMemo(() => calculatePlates(target, bar, plates), [target, bar, plates]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Plate calculator">
      <ChipRow>
        {bars.map((b) => <Chip key={b} label={`${b} ${unit} bar`} selected={bar === b} onPress={() => setBar(b)} />)}
      </ChipRow>
      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">Total weight ({unit})</Text>
        <NumEntry value={asked} onCommit={setAsked} max={maxW(1000)} placeholder={String(bar)} label={`Total weight in ${unit}`} />
      </View>
      {r.belowBar ? (
        <Text tone="soft">That is lighter than the {bar} {unit} bar. The empty bar is the lightest load.</Text>
      ) : r.perSide.length === 0 ? (
        <Text tone="soft">Just the empty {bar} {unit} bar.</Text>
      ) : (
        <View style={{ gap: 8 }}>
          <Text v="caption" tone="muted">Each side</Text>
          {r.perSide.map((p) => (
            <View key={p.plateKg} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 12 }}>
              <Text v="bodyStrong" style={{ fontFamily: fonts.mono }}>{fmt(p.plateKg)} {unit}</Text>
              <Text v="heading" style={{ fontFamily: fonts.mono }}>× {p.count}</Text>
            </View>
          ))}
          <Text v="small" tone="muted">Plates available: {plates.map(fmt).join(', ')} {unit}. Load the same on both sides.</Text>
        </View>
      )}
      {!r.exact && target > 0 ? (
        <View style={{ borderWidth: 1, borderColor: t.accent, borderCurve: 'continuous', borderRadius: 12, padding: 12, gap: 8 }}>
          <Text v="small">
            {fmt(target)} {unit} can't be loaded exactly. Nearest: <Text v="small" style={{ fontFamily: fonts.mono }}>{fmt(r.achievedKg)} {unit}</Text>.
          </Text>
          <Button title={`Use ${fmt(r.achievedKg)} ${unit}`} variant="secondary" onPress={() => { onUse(fromW(r.achievedKg)); onClose(); }} />
        </View>
      ) : target > 0 ? (
        <Text v="small" tone="muted">Total: <Text v="small" style={{ fontFamily: fonts.mono }}>{fmt(r.achievedKg)} {unit}</Text></Text>
      ) : null}
      <Button title="Done" variant="ghost" onPress={onClose} />
    </Sheet>
  );
};

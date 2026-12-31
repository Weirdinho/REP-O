import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { Text, tap } from '@/components/ui';
import { useTheme } from '@/theme';
import { passwordChecks } from '@shared/utils/password';

const WIDTH = 104;
// Plates from the collar outwards: [distance from the bar's centre, height]. Same proportions as the website.
const PLATES: Array<[number, number]> = [[27, 24], [33, 19], [39, 14]];

const Plate: React.FC<{ side: -1 | 1; x: number; height: number; on: boolean }> = ({ side, x, height, on }) => {
  const t = useTheme();
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: on ? 1 : 0, speed: 22, bounciness: 5, useNativeDriver: true }).start();
  }, [on, v]);
  const box = { position: 'absolute' as const, left: WIDTH / 2 + side * x - 2.5, top: 14 - height / 2, width: 5, height, borderRadius: 1.5 };
  return (
    <>
      <View style={[box, { borderWidth: 1, borderColor: '#3A423C' }]} />
      <Animated.View style={[box, { backgroundColor: t.accent, opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [side * 14, 0] }) }] }]} />
    </>
  );
};

/** The password rule as a barbell: each requirement met slides a plate onto both sides. The text carries the same information. */
export function PasswordBarbell({ value }: { value: string }) {
  const checks = passwordChecks(value);
  const t = useTheme();
  const loaded = checks.filter((c) => c.met).length;
  const before = useRef(loaded);
  useEffect(() => {
    if (loaded > before.current) tap(); // a light click as each plate goes on
    before.current = loaded;
  }, [loaded]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4 }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: WIDTH, height: 28 }}>
        <View style={{ position: 'absolute', left: 1, right: 1, top: 12.75, height: 2.5, borderRadius: 2, backgroundColor: '#59625B' }} />
        {([-1, 1] as const).map((side) => (
          <React.Fragment key={side}>
            <View style={{ position: 'absolute', left: WIDTH / 2 + side * 22 - 1.25, top: 9, width: 2.5, height: 10, borderRadius: 1, backgroundColor: '#929B94' }} />
            {PLATES.map(([x, height], i) => <Plate key={x} side={side} x={x} height={height} on={i < loaded} />)}
          </React.Fragment>
        ))}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 10 }}>
        {checks.map((c) => (
          <Text key={c.id} v="small" accessibilityLabel={`${c.label}, ${c.met ? 'met' : 'not met yet'}`} style={{ color: c.met ? t.accentText : t.muted }}>{c.label}</Text>
        ))}
      </View>
    </View>
  );
}

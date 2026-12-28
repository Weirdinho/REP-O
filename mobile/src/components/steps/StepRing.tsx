import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '@/theme';
import { Text } from '@/components/ui';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Progress ring toward the daily goal. Animates when the number changes, unless the person has reduce-motion on. */
export const StepRing: React.FC<{ steps: number | null; goal: number; size?: number }> = ({ steps, goal, size = 150 }) => {
  const t = useTheme();
  const frac = Math.min(1, (steps ?? 0) / Math.max(1, goal));
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useRef(false);
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then((r) => { reduce.current = r; }).catch(() => {}); }, []);
  useEffect(() => {
    if (reduce.current) v.setValue(frac);
    else Animated.timing(v, { toValue: frac, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [frac, v]);
  const stroke = Math.max(8, size * 0.09), r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  const met = (steps ?? 0) >= goal;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityRole="progressbar" accessibilityLabel={steps === null ? 'No step count for today yet' : `${steps.toLocaleString('en-US')} of ${goal.toLocaleString('en-US')} steps today`} accessibilityValue={{ min: 0, max: 100, now: Math.round(frac * 100) }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={t.surfaceAlt} strokeWidth={stroke} />
        <AnimatedCircle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={t.accent} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${circ}`} strokeDashoffset={v.interpolate({ inputRange: [0, 1], outputRange: [circ, 0] })} />
      </Svg>
      <View style={{ position: 'absolute', alignItems: 'center' }}>
        <Text v="title" style={{ fontSize: size * 0.2 }}>{steps === null ? '—' : steps.toLocaleString('en-US')}</Text>
        <Text v="caption" tone="muted">{met ? 'Goal reached' : `of ${goal.toLocaleString('en-US')}`}</Text>
      </View>
    </View>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Icon, Text, tap, type IconName } from '@/components/ui';
import { askRestNotice, restNoticeStatus } from '@/lib/restNotice';
import { fonts } from '@/theme';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const R = 23, C = 2 * Math.PI * R;
const Ring = Animated.createAnimatedComponent(Circle);

const Key: React.FC<{ icon?: IconName; label?: string; a11y: string; primary?: boolean; grow?: boolean; onPress: () => void }> = ({ icon, label, a11y, primary, grow, onPress }) => (
  <Pressable
    onPress={() => { tap(); onPress(); }}
    accessibilityRole="button"
    accessibilityLabel={a11y}
    style={({ pressed }) => ({ height: 44, minWidth: 44, flex: grow ? 1 : undefined, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 12, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? '#B7F36B' : 'rgba(255,255,255,0.08)', transform: [{ scale: pressed ? 0.95 : 1 }] })}
  >
    {icon ? <Icon name={icon} size={18} color={primary ? '#0B0D0C' : '#F4F6F2'} /> : null}
    {label ? <Text v="bodyStrong" style={{ color: primary ? '#0B0D0C' : '#F4F6F2', fontSize: 14 }}>{label}</Text> : null}
  </Pressable>
);

/** Sits above the scrolling sets while resting, so the next set can be prepared underneath it. */
export const RestTimer: React.FC<{
  remaining: number; total: number; paused: boolean; finished: boolean; next: string;
  onAdd: (sec: number) => void; onTogglePause: () => void; onSkip: () => void; onNoticeAllowed: () => void;
}> = ({ remaining, total, paused, finished, next, onAdd, onTogglePause, onSkip, onNoticeAllowed }) => {
  const frac = finished ? 0 : Math.max(0, Math.min(1, remaining / Math.max(1, total)));
  const v = useRef(new Animated.Value(frac)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: frac, duration: paused ? 0 : 950, easing: Easing.linear, useNativeDriver: false }).start();
  }, [frac, paused, v]);
  const [notice, setNotice] = useState<'on' | 'ask' | 'off'>('on');
  useEffect(() => { void restNoticeStatus().then(setNotice); }, []);
  return (
    <View accessibilityLabel="Rest timer" style={{ backgroundColor: finished ? '#26361A' : '#1B211D', borderCurve: 'continuous', borderRadius: 16, padding: 12, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 54, height: 54, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={54} height={54} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
            <Circle cx={27} cy={27} r={R} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={5} />
            <Ring cx={27} cy={27} r={R} fill="none" stroke="#B7F36B" strokeWidth={5} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={v.interpolate({ inputRange: [0, 1], outputRange: [C, 0] })} />
          </Svg>
          <Text accessibilityRole="timer" accessibilityLabel={finished ? 'Rest is over' : `${remaining} seconds of rest left`} style={{ fontFamily: fonts.mono, fontSize: 13, color: '#F4F6F2' }}>{finished ? 'Go' : clock(remaining)}</Text>
        </View>
        <View style={{ flex: 1 }} accessibilityLiveRegion={finished ? 'assertive' : 'none'}>
          <Text v="bodyStrong" style={{ color: '#F4F6F2' }}>{finished ? 'Rest is over' : paused ? 'Rest paused' : 'Rest'}</Text>
          <Text v="small" numberOfLines={1} style={{ color: '#C8CFC9' }}>{next}</Text>
        </View>
        {!finished ? <Key icon={paused ? 'play' : 'pause'} a11y={paused ? 'Resume rest' : 'Pause rest'} onPress={onTogglePause} /> : null}
        <Key label={finished ? 'OK' : 'Skip'} a11y={finished ? 'Dismiss' : 'Skip rest'} primary onPress={onSkip} />
      </View>
      {!finished ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Key grow label="− 15s" a11y="15 seconds less" onPress={() => onAdd(-15)} />
          <Key grow label="+ 15s" a11y="15 seconds more" onPress={() => onAdd(15)} />
          {notice === 'ask' ? <Key icon="notifications-outline" a11y="Notify me when rest ends" onPress={() => void askRestNotice().then((s) => { setNotice(s); if (s === 'on') onNoticeAllowed(); })} /> : null}
        </View>
      ) : null}
    </View>
  );
};

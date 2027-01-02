import React, { useCallback, useEffect, useRef, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { AccessibilityInfo, Animated, Easing, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { api, onXpChanged } from '@/lib/api';
import { radius, useTheme } from '@/theme';
import { Text, tap } from '@/components/ui';
import { nextTitleMilestone } from '@shared/utils/xp';
import { LevelRing } from './LevelCard';
import type { GamificationSummary } from '@shared/types/engagement';

/** Compact level card for Home: animated bar, recent XP, next title and badge. Never blocks Home if the summary fails. */
export const HomeLevelCard: React.FC = () => {
  const t = useTheme();
  const [data, setData] = useState<GamificationSummary | null>(() => lastAnswer('/api/gamification/summary'));
  const [failed, setFailed] = useState(false);
  const [gain, setGain] = useState<number | null>(null);
  const last = useRef<{ level: number; xp: number } | null>(null);
  const bar = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const reduce = useRef(false);

  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduce.current = v; }).catch(() => {}); }, []);

  const load = useCallback(() => {
    api<GamificationSummary>('/api/gamification/summary').then((s) => {
      const prev = last.current;
      if (prev && s.level.xp > prev.xp) { setGain(s.level.xp - prev.xp); setTimeout(() => setGain(null), 3500); }
      if (prev && s.level.level > prev.level && !reduce.current) {
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1.18, duration: 260, easing: Easing.out(Easing.back(2)), useNativeDriver: true }),
          Animated.spring(pulse, { toValue: 1, useNativeDriver: true }),
        ]).start();
      }
      last.current = { level: s.level.level, xp: s.level.xp };
      setData(s);
      setFailed(false);
      if (reduce.current) bar.setValue(s.level.fraction);
      else Animated.timing(bar, { toValue: s.level.fraction, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    }).catch(() => setFailed(true));
  }, [bar, pulse]);

  useEffect(() => { load(); return onXpChanged(() => setTimeout(load, 500)); }, [load]);

  if ((failed && !data) || !data) return failed ? null : <View style={{ height: 92, borderCurve: 'continuous', borderRadius: radius.lg, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }} />;
  const { level } = data;
  const next = nextTitleMilestone(level.level);
  const badge = data.upcoming.find((u) => u.kind === 'badge');
  return (
    <Pressable
      onPress={() => { tap(); router.navigate({ pathname: '/community', params: { section: 'badges' } }); }}
      accessibilityRole="button"
      accessibilityLabel={`Level ${level.level}, ${level.title}. ${level.maxed ? 'Top level.' : `${level.nextLevelXp - level.xp} XP to level ${level.level + 1}.`} Opens achievements and progression.`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderCurve: 'continuous', borderRadius: radius.lg, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, opacity: pressed ? 0.85 : 1 })}
    >
      <Animated.View style={{ transform: [{ scale: pulse }] }}><LevelRing level={level.level} fraction={level.fraction} size={64} /></Animated.View>
      <View style={{ flex: 1, gap: 5 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text v="heading">{level.title}</Text>
          <Text v="caption" tone="muted">{level.xp.toLocaleString()} XP</Text>
        </View>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: t.border, overflow: 'hidden' }}>
          <Animated.View style={{ height: 8, borderRadius: 4, backgroundColor: t.accent, width: bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessibilityLiveRegion="polite">
          <Text v="caption" tone="muted">{level.maxed ? 'Top level reached' : `${(level.nextLevelXp - level.xp).toLocaleString()} XP to level ${level.level + 1}`}</Text>
          <Text v="caption" tone={gain ? 'accent' : 'muted'}>{gain ? `+${gain} XP` : `+${data.weekXp} this week`}</Text>
        </View>
        {next || badge ? <Text v="caption" numberOfLines={1}>{next ? `Level ${next.level}: you become ${next.title}` : ''}{next && badge ? ' · ' : ''}{badge ? `Next badge: ${badge.name}` : ''}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.muted} />
    </Pressable>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { api, errorMessage, onXpChanged } from '@/lib/api';
import { useTheme } from '@/theme';
import { Button, Card, ErrorBanner, ProgressBar, Text, SkeletonCard } from '@/components/ui';
import { num, type RefreshRef } from './common';
import { XP_SOURCE_LABEL } from '@shared/utils/xp';
import type { GamificationSummary } from '@shared/types/engagement';

export const LevelRing: React.FC<{ level: number; fraction: number; size?: number }> = ({ level, fraction, size = 84 }) => {
  const t = useTheme();
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={`Level ${level}, ${Math.round(fraction * 100)} percent to the next level`}>
      <Svg viewBox="0 0 100 100" width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={50} cy={50} r={r} fill="none" stroke={t.border} strokeWidth={8} />
        <Circle cx={50} cy={50} r={r} fill="none" stroke={t.accent} strokeWidth={8} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0.015, Math.min(1, fraction)))} transform="rotate(-90 50 50)" />
      </Svg>
      <Text v="label" tone="muted" style={{ fontSize: 9 }}>LEVEL</Text>
      <Text v="title" style={{ lineHeight: 26 }}>{level}</Text>
    </View>
  );
};

export const LevelCard: React.FC<{ refreshRef?: RefreshRef; onOpen: (s: 'badges' | 'challenges') => void }> = ({ refreshRef, onOpen }) => {
  const [data, setData] = useState<GamificationSummary | null>(() => lastAnswer('/api/gamification/summary'));
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState(false);
  const load = useCallback(async () => {
    setError(null);
    try { setData(await api<GamificationSummary>('/api/gamification/summary')); }
    catch (e) { setError(errorMessage(e, 'Could not load your level.')); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => onXpChanged(() => { setTimeout(() => void load(), 500); }), [load]);
  useEffect(() => {
    if (!refreshRef) return;
    const prev = refreshRef.current;
    refreshRef.current = async () => { await Promise.all([load(), prev?.()]); };
    return () => { refreshRef.current = prev; };
  }, [load, refreshRef]);

  if (error && !data) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!data) return <SkeletonCard lines={2} label="Loading your level" />;
  const { level } = data;
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <LevelRing level={level.level} fraction={level.fraction} />
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text v="heading">{level.title}</Text>
            <Text v="caption" tone="muted">{num(level.xp, 0)} XP total</Text>
          </View>
          <ProgressBar value={level.fraction} />
          <Text v="small" tone="muted">{level.maxed ? 'Top level reached.' : `${num(level.nextLevelXp - level.xp, 0)} XP to level ${level.level + 1}`}</Text>
          <Text v="caption">+{num(data.todayXp, 0)} today · +{num(data.weekXp, 0)} this week</Text>
        </View>
      </View>
      {data.upcoming.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text v="label" tone="muted">COMING UP</Text>
          {data.upcoming.map((u) => (
            <View key={u.id} style={{ gap: 4 }} accessible accessibilityLabel={`${u.name}. ${u.detail}${u.xp ? `. ${u.xp} XP` : ''}`}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text v="bodyStrong" style={{ fontSize: 13, flex: 1 }} numberOfLines={1}>{u.name}</Text>
                {u.xp ? <Text v="caption" tone="accent">+{u.xp} XP</Text> : null}
              </View>
              <Text v="caption" tone="muted" numberOfLines={1}>{u.detail}</Text>
              <ProgressBar value={u.fraction} />
            </View>
          ))}
        </View>
      ) : null}
      <Button title={recent ? 'Hide recent XP' : 'Recent XP'} variant="ghost" small icon={recent ? 'chevron-up' : 'chevron-down'} onPress={() => setRecent((r) => !r)} />
      {recent ? (data.recent.length === 0 ? <Text v="small" tone="muted">No XP yet. Finish a workout and it shows up here.</Text> : data.recent.map((e) => (
        <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <Text v="small" style={{ flex: 1 }} numberOfLines={1}>{e.label || (XP_SOURCE_LABEL[e.source] ?? "Earlier activity")} <Text v="small" tone="muted">· {new Date(e.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</Text></Text>
          <Text v="bodyStrong" tone="accent" style={{ fontSize: 13 }}>+{e.amount}</Text>
        </View>
      ))) : null}
      <Text v="caption" tone="muted">XP comes only from activity REPWISE has verified: workouts of at least 5 minutes and 3 completed sets, tracked cardio and your food log, once per day for each. It never changes your strength or nutrition numbers.</Text>
    </Card>
  );
};

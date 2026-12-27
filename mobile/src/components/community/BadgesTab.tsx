import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { radius, useTheme } from '@/theme';
import { Card, ChipRow, Chip, EmptyState, ErrorBanner, Loading, ProgressBar, Text, type IconName } from '@/components/ui';
import { num, type RefreshRef } from './common';
import type { BadgeCategory, BadgeRarity, BadgeStatus } from '@shared/types/engagement';

/** Explicit Ionicons for the icon names used in src/data/badges.ts (lucide names on web). */
const ICONS: Record<string, IconName> = {
  Flag: 'flag', Dumbbell: 'barbell', Medal: 'medal', Trophy: 'trophy', Flame: 'flame', TrendingUp: 'trending-up', Weight: 'fitness',
  Activity: 'pulse', Route: 'navigate', Target: 'locate', Crown: 'star', CalendarCheck: 'calendar', Sunrise: 'sunny',
};
export const badgeIcon = (name: string): IconName => ICONS[name] ?? 'ribbon';

const RARITY: Record<BadgeRarity, { label: string; dark: string; light: string }> = {
  common: { label: 'Common', dark: '#929B94', light: '#5A635C' },
  uncommon: { label: 'Uncommon', dark: '#5FD6A0', light: '#1F7A52' },
  rare: { label: 'Rare', dark: '#5BB8F0', light: '#1B6FA8' },
  epic: { label: 'Epic', dark: '#B79AF5', light: '#6B45C2' },
  legendary: { label: 'Legendary', dark: '#F2C14E', light: '#9A6A00' },
};

const CATEGORIES: Array<{ id: 'all' | BadgeCategory; label: string }> = [
  { id: 'all', label: 'All' }, { id: 'workouts', label: 'Workouts' }, { id: 'consistency', label: 'Consistency' }, { id: 'strength', label: 'Strength' },
  { id: 'cardio', label: 'Cardio' }, { id: 'challenges', label: 'Challenges' }, { id: 'habits', label: 'Habits' },
];

export const BadgesTab: React.FC<{ refreshRef: RefreshRef }> = ({ refreshRef }) => {
  const t = useTheme();
  const [data, setData] = useState<{ badges: BadgeStatus[]; unlockedCount: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cat, setCat] = useState<'all' | BadgeCategory>('all');

  const load = useCallback(async () => {
    setError(null);
    try { setData(await api<{ badges: BadgeStatus[]; unlockedCount: number }>('/api/badges')); }
    catch (e) { setError(errorMessage(e, 'Could not load badges.')); }
  }, []);
  useEffect(() => { void load(); refreshRef.current = load; return () => { refreshRef.current = null; }; }, [load, refreshRef]);

  const shown = useMemo(() => (data ? data.badges.filter((b) => cat === 'all' || b.definition.category === cat) : []), [data, cat]);

  if (error && !data) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!data) return <View style={{ height: 220 }}><Loading label="Loading badges…" /></View>;
  if (data.badges.length === 0) return <EmptyState icon="ribbon-outline" title="No badges yet" body="No badges are available right now." />;

  return (
    <View style={{ gap: 14 }}>
      <Text v="bodyStrong" accessibilityLiveRegion="polite">{data.unlockedCount} of {data.badges.length} earned</Text>
      <ChipRow>
        {CATEGORIES.map((c) => <Chip key={c.id} label={c.label} selected={cat === c.id} onPress={() => setCat(c.id)} />)}
      </ChipRow>
      {shown.length === 0 ? <Text v="small" tone="muted">No badges in this category.</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {shown.map((b) => {
          const d = b.definition;
          const r = RARITY[d.rarity] ?? RARITY.common;
          const rc = t.isDark ? r.dark : r.light;
          const pct = d.target ? b.progress / d.target : 0;
          return (
            <Card
              key={d.id}
              style={{ width: '48.5%', flexGrow: 1, minWidth: 150, gap: 8, padding: 14, borderColor: b.unlocked && d.rarity !== 'common' ? rc : t.border, opacity: b.unlocked ? 1 : 0.72 }}
            >
              <View accessible accessibilityLabel={`${d.name}, ${r.label}, ${b.unlocked ? 'earned' : 'locked'}. ${d.requirement}. ${b.unlocked ? '' : `Progress ${num(b.progress)} of ${num(d.target, 0)}.`}`} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ width: 42, height: 42, borderRadius: radius.md + 2, alignItems: 'center', justifyContent: 'center', backgroundColor: b.unlocked ? t.accent : t.surfaceAlt, borderWidth: b.unlocked ? 0 : 1, borderColor: t.border }}>
                    <Ionicons name={badgeIcon(d.icon)} size={21} color={b.unlocked ? t.onAccent : t.muted} />
                  </View>
                  <Text v="label" style={{ color: rc, fontSize: 10 }}>{r.label}</Text>
                </View>
                <Text v="bodyStrong" style={{ fontSize: 14 }}>{d.name}</Text>
                <Text v="small" tone="muted">{d.requirement}</Text>
                {b.unlocked ? (
                  <Text v="caption" tone="accent">
                    Earned{b.unlockedAt ? ` ${new Date(b.unlockedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                  </Text>
                ) : (
                  <View style={{ gap: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Ionicons name="lock-closed" size={11} color={t.muted} />
                        <Text v="caption" tone="muted">Locked</Text>
                      </View>
                      <Text v="caption" tone="muted">{num(b.progress)} / {num(d.target, 0)}</Text>
                    </View>
                    <ProgressBar value={pct} />
                  </View>
                )}
              </View>
            </Card>
          );
        })}
      </View>
    </View>
  );
};

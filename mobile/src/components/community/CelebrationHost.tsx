import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Share, View } from 'react-native';
import { usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, onXpChanged } from '@/lib/api';
import { useTheme } from '@/theme';
import { Button, Sheet, Text, success } from '@/components/ui';
import { celebrationLabel, groupCelebrations, seenBatches } from '@shared/utils/celebrations';
import { notYetCelebrated } from '@shared/utils/rewards';
import { RARITY_STYLE } from '@shared/data/badgeArt';
import { BadgeArt, RARITY_COLOR } from './BadgeArt';
import { LevelRing } from './LevelCard';
import type { Celebration } from '@shared/types/engagement';

/**
 * Shows badge, challenge and level-up celebrations the server queued. Never while a workout screen is open; it
 * waits until the person is somewhere else. Everything earned since the last visit is one sheet, closed once.
 */
export const CelebrationHost: React.FC<{ userId: string }> = ({ userId }) => {
  const t = useTheme();
  const path = usePathname();
  const inWorkout = path.startsWith('/workout') || path.startsWith('/cardio/session');
  const [queue, setQueue] = useState<Celebration[]>([]);
  const seen = useRef(new Set<string>());

  const fetchQueue = useCallback(() => {
    api<{ celebrations: Celebration[] }>('/api/gamification/celebrations')
      .then((r) => setQueue((q) => { const have = new Set(q.map((c) => c.id)); return [...q, ...r.celebrations.filter((c) => !have.has(c.id) && !seen.current.has(c.id) && notYetCelebrated(c))]; }))
      .catch(() => {});
  }, []);
  useEffect(() => { if (!inWorkout) fetchQueue(); }, [fetchQueue, inWorkout, path, userId]);

  useEffect(() => onXpChanged(() => { if (!inWorkout) setTimeout(fetchQueue, 400); }), [fetchQueue, inWorkout]);

  const group = !inWorkout ? groupCelebrations(queue) : null;
  const current = group?.main;
  useEffect(() => { if (current) success(); }, [current?.id]);
  const dismiss = () => {
    const ids = queue.map((c) => c.id);
    ids.forEach((id) => seen.current.add(id));
    setQueue([]);
    for (const batch of seenBatches(ids)) api('/api/gamification/celebrations/seen', { method: 'POST', body: { ids: batch } }).catch(() => {});
  };
  if (!group || !current) return null;
  const label = current.type === 'badge' ? 'Badge unlocked' : current.type === 'level' ? 'Level up' : 'Challenge complete';
  const line = current.type === 'badge' ? `I just earned the “${current.title}” badge on REPWISE.` : current.type === 'level' ? `I just reached level ${current.level} on REPWISE.` : `I just completed “${current.title}” on REPWISE.`;
  const rc = current.rarity ? (t.isDark ? RARITY_COLOR[current.rarity].dark : RARITY_COLOR[current.rarity].light) : t.accentText;
  return (
    <Sheet key={current.id} visible onClose={dismiss} title={group.count > 1 ? `You earned ${group.count} things` : undefined}>
        <View style={{ gap: 14, alignItems: 'center' }}>
          {current.type === 'badge' && current.icon && current.rarity ? <BadgeArt glyph={current.icon} rarity={current.rarity} size={140} />
            : current.type === 'level' ? <LevelRing level={current.level ?? 1} fraction={1} size={124} />
            : <View style={{ width: 110, height: 110, borderRadius: 55, borderWidth: 2, borderColor: t.accent, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trophy" size={48} color={t.accent} /></View>}
          <View style={{ alignItems: 'center', gap: 4 }} accessibilityLiveRegion="polite">
            <Text v="label" style={{ color: rc }}>{label.toUpperCase()}{current.rarity ? ` · ${RARITY_STYLE[current.rarity].label.toUpperCase()}` : ''}</Text>
            <Text v="title" style={{ textAlign: 'center' }}>{current.title}</Text>
            <Text style={{ textAlign: 'center' }}>{current.message}</Text>
            {current.xp > 0 ? <Text v="bodyStrong" tone="accent">+{current.xp} XP</Text> : null}
          </View>
          {current.next ? <Text v="small" tone="muted" style={{ textAlign: 'center' }}>{current.next}</Text> : null}
          {group.others.length ? (
            <View style={{ alignSelf: 'stretch', borderWidth: 1, borderColor: t.border, borderCurve: 'continuous', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6 }}>
              {group.others.map((c, i) => (
                <View key={c.id} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: t.border }}>
                  <Text v="small" style={{ flex: 1 }} numberOfLines={1}>{celebrationLabel(c)}: {c.title}</Text>
                  {c.xp > 0 ? <Text v="mono" tone="muted" style={{ fontSize: 12 }}>+{c.xp} XP</Text> : null}
                </View>
              ))}
              {group.hidden > 0 ? <Text v="caption" tone="muted" style={{ paddingVertical: 8 }}>and {group.hidden} more, in Community under Badges. +{group.totalXp} XP in total.</Text> : null}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Nice" onPress={dismiss} />
            <Button title="Share" icon="share-outline" variant="secondary" onPress={() => void Share.share({ message: line }).catch(() => {})} />
          </View>
        </View>
    </Sheet>
  );
};

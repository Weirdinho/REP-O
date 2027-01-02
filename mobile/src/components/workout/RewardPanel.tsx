import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, View } from 'react-native';
import { api, emitXpChanged } from '@/lib/api';
import { fonts, useTheme } from '@/theme';
import { Icon, ProgressBar, Text } from '@/components/ui';
import { BadgeArt, RARITY_COLOR } from '@/components/community/BadgeArt';
import { LevelRing } from '@/components/community/LevelCard';
import { RARITY_STYLE } from '@shared/data/badgeArt';
import { KEPT, NOTHING, markCelebrated, pollRewards, rewardView } from '@shared/utils/rewards';
import type { RewardSummary } from '@shared/types/engagement';

/** Why there was no XP, one line for each reason, and what happened to the workout. */
const Reasons: React.FC<{ reasons: string[]; kept: string | null }> = ({ reasons, kept }) => {
  const t = useTheme();
  if (reasons.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      {reasons.map((r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 8 }}><Icon name="alert-circle-outline" size={18} color={t.text} /><Text v="small" style={{ flex: 1 }}>{r}</Text></View>
      ))}
      {kept ? <Text v="small" tone="muted">{kept}</Text> : null}
    </View>
  );
};

/**
 * What this session earned: XP with its parts, the level, new badges and the next one. The same panel as on the website, from the same words
 * and numbers (`rewardView`). `sessionId` is the workout to ask about when its rewards were not ready yet; `waiting` means it has not synced.
 * `missed` are the minimums this workout is already known not to meet, so that is said at once, also offline.
 */
export const RewardPanel: React.FC<{ rewards: RewardSummary | null | undefined; sessionId?: string; missed?: string[]; waiting?: boolean }> = ({ rewards: given, sessionId, missed = [], waiting = false }) => {
  const t = useTheme();
  const [late, setLate] = useState<RewardSummary | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const rewards = late ?? given;
  const pending = rewards?.status === 'pending';

  useEffect(() => {
    if (!pending || !sessionId) return;
    return pollRewards(() => api<{ rewards: RewardSummary | null }>(`/api/workouts/${encodeURIComponent(sessionId)}/rewards`), (r) => { setLate(r); emitXpChanged(); }, () => setGaveUp(true));
  }, [pending, sessionId]);

  // Celebrated here, so the celebration sheet does not bring the same things again.
  const ids = rewards?.status === 'done' ? rewards.celebrations : [], key = ids.join();
  useEffect(() => {
    if (!key) return;
    markCelebrated(ids);
    api('/api/gamification/celebrations/seen', { method: 'POST', body: { ids } }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const view = rewards ? rewardView(rewards) : null;
  const pop = useRef(new Animated.Value(0)).current;
  const [filled, setFilled] = useState(false);
  const ready = !!view;
  useEffect(() => {
    if (!ready) return;
    let id: ReturnType<typeof setTimeout> | undefined, live = true;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((still) => {
      if (!live) return;
      if (still) { pop.setValue(1); setFilled(true); return; }
      Animated.spring(pop, { toValue: 1, speed: 9, bounciness: 12, useNativeDriver: true }).start();
      id = setTimeout(() => setFilled(true), 450);
    });
    return () => { live = false; if (id) clearTimeout(id); };
  }, [ready, pop]);

  const box = { borderWidth: 1, borderColor: t.border, borderCurve: 'continuous', borderRadius: 16, padding: 14, gap: 14 } as const;
  if ((waiting || pending) && missed.length > 0)
    return (
      <View style={box} testID="rewards" accessibilityLiveRegion="polite">
        <Text v="heading" accessibilityRole="header">{NOTHING}</Text>
        <Reasons reasons={missed} kept={KEPT} />
      </View>
    );
  if (waiting || pending)
    return (
      <View style={box} testID="rewards" accessibilityLiveRegion="polite">
        <Text v="small" tone="muted">
          {waiting ? 'Your XP and badges are added when this workout syncs.' : gaveUp || !sessionId ? 'Saved. Adding your XP is taking longer than usual; it will be on Home as soon as it is done.' : 'Saved. Adding up your XP…'}
        </Text>
      </View>
    );
  if (!rewards || !view || !rewards.level) return null; // a workout from before rewards were kept with it
  const fraction = filled ? rewards.level.fraction : view.from;
  const earned = rewards.xpGained > 0;
  return (
    <View style={[box, earned ? { borderColor: t.accent } : null]} testID="rewards">
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }} accessibilityLiveRegion="polite">
        <LevelRing level={rewards.level.level} fraction={fraction} size={76} />
        <View style={{ flex: 1, gap: 6 }}>
          <Animated.View style={earned ? { alignSelf: 'flex-start', transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] } : undefined}>
            <Text v={earned ? 'display' : 'heading'} tone={earned ? 'accent' : undefined} accessibilityRole="header">{view.headline}</Text>
          </Animated.View>
          {view.levelUp ? <Text v="bodyStrong">{view.levelUp}</Text> : null}
          <ProgressBar value={fraction} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 10 }}>
            <Text v="small" tone="muted"><Text v="small" style={{ fontFamily: fonts.mono }}>{rewards.xpTotal.toLocaleString()}</Text> XP total</Text>
            <Text v="small" tone="muted">{view.toNext}</Text>
          </View>
        </View>
      </View>

      {rewards.items.length > 1 ? (
        <View style={{ borderTopWidth: 1, borderColor: t.border }}>
          {rewards.items.map((i) => (
            <View key={`${i.source}-${i.label}`} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.border }}>
              <Text v="small" style={{ flex: 1 }}>{i.source === 'badge' ? `Badge: ${i.label}` : i.source === 'challenge' ? `Challenge: ${i.label}` : i.label}</Text>
              <Text v="small" tone="accent" style={{ fontFamily: fonts.mono }}>+{i.amount}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {rewards.badges.map((b) => (
        <View key={b.badgeId} testID="new-badge" style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Animated.View style={{ transform: [{ scale: pop }] }}><BadgeArt glyph={b.icon} rarity={b.rarity} size={76} /></Animated.View>
          <View style={{ flex: 1 }}>
            <Text v="small" style={{ color: t.isDark ? RARITY_COLOR[b.rarity].dark : RARITY_COLOR[b.rarity].light }}>Badge unlocked · {RARITY_STYLE[b.rarity].label}</Text>
            <Text v="heading">{b.name}</Text>
            <Text v="small" tone="muted">{b.description}</Text>
          </View>
        </View>
      ))}
      {rewards.challengesCompleted.map((c) => (
        <View key={c} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Icon name="trophy" size={20} color={t.accentText} /><Text v="bodyStrong" style={{ flex: 1 }}>Challenge complete: {c}</Text></View>
      ))}

      <Reasons reasons={view.reasons} kept={view.kept} />

      {view.next ? (
        <View style={{ gap: 6 }} accessible accessibilityLabel={`Next badge: ${view.next.name}. ${view.next.count}. ${view.next.detail}`}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Text v="small" style={{ flex: 1 }}><Text v="small" tone="muted">Next badge: </Text>{view.next.name}</Text>
            <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{view.next.count}</Text>
          </View>
          <ProgressBar value={view.next.fraction} />
          <Text v="small" tone="muted">{view.next.detail}</Text>
        </View>
      ) : null}
    </View>
  );
};

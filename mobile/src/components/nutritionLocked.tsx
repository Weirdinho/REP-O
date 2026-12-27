/** Locked (Free plan) state for the Pro-only Nutrition feature, plus helpers for the 403 PRO_REQUIRED response. */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { ApiError } from '@/lib/api';
import { radius, useTheme } from '@/theme';
import { Badge, Button, Card, Header, Icon, Screen, Text } from './ui';

export function isProRequired(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && (err.data?.code === 'PRO_REQUIRED' || err.data?.upgradeRequired === true);
}

const LockCtx = React.createContext<() => void>(() => {});

/**
 * Returns `handle(err)`: true when the error was a 403 PRO_REQUIRED (the gate then refreshes the user and shows
 * the locked state), so callers can skip their own error message.
 */
export function useProLock(): (err: unknown) => boolean {
  const lock = React.useContext(LockCtx);
  return useCallback((err: unknown) => {
    if (!isProRequired(err)) return false;
    lock();
    return true;
  }, [lock]);
}

/** Renders `children` for Pro users only (so none of them mount and no nutrition API call is made otherwise). */
export const NutritionGate: React.FC<{ children: React.ReactNode; onBack?: () => void; title?: string }> = ({ children, onBack, title }) => {
  const { user, refreshUser } = useApp();
  const [forced, setForced] = useState(false);
  const lock = useCallback(() => {
    setForced(true);
    void refreshUser().catch(() => {});
  }, [refreshUser]);
  if (user?.planTier !== 'pro' || forced) return <NutritionLocked onBack={onBack} title={title} />;
  return <LockCtx.Provider value={lock}>{children}</LockCtx.Provider>;
};

const BENEFITS = [
  'Calorie and macro goals built from your own stats',
  'Nigerian and international foods, with realistic portions',
  'Protein, carbs and fat tracked day by day',
  'Trends over weeks, so you can see what’s working',
  'Insights tied to your workouts, including in AI Coach',
];

const Block: React.FC<{ w?: number | `${number}%`; h: number; r?: number; style?: object }> = ({ w = '100%', h, r = 6, style }) => {
  const t = useTheme();
  return <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: t.surfaceAlt }, style]} />;
};

/** Muted, shape-only preview of the dashboard. No numbers. */
const Skeleton: React.FC = () => {
  const t = useTheme();
  return (
    <View style={{ opacity: 0.55, gap: 12 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, borderWidth: 9, borderColor: t.surfaceAlt }} />
          <View style={{ flex: 1, gap: 12 }}>
            <Block w="40%" h={10} />
            <Block w="65%" h={16} />
            <Block w="40%" h={10} />
          </View>
        </View>
        {[0.7, 0.45, 0.3].map((f, i) => (
          <View key={i} style={{ gap: 6 }}>
            <Block w="30%" h={9} />
            <View style={{ height: 8, borderRadius: 4, backgroundColor: t.surfaceAlt }}>
              <View style={{ width: `${f * 100}%`, height: 8, borderRadius: 4, backgroundColor: t.border }} />
            </View>
          </View>
        ))}
      </Card>
      {[0, 1].map((i) => (
        <Card key={i} style={{ gap: 10 }}>
          <Block w="35%" h={14} />
          <Block h={10} />
          <Block w="80%" h={10} />
        </Card>
      ))}
    </View>
  );
};

export const NutritionLocked: React.FC<{ onBack?: () => void; title?: string }> = ({ onBack, title = 'Nutrition' }) => {
  const t = useTheme();
  return (
    <Screen>
      {onBack ? (
        <Header title={title} onBack={onBack} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text v="display">{title}</Text>
          <Badge label="Pro" />
        </View>
      )}

      <Card alt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface }}>
            <Icon name="lock-closed-outline" size={18} color={t.accentText} />
          </View>
          <Text v="heading" style={{ flex: 1 }}>Nutrition is part of Pro</Text>
        </View>
        <Text v="small" tone="muted">Track what you eat and see how it supports your training.</Text>
        <View style={{ gap: 8, marginTop: 2 }}>
          {BENEFITS.map((b) => (
            <View key={b} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <Icon name="checkmark" size={16} color={t.accentText} />
              <Text v="small" tone="soft" style={{ flex: 1 }}>{b}</Text>
            </View>
          ))}
        </View>
        <Button title="Upgrade to Pro" icon="arrow-forward" onPress={() => router.push('/subscription')} />
      </Card>

      <Skeleton />

      {!onBack ? (
        <Card onPress={() => router.push('/nutrition/meals')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="restaurant-outline" size={22} color={t.accentText} />
            <View style={{ flex: 1 }}>
              <Text v="bodyStrong">Meal ideas</Text>
              <Text v="small" tone="muted">Free goal-based ideas. Pro adds your remaining calories, pantry and one-tap logging</Text>
            </View>
            <Icon name="chevron-forward" size={18} color={t.muted} />
          </View>
        </Card>
      ) : null}

      {!onBack ? (
        <Card onPress={() => router.push('/learn')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="flask-outline" size={22} color={t.accentText} />
            <View style={{ flex: 1 }}>
              <Text v="bodyStrong">Supplements & performance drugs</Text>
              <Text v="small" tone="muted">Free education: what works, what doesn’t, and the risks</Text>
            </View>
            <Icon name="chevron-forward" size={18} color={t.muted} />
          </View>
        </Card>
      ) : null}
    </Screen>
  );
};

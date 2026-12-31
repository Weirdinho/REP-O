/** Pro-only nutrition extras (saved meals, copying a day, pantry matching, longer plans). Basic tracking is free. */
import React, { useCallback } from 'react';
import { View } from 'react-native';
import { useApp } from '@/state/AppContext';
import { gateOf, openPro } from '@/lib/pro';
import type { PlanFeatureId } from '@shared/data/planFeatures';
import { Badge } from './ui';

/**
 * Returns `handle(err)`: true when the server refused because the plan does not include the feature. The person is refreshed in case their plan
 * changed, and the feature is explained, so callers skip their own error message.
 */
export function useProLock(): (err: unknown) => boolean {
  const { refreshUser } = useApp();
  return useCallback((err: unknown) => {
    const gate = gateOf(err);
    if (!gate) return false;
    openPro(gate);
    void refreshUser().catch(() => {});
    return true;
  }, [refreshUser]);
}

/** `gate(feature)` returns true when the person may continue, otherwise explains the feature. */
export function useProFeature() {
  const { user } = useApp();
  const isPro = user?.planTier === 'pro';
  const gate = useCallback((feature: PlanFeatureId): boolean => {
    if (!isPro) openPro(feature);
    return isPro;
  }, [isPro]);
  return { isPro, gate };
}

/** Wraps a control with a small "Pro" tag in its corner while the plan is Free. */
export const ProMark: React.FC<{ show: boolean; children: React.ReactNode; style?: object }> = ({ show, children, style }) => (
  <View style={[{ position: 'relative' }, style]}>
    {children}
    {show ? <View pointerEvents="none" style={{ position: 'absolute', top: -7, right: 6 }}><Badge label="Pro" /></View> : null}
  </View>
);

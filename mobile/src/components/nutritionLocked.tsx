/**
 * Pro-only nutrition extras. Basic tracking (log, goals, search, custom foods, water, trends, meal ideas incl. logging)
 * is free; Pro adds barcode scanning + scan history, saved meals, copy day and pantry matching.
 * This file holds the 403 PRO_REQUIRED helper and the small upgrade-prompt pieces for those extras.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { ApiError } from '@/lib/api';
import { Badge, Button, Card, Header, Screen, Sheet, Text } from './ui';

export function isProRequired(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && (err.data?.code === 'PRO_REQUIRED' || err.data?.upgradeRequired === true);
}

/**
 * Returns `handle(err)`: true when the error was a 403 PRO_REQUIRED (the user is refreshed in case their plan
 * changed and a short notice is shown), so callers can skip their own error message.
 */
export function useProLock(): (err: unknown) => boolean {
  const { notify, refreshUser } = useApp();
  return useCallback((err: unknown) => {
    if (!isProRequired(err)) return false;
    notify('That is part of REPWISE Pro.', 'error');
    void refreshUser().catch(() => {});
    return true;
  }, [notify, refreshUser]);
}

/** `isPro` plus an upgrade prompt: `gate(feature)` returns true when the user may continue, otherwise opens the prompt. */
export function useProFeature() {
  const { user } = useApp();
  const isPro = user?.planTier === 'pro';
  const [feature, setFeature] = useState<{ title: string; body: string } | null>(null);
  const gate = useCallback((title: string, body: string): boolean => {
    if (isPro) return true;
    setFeature({ title, body });
    return false;
  }, [isPro]);
  const prompt = <ProUpsellSheet feature={feature} onClose={() => setFeature(null)} />;
  return { isPro, gate, prompt };
}

export const ProUpsellSheet: React.FC<{ feature: { title: string; body: string } | null; onClose: () => void }> = ({ feature, onClose }) => (
  <Sheet visible={!!feature} onClose={onClose} title={feature?.title}>
    <Badge label="Pro" />
    <Text tone="soft">{feature?.body}</Text>
    <Text v="small" tone="muted">Basic food, calorie, macro and water tracking stays free.</Text>
    <Button title="Upgrade to Pro" icon="arrow-forward" onPress={() => { onClose(); router.push('/subscription'); }} />
    <Button title="Not now" variant="ghost" onPress={onClose} />
  </Sheet>
);

/** Wraps a control with a small "Pro" tag in its corner while the plan is Free. */
export const ProMark: React.FC<{ show: boolean; children: React.ReactNode; style?: object }> = ({ show, children, style }) => (
  <View style={[{ position: 'relative' }, style]}>
    {children}
    {show ? <View pointerEvents="none" style={{ position: 'absolute', top: -7, right: 6 }}><Badge label="Pro" /></View> : null}
  </View>
);

/** Whole-screen guard for the Pro-only screens (scan, scan history): Free users see an upgrade card and no Pro API call is made. */
export const ProScreenGate: React.FC<{ title: string; description: string; children: React.ReactNode }> = ({ title, description, children }) => {
  const { user } = useApp();
  if (user?.planTier === 'pro') return <>{children}</>;
  return (
    <Screen>
      <Header title={title} onBack={() => router.back()} />
      <Card alt>
        <Badge label="Pro" />
        <Text v="heading">{title} is part of Pro</Text>
        <Text v="small" tone="muted">{description}</Text>
        <Text v="small" tone="soft">Basic food, calorie, macro and water tracking stays free.</Text>
        <Button title="Upgrade to Pro" icon="arrow-forward" onPress={() => router.push('/subscription')} />
      </Card>
    </Screen>
  );
};

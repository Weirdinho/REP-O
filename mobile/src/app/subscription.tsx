import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { identifyPurchaser, loadStorePackages, purchase, restore, storePurchasesAvailable, type StorePackage } from '@/lib/purchases';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { Badge, Button, Card, Divider, Header, Icon, Screen, Segmented, Text } from '@/components/ui';
import type { PaymentRecord, User } from '@shared/types/repwise';
import type { Entitlement } from '@shared/types/billing';
import { PLAN_TAGLINE, findPlanFeature, type PlanFeatureId } from '@shared/data/planFeatures';
import { BILLED_THROUGH, planStatus } from '@shared/utils/planStatus';
import { AccessMark, PlanComparison } from '@/components/plans/PlanComparison';

const HIGHLIGHTS: PlanFeatureId[] = ['coach_nutrition', 'stalled_lifts', 'strength_history', 'saved_plans', 'food_photos'];

export default function SubscriptionScreen() {
  const t = useTheme();
  const { user, setUser, notify, refreshUser, planLimits } = useApp();
  const native = Platform.OS === 'ios' || Platform.OS === 'android';
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[] | null>(null);
  const [packages, setPackages] = useState<StorePackage[] | null>(null);
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('yearly');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [loadError, setLoadError] = useState(false);

  const isPro = entitlement ? entitlement.active : user?.planTier === 'pro';
  const until = entitlement?.until ? new Date(entitlement.until).toLocaleDateString() : user?.proUntil ? new Date(user.proUntil).toLocaleDateString() : null;
  const state = planStatus(entitlement, until);
  const storeSource = entitlement?.source === 'app_store' || entitlement?.source === 'play_store';
  const canBuy = storePurchasesAvailable();

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const res = await api<{ payments: PaymentRecord[]; entitlement: Entitlement }>('/api/subscriptions/me');
      setPayments(res.payments);
      setEntitlement(res.entitlement);
    } catch {
      setLoadError(true);
      setPayments((cur) => cur ?? []);
    }
    if (native && storePurchasesAvailable()) {
      try {
        if (user?.id) await identifyPurchaser(user.id);
        setPackages(await loadStorePackages());
      } catch {
        setPackages([]);
      }
    } else {
      setPackages([]);
    }
  }, [native, user?.id]);
  useEffect(() => {
    void load();
  }, [load]);

  const apply = (res: { entitlement: Entitlement | null; user: User | null; verified: boolean }, success: string) => {
    if (res.user) setUser(res.user);
    if (res.entitlement) setEntitlement(res.entitlement);
    if (res.entitlement?.active) notify(success, 'success');
    else setMessage(res.verified ? 'No active subscription was found for this account.' : 'The store has not confirmed this yet. This can take a minute. Pull down to check again.');
  };

  const buy = async (pkg: StorePackage) => {
    setMessage(null);
    setBusy('buy');
    try {
      const res = await purchase(pkg);
      if (res.cancelled) setMessage('Purchase cancelled. You have not been charged.');
      else apply(res, 'Welcome to REPWISE Pro!');
    } catch (err) {
      setMessage(errorMessage(err, 'The purchase could not be completed. You have not been charged.'));
    } finally {
      setBusy(null);
    }
  };

  const restoreAll = async () => {
    setMessage(null);
    setBusy('restore');
    try {
      const res = await restore();
      if (!res.cancelled) apply(res, 'Purchases restored. Pro is back on.');
    } catch (err) {
      setMessage(errorMessage(err, 'Could not restore purchases right now.'));
    } finally {
      setBusy(null);
    }
  };

  const manage = () => {
    const url = entitlement?.manageUrl ?? (Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions');
    void Linking.openURL(url);
  };

  const chosen = packages?.find((p) => p.interval === interval) ?? packages?.[0] ?? null;
  const showBuy = !isPro || entitlement?.status === 'expired';

  return (
    <Screen edges={['top', 'bottom']} onRefresh={async () => { await refreshUser(); await load(); }}>
      <Header title="Subscription" onBack={() => router.back()} />

      <Card>
        <Text v="caption" tone="muted">Current plan</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text v="title" style={{ flex: 1 }}>{isPro ? 'REPWISE Pro' : 'REPWISE Free'}</Text>
          <Badge label={state.label} tone={state.tone} />
        </View>
        <Text v="small" tone="soft">{state.line ?? PLAN_TAGLINE[isPro ? 'pro' : 'free']}</Text>
        {isPro && entitlement && BILLED_THROUGH[entitlement.source] ? <Text v="caption" tone="muted">{storeSource || entitlement.source === 'web' ? 'Billed through ' : ''}{BILLED_THROUGH[entitlement.source]}{entitlement.sandbox ? ' (test purchase)' : ''}</Text> : null}
        {loadError ? <Text v="small" style={{ color: t.danger }}>Could not load your latest subscription details. Pull down to retry.</Text> : null}
      </Card>

      {message ? (
        <Card alt>
          <Text v="small" style={{ color: t.danger }}>{message}</Text>
        </Card>
      ) : null}

      <Card style={{ borderColor: t.accent, borderWidth: 2 }}>
        <Text v="heading">{isPro ? 'Your Pro plan includes' : 'Pro'}</Text>
        {!isPro ? <Text v="small" tone="soft">{PLAN_TAGLINE.pro}</Text> : null}
        {HIGHLIGHTS.map((id) => findPlanFeature(id, planLimits)?.feature).map((f) => f ? (
          <View key={f.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}><AccessMark access="full" /><Text v="small" tone="muted" style={{ flex: 1 }}><Text v="small" style={{ fontFamily: fonts.bodyBold }}>{f.name}. </Text>{f.pro.text}</Text></View>
        ) : null)}

        {showBuy ? (
          <>
            <Divider />
            {!native ? (
              <Text v="small" tone="muted">Subscribe on the REPWISE website. Pro then works on every device you sign in on.</Text>
            ) : !canBuy ? (
              <Text v="small" tone="muted">Purchases are not available in this build of the app.</Text>
            ) : packages === null ? (
              <Text v="small" tone="muted">Loading prices from the store…</Text>
            ) : packages.length === 0 ? (
              <Text v="small" tone="muted">The store did not return any plans right now. Check your connection and pull down to retry.</Text>
            ) : (
              <>
                <Segmented options={packages.map((p) => ({ value: p.interval, label: p.title }))} value={chosen?.interval ?? interval} onChange={(v) => setInterval(v as 'monthly' | 'yearly')} />
                {chosen ? (
                  <View style={{ gap: 2 }}>
                    <Text v="mono" tone="accent" style={{ fontSize: 22 }}>{chosen.priceString} <Text v="small" tone="muted">/{chosen.interval === 'yearly' ? 'year' : 'month'}</Text></Text>
                    {chosen.perMonthString ? <Text v="caption" tone="muted">About {chosen.perMonthString} per month</Text> : null}
                    {chosen.trialText ? <Text v="small" tone="accent">Start with {chosen.trialText}</Text> : null}
                    {chosen.introText ? <Text v="small" tone="accent">Intro offer: {chosen.introText}</Text> : null}
                  </View>
                ) : null}
                <Button title={busy === 'buy' ? 'Waiting for the store…' : chosen?.trialText ? 'Start free trial' : 'Subscribe'} icon="card-outline" onPress={() => chosen && buy(chosen)} loading={busy === 'buy'} disabled={!chosen || busy !== null} />
              </>
            )}
          </>
        ) : null}

        {isPro && storeSource ? <Button variant="secondary" small title={`Manage in ${entitlement?.source === 'app_store' ? 'App Store' : 'Google Play'}`} icon="open-outline" onPress={manage} /> : null}
        {isPro && entitlement?.source === 'web' ? <Text v="caption" tone="muted">Billed on the REPWISE website. Manage or cancel it there.</Text> : null}

        {native && canBuy ? <Button variant="ghost" small title={busy === 'restore' ? 'Restoring…' : 'Restore purchases'} onPress={restoreAll} loading={busy === 'restore'} disabled={busy !== null} /> : null}

        {native && showBuy && chosen ? (
          <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>
            Payment is charged to your {Platform.OS === 'ios' ? 'Apple ID' : 'Google Play account'} at confirmation{chosen.trialText ? ' after the free trial ends' : ''}. The subscription renews automatically unless cancelled at least 24 hours before the period ends. Manage or cancel any time in your store account settings.
          </Text>
        ) : null}
        {native && showBuy ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
            <Text v="caption" tone="accent" onPress={() => void Linking.openURL('https://rep-o.onrender.com/terms')} accessibilityRole="link">Terms</Text>
            <Text v="caption" tone="accent" onPress={() => void Linking.openURL('https://rep-o.onrender.com/privacy')} accessibilityRole="link">Privacy</Text>
          </View>
        ) : null}
      </Card>

      <Text v="title" accessibilityRole="header">Everything in Free and Pro</Text>
      <PlanComparison />

      <Card>
        <Text v="heading">Payment history</Text>
        {payments === null ? (
          <Text v="small" tone="muted">Loading…</Text>
        ) : payments.length === 0 ? (
          <Text v="small" tone="muted">No website payments on this account. Store purchases appear in your App Store or Google Play receipts.</Text>
        ) : (
          payments.map((p, i) => (
            <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: t.border }}>
              <View style={{ flex: 1 }}>
                <Text v="bodyStrong">{p.planLabel}</Text>
                <Text v="small" tone="muted">{p.provider.toUpperCase()} · {p.createdAt.slice(0, 10)}</Text>
              </View>
              <Text v="mono" style={{ fontSize: 12 }}>
                {p.currency === 'NGN' ? `₦${p.amount.toLocaleString()}` : `$${p.amount}`} · {p.status}
              </Text>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

import { track } from '@/lib/telemetry';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { api, errorMessage } from '@/lib/api';
import { APP_SCHEME } from '@/lib/config';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { calculateSubscriptionDisplay } from '@shared/utils/fitnessMath';
import { Badge, Button, Card, ConfirmSheet, Divider, Header, Icon, Screen, Segmented, Text } from '@/components/ui';
import type { PaymentRecord, User } from '@shared/types/repwise';

const Feature: React.FC<{ label: string }> = ({ label }) => {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name="checkmark" size={16} color={t.accentText} />
      <Text v="small" tone="soft" style={{ flex: 1 }}>{label}</Text>
    </View>
  );
};

export default function SubscriptionScreen() {
  const t = useTheme();
  const { user, setUser, pricing, integrations, notify, refreshUser } = useApp();
  useEffect(() => { track('subscription_page_viewed', { plan_tier: user?.planTier }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [currency, setCurrency] = useState<'USD' | 'NGN'>('USD');
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('yearly');
  const [payments, setPayments] = useState<PaymentRecord[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const isPro = user?.planTier === 'pro';
  const price = calculateSubscriptionDisplay(pricing, currency, interval);
  const provider = currency === 'NGN' ? 'paystack' : 'stripe';
  const configured = currency === 'NGN' ? integrations.paystackConfigured : integrations.stripeConfigured;

  const loadPayments = useCallback(async () => {
    try {
      const res = await api<{ payments: PaymentRecord[] }>('/api/subscriptions/me');
      setPayments(res.payments);
    } catch {
      setPayments((cur) => cur ?? []);
    }
  }, []);
  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const subscribe = async () => {
    setMessage(null);
    setCheckingOut(true);
    try {
      const { checkoutUrl } = await api<{ checkoutUrl: string }>('/api/subscriptions/checkout', {
        method: 'POST',
        body: { provider, interval, client: 'app' },
      });
      const result = await WebBrowser.openAuthSessionAsync(checkoutUrl, `${APP_SCHEME}://checkout`);
      if (result.type === 'success' && result.url) {
        const q = Linking.parse(result.url).queryParams ?? {};
        const pick = (v: unknown) => (Array.isArray(v) ? String(v[0]) : typeof v === 'string' ? v : '');
        const reference = pick(q.reference) || pick(q.trxref);
        if (pick(q.checkout) === 'cancelled' || (pick(q.checkout) !== 'success' && !reference)) {
          setMessage('Checkout was cancelled. You have not been charged.');
        } else if (reference) {
          const res = await api<{ paid: boolean; user: User; payments: PaymentRecord[] }>('/api/subscriptions/verify', {
            method: 'POST',
            body: { reference },
          });
          setUser(res.user);
          setPayments(res.payments);
          if (res.paid) notify('Payment confirmed. Welcome to REPWISE Pro!', 'success');
          else setMessage('Your payment is still being confirmed. Pull back here in a moment to check again.');
        } else {
          await refreshUser();
        }
      } else {
        // Closed without returning: the payment may still have gone through.
        const me = await refreshUser();
        if (me?.planTier === 'pro') notify('Payment confirmed. Welcome to REPWISE Pro!', 'success');
        else setMessage('Checkout was cancelled. You have not been charged.');
      }
      void loadPayments();
    } catch (err) {
      setMessage(errorMessage(err, 'Checkout is not available right now.'));
    } finally {
      setCheckingOut(false);
    }
  };

  const cancel = async () => {
    setCancelling(true);
    try {
      const res = await api<{ user: User }>('/api/subscriptions/cancel', { method: 'POST' });
      setUser(res.user);
      setConfirmCancel(false);
      notify(res.user.planTier === 'pro' ? 'Pro will not renew. Access continues until it ends.' : 'Subscription downgraded to Free.', 'info');
    } catch {
      notify('Could not cancel subscription.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const until = user?.proUntil ? new Date(user.proUntil).toLocaleDateString() : null;
  const keepsPaid = !!(user?.proUntil && user.billingInterval && user.subscriptionStatus !== 'trial');

  return (
    <Screen edges={['top', 'bottom']} onRefresh={async () => { await refreshUser(); await loadPayments(); }}>
      <Header title="Subscription" onBack={() => router.back()} />

      <Card>
        <Text v="caption" tone="muted">
          Current Membership{isPro && until ? ` · ${user?.subscriptionStatus === 'trial' ? 'Trial' : 'Access'} until ${until}` : ''}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text v="title" style={{ flex: 1 }}>{isPro ? 'REPWISE Pro Active' : 'REPWISE Free Tier'}</Text>
          {user?.subscriptionStatus === 'trial' ? <Badge label="Trial" /> : user?.subscriptionStatus === 'cancelled' ? <Badge label="Cancelled" tone="danger" /> : <Badge label={isPro ? 'Active' : 'Free'} tone={isPro ? 'accent' : 'muted'} />}
        </View>
      </Card>

      <Segmented options={[{ value: 'USD', label: 'USD · Stripe' }, { value: 'NGN', label: 'NGN · Paystack' }]} value={currency} onChange={(v) => setCurrency(v as 'USD' | 'NGN')} />
      <Segmented
        options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: `Yearly (-${price.savingsPct}%)` }]}
        value={interval}
        onChange={(v) => setInterval(v as 'monthly' | 'yearly')}
      />

      {message ? (
        <Card alt>
          <Text v="small" style={{ color: t.danger }}>{message}</Text>
        </Card>
      ) : null}

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text v="heading">Free Plan</Text>
          {!isPro && <Badge label="Current plan" tone="muted" />}
        </View>
        <Text v="mono" style={{ fontSize: 22 }}>$0 <Text v="small" tone="muted">/forever</Text></Text>
        <Feature label="Core stick-figure library" />
        <Feature label="Up to 3 saved plans" />
        <Feature label="Workout logging & weight log" />
        <Feature label="Basic food, calorie, macro and water tracking" />
      </Card>

      <Card style={{ borderColor: t.accent }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text v="heading">REPWISE Pro</Text>
          {isPro && <Badge label="Current plan" />}
        </View>
        <Text v="mono" tone="accent" style={{ fontSize: 22 }}>
          {price.formatted} <Text v="small" tone="muted">/{interval === 'yearly' ? 'yr' : 'mo'}</Text>
        </Text>
        <Feature label="Unlimited AI workout routines" />
        <Feature label="Full exercise breakdowns & Pro drills" />
        <Feature label="REPWISE AI Coach & deeper analytics" />
        <Feature label="Barcode scanning & saved meals/templates" />
        <Feature label="Copy a day, pantry matching & longer meal ideas" />
        <Divider />
        <Button title={checkingOut ? 'Redirecting…' : 'Subscribe'} icon="card-outline" onPress={subscribe} disabled={isPro} loading={checkingOut} />
        <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>
          {isPro
            ? 'You already have REPWISE Pro.'
            : configured
              ? `Secure checkout with ${currency === 'NGN' ? 'Paystack' : 'Stripe'}.`
              : `Checkout in ${currency} is not available yet.`}
        </Text>
        {isPro && user?.subscriptionStatus !== 'cancelled' && <Button variant="danger" small title="Cancel Pro Subscription" onPress={() => setConfirmCancel(true)} />}
      </Card>

      <Card>
        <Text v="heading">Payment History</Text>
        {payments === null ? (
          <Text v="small" tone="muted">Loading…</Text>
        ) : payments.length === 0 ? (
          <Text v="small" tone="muted">No transactions recorded on this account.</Text>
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

      <ConfirmSheet
        visible={confirmCancel}
        title="Cancel REPWISE Pro?"
        body={
          keepsPaid
            ? `Your paid Pro access stays until ${until}. After that, your logged workouts and measurements are kept and Free limits apply.`
            : 'You will retain your logged workouts and measurements, while saved plans above 3 and Pro drills will revert to Free limits.'
        }
        confirmLabel="Confirm Cancel"
        destructive
        loading={cancelling}
        onConfirm={cancel}
        onClose={() => setConfirmCancel(false)}
      />
    </Screen>
  );
}

import React, { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import type { PlatformSettings } from '@shared/types/repwise';
import { useAdmin } from '@/components/admin/AdminContext';
import { Button, Card, ErrorBanner, Field, Row, Screen, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';

type PriceKey = 'usdMonthly' | 'usdYearly' | 'ngnMonthly' | 'ngnYearly' | 'trialDays';
const FIELDS: Array<[PriceKey, string]> = [
  ['usdMonthly', 'USD Monthly ($)'],
  ['usdYearly', 'USD Yearly ($)'],
  ['ngnMonthly', 'NGN Monthly (₦)'],
  ['ngnYearly', 'NGN Yearly (₦)'],
  ['trialDays', 'Trial days (0–90)'],
];

export default function AdminSettings() {
  const { overview, setOverview, reload } = useAdmin();
  const { notify } = useApp();
  const t = useTheme();
  const [draft, setDraft] = useState<PlatformSettings | null>(null);
  const [prices, setPrices] = useState<Record<PriceKey, string>>({} as Record<PriceKey, string>);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = (s: PlatformSettings) => {
    setDraft(s);
    setPrices(Object.fromEntries(FIELDS.map(([k]) => [k, String(s.pricing[k])])) as Record<PriceKey, string>);
  };
  useEffect(() => {
    if (overview && !draft) load(overview.settings);
  }, [overview, draft]);
  if (!overview || !draft) return null;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const pricing = Object.fromEntries(FIELDS.map(([k]) => [k, Number(prices[k])]));
      const res = await api<{ settings: PlatformSettings }>('/api/admin/settings', {
        method: 'PUT',
        admin: true,
        body: { pricing, brandTagline: draft.brandTagline, maintenanceMode: draft.maintenanceMode },
      });
      setOverview((p) => (p ? { ...p, settings: res.settings } : p));
      load(res.settings);
      notify('Platform pricing and settings updated.', 'success');
    } catch (err) {
      setError(errorMessage(err, 'Only full admins can save settings.'));
    } finally {
      setBusy(false);
    }
  };

  const i = draft.integrations;
  const services: Array<[string, boolean, string]> = [
    ['Gemini AI (Planner, Coach, Studio)', i.geminiConfigured, 'Requires Env Setup'],
    ['Stripe Payments (USD)', i.stripeConfigured, 'Requires Env Setup'],
    ['Paystack Payments (NGN)', i.paystackConfigured, 'Requires Env Setup'],
    ['AI Voice Synthesis (TTS)', i.ttsConfigured, 'Not Available Yet'],
    ['Server MP4 Video Renderer', i.videoRendererConfigured, 'Not Available Yet'],
    ['Google Sign-In OAuth', i.googleAuthConfigured, 'Requires Env Setup'],
    ['Email Delivery', i.emailConfigured, 'Requires Env Setup'],
  ];

  return (
    <Screen onRefresh={async () => { await reload(); setDraft(null); }} edges={[]} keyboard>
      <Text v="title">Platform Pricing & Configuration</Text>
      <Card style={{ gap: 12 }}>
        <ErrorBanner message={error} />
        {FIELDS.map(([k, label]) => (
          <Field key={k} label={label} keyboardType="numeric" value={prices[k]} onChangeText={(v) => setPrices((p) => ({ ...p, [k]: v }))} />
        ))}
        <Field label="Brand tagline" value={draft.brandTagline} onChangeText={(v) => setDraft({ ...draft, brandTagline: v })} />
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Maintenance mode</Text>
            <Text v="small" tone="muted">Blocks athletes while you work on the platform.</Text>
          </View>
          <Switch
            value={draft.maintenanceMode}
            onValueChange={(v) => setDraft({ ...draft, maintenanceMode: v })}
            trackColor={{ true: t.accent, false: t.border }}
          />
        </Row>
        <Button title="Save Settings" onPress={save} loading={busy} />
      </Card>
      <Card style={{ gap: 10 }}>
        <Text v="heading">Connected Services & Environment Status</Text>
        {services.map(([label, ok, off]) => (
          <Row key={label} style={{ justifyContent: 'space-between' }}>
            <Text v="small" style={{ flex: 1 }}>{label}</Text>
            <Text v="caption" tone={ok ? 'accent' : 'muted'}>{ok ? 'Connected' : off}</Text>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}

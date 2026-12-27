import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { enablePush, getPushStatus, type PushStatus } from '@/lib/push';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Button, Card, ErrorBanner, Field, Header, Loading, Screen, Sheet, Text, ListRow, success } from '@/components/ui';
import { categoryIcon } from '@/components/notifications/meta';
import { NOTIFICATION_CATEGORIES, type NotificationCategory, type NotificationPreferences } from '@shared/types/engagement';
import { Pressable } from 'react-native';

const FALLBACK_ZONES = ['UTC', 'Africa/Lagos', 'Africa/Accra', 'Africa/Nairobi', 'Africa/Johannesburg', 'Africa/Cairo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Toronto', 'America/Sao_Paulo', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland'];

function deviceZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}
function validZone(z: string): boolean {
  try { new Intl.DateTimeFormat(undefined, { timeZone: z }); return true; } catch { return false; }
}
function zoneList(current: string): string[] {
  let zones: string[] = [];
  try {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
    if (f) zones = f('timeZone');
  } catch { zones = []; }
  if (!zones.length) zones = FALLBACK_ZONES;
  const set = new Set([...zones, 'UTC', deviceZone()]);
  if (current) set.add(current);
  return [...set].sort();
}
interface PushHistoryRow { id: string; category: string; title: string; status: string; reason: string | null; at: string }
const REASONS: Record<string, string> = { daily_cap: 'held back: one a day is the limit', weekly_cap: 'held back: three a week is the limit', quiet_hours: 'held until quiet hours end', no_longer_relevant: 'dropped: no longer relevant', turned_off: 'dropped: you turned it off', service_error: 'could not be delivered', rejected: 'could not be delivered', no_device: 'no phone registered' };
const historyLine = (h: PushHistoryRow) => `${new Date(h.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${h.status === 'sent' ? 'sent' : h.status === 'deferred' ? 'waiting for quiet hours to end' : (h.reason && REASONS[h.reason]) || h.status}`;
function pushLine(s: PushStatus): string {
  switch (s) {
    case 'granted': return 'This phone can receive notifications.';
    case 'denied': return 'Notifications are blocked for REPWISE in your phone settings.';
    case 'undetermined': return 'Allow notifications to get reminders on your training days.';
    case 'not_configured': return 'Push is not set up in this build yet.';
    default: return 'Push needs a real phone running an installed build; it is not available here.';
  }
}
const SwitchRow = ({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) => {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
      <Text v="bodyStrong" style={{ flex: 1 }}>{label}</Text>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ false: t.border, true: t.accent }} thumbColor={Platform.OS === 'android' ? (value ? t.onAccent : t.muted) : undefined} />
    </View>
  );
};
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export default function NotificationSettingsScreen() {
  const t = useTheme();
  const { notify } = useApp();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [saved, setSaved] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [zoneQuery, setZoneQuery] = useState('');
  const [timeError, setTimeError] = useState<string | null>(null);

  const [pushStatus, setPushStatus] = useState<PushStatus>('unsupported');
  const [history, setHistory] = useState<PushHistoryRow[] | null>(null);
  useEffect(() => {
    void getPushStatus().then(setPushStatus);
    api<{ history: PushHistoryRow[] }>('/api/notifications/push-status').then((r) => setHistory(r.history)).catch(() => setHistory(null));
  }, []);
  const turnOnPush = async () => {
    const s = await enablePush();
    setPushStatus(s);
    notify(s === 'granted' ? 'Push notifications are on for this phone.' : 'Notifications were not allowed.', s === 'granted' ? 'success' : 'info');
  };

  const load = () => {
    setError(null);
    api<{ preferences: NotificationPreferences }>('/api/notifications/preferences')
      .then((r) => { setPrefs(r.preferences); setSaved(r.preferences); })
      .catch((e) => setError(errorMessage(e, 'Could not load your notification settings.')));
  };
  useEffect(load, []);

  const zones = useMemo(() => zoneList(prefs?.timezone ?? ''), [prefs?.timezone]);
  const shownZones = useMemo(() => {
    const q = zoneQuery.trim().toLowerCase().replace(/\s+/g, '_');
    return (q ? zones.filter((z) => z.toLowerCase().includes(q)) : zones).slice(0, 60);
  }, [zones, zoneQuery]);

  const dirty = !!prefs && !!saved && JSON.stringify({ ...prefs, disabled: [...prefs.disabled].sort() }) !== JSON.stringify({ ...saved, disabled: [...saved.disabled].sort() });

  const save = async () => {
    if (!prefs) return;
    if (!TIME_RE.test(prefs.reminderTime)) { setTimeError('Enter the time as HH:MM in 24-hour format, for example 18:30.'); return; }
    if (!validZone(prefs.timezone)) { notify('That timezone is not recognised.', 'error'); return; }
    if (!TIME_RE.test(prefs.quietHours.start) || !TIME_RE.test(prefs.quietHours.end)) { notify('Enter quiet hours as HH:MM in 24-hour format.', 'error'); return; }
    setTimeError(null);
    setSaving(true);
    try {
      const res = await api<{ preferences: NotificationPreferences }>('/api/notifications/preferences', {
        method: 'PUT',
        body: { disabled: prefs.disabled, reminderTime: prefs.reminderTime, timezone: prefs.timezone, pushEnabled: prefs.pushEnabled, quietHours: prefs.quietHours, weeklyDigest: prefs.weeklyDigest },
      });
      setPrefs(res.preferences);
      setSaved(res.preferences);
      success();
      notify('Notification settings saved.', 'success');
    } catch (e) {
      notify(errorMessage(e, 'Could not save your settings.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggle = (id: NotificationCategory, on: boolean) => {
    if (!prefs) return;
    setPrefs({ ...prefs, disabled: on ? prefs.disabled.filter((d) => d !== id) : [...new Set([...prefs.disabled, id])] });
  };

  return (
    <Screen keyboard edges={['top', 'bottom']}>
      <Header title="Notification settings" onBack={() => router.back()} />

      <Card alt>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Ionicons name="information-circle-outline" size={20} color={t.muted} />
          <Text v="small" tone="soft" style={{ flex: 1 }}>
            Everything appears in your notification list. Push to this phone is optional: at most one a day and three a week (billing and account notices excepted), none during quiet hours.
          </Text>
        </View>
      </Card>

      {error ? <ErrorBanner message={error} onRetry={load} /> : !prefs ? (
        <View style={{ height: 200 }}><Loading label="Loading settings…" /></View>
      ) : (
        <>
          <Card>
            <Text v="heading">What you get notified about</Text>
            {NOTIFICATION_CATEGORIES.map((c) => {
              const on = c.locked ? true : !prefs.disabled.includes(c.id);
              return (
                <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 4 }}>
                  <Ionicons name={categoryIcon(c.id)} size={20} color={t.muted} />
                  <View style={{ flex: 1 }}>
                    <Text v="bodyStrong">{c.label}</Text>
                    <Text v="small" tone="muted">{c.description}</Text>
                    {c.locked ? <Text v="caption" tone="muted">Always on: account and billing notices can't be switched off.</Text> : null}
                  </View>
                  <Switch
                    value={on}
                    disabled={!!c.locked}
                    onValueChange={(v) => toggle(c.id, v)}
                    accessibilityLabel={`${c.label}${c.locked ? ', always on' : ''}`}
                    trackColor={{ false: t.border, true: t.accent }}
                    thumbColor={Platform.OS === 'android' ? (on ? t.onAccent : t.muted) : undefined}
                  />
                </View>
              );
            })}
          </Card>

          <Card>
            <Text v="heading">Reminder time and timezone</Text>
            <Field
              label="Workout reminder time (24-hour, HH:MM)"
              value={prefs.reminderTime}
              onChangeText={(v) => setPrefs({ ...prefs, reminderTime: v.replace(/[^0-9:]/g, '').slice(0, 5) })}
              keyboardType="numbers-and-punctuation"
              placeholder="18:00"
              maxLength={5}
              error={timeError}
              hint="Used for the “you have not trained yet” nudge on planned training days."
            />
            <ListRow icon="globe-outline" title="Timezone" subtitle={prefs.timezone} onPress={() => { setZoneQuery(''); setZoneOpen(true); }} />
            <Text v="small" tone="muted">
              This device is on {deviceZone()}. Reminders, streaks and leaderboard days follow the timezone saved here.
            </Text>
          </Card>

          <Card>
            <Text v="heading">Push notifications</Text>
            <Text v="small" tone="muted">{pushLine(pushStatus)}</Text>
            {pushStatus === 'undetermined' ? <Button title="Allow notifications" onPress={() => void turnOnPush()} /> : null}
            {pushStatus === 'denied' ? <Button title="Open phone settings" variant="secondary" onPress={() => void Linking.openSettings()} /> : null}
            <SwitchRow label="Send push notifications" value={prefs.pushEnabled} onChange={(v) => setPrefs({ ...prefs, pushEnabled: v })} />
            <SwitchRow label="Quiet hours" value={prefs.quietHours.enabled} onChange={(v) => setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, enabled: v } })} />
            {prefs.quietHours.enabled ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><Field label="From (HH:MM)" value={prefs.quietHours.start} onChangeText={(v) => setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, start: v.replace(/[^0-9:]/g, '').slice(0, 5) } })} keyboardType="numbers-and-punctuation" maxLength={5} placeholder="22:00" /></View>
                <View style={{ flex: 1 }}><Field label="Until (HH:MM)" value={prefs.quietHours.end} onChangeText={(v) => setPrefs({ ...prefs, quietHours: { ...prefs.quietHours, end: v.replace(/[^0-9:]/g, '').slice(0, 5) } })} keyboardType="numbers-and-punctuation" maxLength={5} placeholder="07:00" /></View>
              </View>
            ) : null}
          </Card>

          <Card>
            <Text v="heading">Weekly summary email</Text>
            <Text v="small" tone="muted">Monday morning: last week's workouts, cardio and records. Only sent if you trained. Off until you turn it on; every email has an unsubscribe link.</Text>
            <SwitchRow label="Email me a weekly summary" value={prefs.weeklyDigest} onChange={(v) => setPrefs({ ...prefs, weeklyDigest: v })} />
            <Button title="Save settings" onPress={save} loading={saving} disabled={!dirty} />
          </Card>

          {history && history.length > 0 ? (
            <Card>
              <Text v="heading">Recent push activity</Text>
              {history.slice(0, 8).map((h) => (
                <View key={h.id} style={{ gap: 2 }}>
                  <Text v="bodyStrong" numberOfLines={1}>{h.title}</Text>
                  <Text v="small" tone="muted">{historyLine(h)}</Text>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      )}

      <Sheet visible={zoneOpen} onClose={() => setZoneOpen(false)} title="Choose timezone">
        <Button title={`Use this device (${deviceZone()})`} variant="secondary" small onPress={() => { if (prefs) setPrefs({ ...prefs, timezone: deviceZone() }); setZoneOpen(false); }} />
        <Field label="Search" value={zoneQuery} onChangeText={setZoneQuery} placeholder="e.g. Lagos or Europe" autoCapitalize="none" autoCorrect={false} />
        {shownZones.length === 0 ? <Text v="small" tone="muted">No timezone matches that search.</Text> : null}
        {shownZones.map((z) => (
          <Pressable
            key={z}
            accessibilityRole="button"
            accessibilityState={{ selected: prefs?.timezone === z }}
            onPress={() => { if (prefs) setPrefs({ ...prefs, timezone: z }); setZoneOpen(false); }}
            style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', opacity: pressed ? 0.6 : 1 })}
          >
            <Text v="body">{z}</Text>
            {prefs?.timezone === z ? <Ionicons name="checkmark" size={18} color={t.accentText} /> : null}
          </Pressable>
        ))}
      </Sheet>
    </Screen>
  );
}

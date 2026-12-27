import { getConsent, isTelemetryConfigured, setConsent, subscribeTelemetry } from '@/lib/telemetry';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Share, View } from 'react-native';
import { router } from 'expo-router';
import { api, apiText, errorMessage } from '@/lib/api';
import { clearDeviceDataAfterDeletion } from '@/lib/storage';
import { useApp } from '@/state/AppContext';
import { Button, Card, Field, Header, ListRow, Screen, Text } from '@/components/ui';

interface DeletionReport {
  status: 'completed';
  retained: { payments: number; reason: string; retainUntil: string | null };
}

// The share sheet passes text through an intent; very large payloads can fail on Android.
const MAX_SHARE_CHARS = 600_000;

const DATASETS = [
  { id: 'workouts', label: 'Workouts (CSV)' },
  { id: 'nutrition', label: 'Nutrition (CSV)' },
  { id: 'measurements', label: 'Measurements (CSV)' },
  { id: 'cardio', label: 'Cardio (CSV)' },
];

export default function PrivacyDataScreen() {
  const { user, signOut, notify } = useApp();
  const consent = useSyncExternalStore(subscribeTelemetry, getConsent);
  const telemetryOn = useSyncExternalStore(subscribeTelemetry, isTelemetryConfigured);
  const [busy, setBusy] = useState<string | null>(null);
  const [method, setMethod] = useState<'password' | 'email_code' | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirm, setConfirm] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<DeletionReport | null>(null);

  useEffect(() => {
    if (!showDelete || method) return;
    api<{ method: 'password' | 'email_code' }>('/api/account/delete/info').then((r) => setMethod(r.method)).catch((e) => setError(errorMessage(e)));
  }, [showDelete, method]);

  const exportFile = async (path: string, key: string, title: string) => {
    setBusy(key);
    try {
      const text = await apiText(path);
      if (text.length > MAX_SHARE_CHARS) {
        notify('This export is too large to share from the app. Download it from the REPWISE website (Profile, Preferences, Privacy and data).', 'error');
        return;
      }
      await Share.share({ title, message: text });
    } catch (e) {
      notify(errorMessage(e, 'Export failed.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const sendCode = async () => {
    setError(null);
    setBusy('code');
    try {
      const r = await api<{ previewCode?: string }>('/api/account/delete/code', { method: 'POST', body: {} });
      setCodeSent(true);
      setPreview(r.previewCode ?? null);
    } catch (e) {
      setError(errorMessage(e, 'Could not send the code.'));
    } finally {
      setBusy(null);
    }
  };

  const doDelete = async () => {
    setError(null);
    setBusy('delete');
    try {
      const r = await api<DeletionReport>('/api/account/delete', { method: 'POST', body: { confirm, password, code } });
      setReport(r);
    } catch (e) {
      setError(errorMessage(e, 'Deletion failed. Nothing was changed if you see this message; please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const finish = async () => {
    // The server already ended every session; this clears the token and data kept on this phone.
    await clearDeviceDataAfterDeletion();
    await signOut();
  };

  if (report) {
    return (
      <Screen>
        <Header title="Account deleted" />
        <Card>
          <Text>Your REPWISE account and its data have been deleted, and you have been signed out everywhere.</Text>
          {report.retained.payments > 0 ? (
            <Text v="small" tone="muted">{report.retained.reason} {report.retained.retainUntil ? `They are kept until about ${report.retained.retainUntil}.` : ''}</Text>
          ) : null}
          <Button title="Done" onPress={finish} />
        </Card>
      </Screen>
    );
  }

  const canDelete = confirm === 'DELETE' && method !== null && (method === 'password' ? !!password : !!code);

  return (
    <Screen keyboard>
      <Header title="Privacy and data" onBack={() => router.back()} />
      <Card>
        <ListRow icon="document-text-outline" title="Privacy Policy" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'privacy' } })} />
        <ListRow icon="reader-outline" title="Terms of Service" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'terms' } })} />
      </Card>

      {telemetryOn && (
        <Card>
          <Text v="bodyStrong">Usage analytics and crash reports</Text>
          <Text v="small" tone="muted">
            Which features are used and when something breaks. Never workout notes, food entries, measurements, messages or payment details.
          </Text>
          <Button
            title={consent === 'granted' ? 'On: tap to turn off' : 'Off: tap to turn on'}
            variant="secondary"
            onPress={() => setConsent(consent !== 'granted')}
          />
        </Card>
      )}

      <Card>
        <Text v="bodyStrong">Download my data</Text>
        <Text v="small" tone="muted">Opens your phone’s share sheet so you can save the file or send it to yourself.</Text>
        <Button title={busy === 'json' ? 'Preparing…' : 'All my data (JSON)'} variant="secondary" disabled={busy !== null} onPress={() => exportFile('/api/account/export?format=json', 'json', 'REPWISE data export')} />
        {DATASETS.map((d) => (
          <Button key={d.id} small variant="ghost" title={busy === d.id ? 'Preparing…' : d.label} disabled={busy !== null} onPress={() => exportFile(`/api/account/export?format=csv&dataset=${d.id}`, d.id, `REPWISE ${d.id}`)} />
        ))}
      </Card>

      <Card>
        <Text v="bodyStrong" tone="danger">Delete account</Text>
        <Text v="small" tone="muted">
          Permanently deletes {user?.email} and your workouts, plans, nutrition, measurements, cardio, AI conversations, favourites, badges, notifications and community profile. Payment records stay without your name for accounting purposes. An active Pro period ends with the account. This cannot be undone, so download your data first if you want a copy.
        </Text>
        {!showDelete ? (
          <Button title="Delete my account" variant="danger" onPress={() => setShowDelete(true)} />
        ) : (
          <View style={{ gap: 12 }}>
            {method === 'password' ? (
              <Field label="Your password" secureTextEntry autoCapitalize="none" autoComplete="current-password" value={password} onChangeText={setPassword} />
            ) : method === 'email_code' ? (
              !codeSent ? (
                <Button title="Email me a confirmation code" variant="secondary" loading={busy === 'code'} onPress={sendCode} />
              ) : (
                <Field label={`Code sent to ${user?.email}`} keyboardType="number-pad" value={code} onChangeText={setCode} hint={preview ? `Development mode, no mail service: your code is ${preview}` : undefined} />
              )
            ) : null}
            <Field label="Type DELETE to confirm" autoCapitalize="characters" autoCorrect={false} value={confirm} onChangeText={setConfirm} />
            {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}
            <Button title="Delete permanently" variant="danger" disabled={!canDelete} loading={busy === 'delete'} onPress={doDelete} />
            <Button title="Keep my account" variant="ghost" onPress={() => { setShowDelete(false); setError(null); }} />
          </View>
        )}
      </Card>
    </Screen>
  );
}

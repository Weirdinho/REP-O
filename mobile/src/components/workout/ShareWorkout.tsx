import React, { useState } from 'react';
import { Share, View } from 'react-native';
import { Button, Chip, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useTheme } from '@/theme';

/** Opt-in public link to this one workout (30 days, revocable). Notes, feedback and email are never shown. */
export function ShareWorkout({ sessionId }: { sessionId: string }) {
  const t = useTheme();
  const [showName, setShowName] = useState(false);
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const create = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ url: string; path: string }>(`/api/workouts/${encodeURIComponent(sessionId)}/share`, { method: 'POST', body: { showName } });
      const full = /^https?:/.test(r.url) ? r.url : `${API_URL}${r.path}`;
      setShared(true);
      await Share.share({ message: `My REPWISE workout: ${full}`, url: full });
    } catch (err) { setMsg(errorMessage(err, 'Could not create the link.')); } finally { setBusy(false); }
  };
  const stop = async () => {
    setBusy(true);
    try { await api(`/api/workouts/${encodeURIComponent(sessionId)}/share`, { method: 'DELETE' }); setShared(false); setMsg('Sharing stopped. The link no longer works.'); } catch (err) { setMsg(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <View style={{ borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, gap: 10 }}>
      <Text v="bodyStrong">Share this workout</Text>
      <Text v="small" tone="muted">Anyone with the link can see the exercises, sets and weights. Notes, feedback and your email are never shown. It expires after 30 days.</Text>
      <Chip label="Show my first name" selected={showName} onPress={() => setShowName((v) => !v)} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title={shared ? 'Create a new link' : 'Create link'} variant="secondary" small loading={busy} onPress={() => void create()} /></View>
        {shared ? <View style={{ flex: 1 }}><Button title="Stop sharing" variant="secondary" small onPress={() => void stop()} /></View> : null}
      </View>
      {msg ? <Text v="small" tone="muted">{msg}</Text> : null}
    </View>
  );
}

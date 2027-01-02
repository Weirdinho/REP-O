import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Button, Chip, ChipRow, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import { EFFORT_OPTIONS, FEEDBACK_NOTE_MAX, PAIN_AREAS } from '@shared/utils/feedback';

/** "How did that feel?" after a saved workout. Optional, one tap to skip, stored privately. */
export function FeedbackCard({ sessionId }: { sessionId: string }) {
  const t = useTheme();
  const [effort, setEffort] = useState<number | null>(null);
  const [pain, setPain] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'open' | 'saving' | 'saved' | 'skipped'>('open');
  const [error, setError] = useState<string | null>(null);
  if (state === 'skipped') return null;
  if (state === 'saved') return <Text v="small" tone="muted">Thanks. This is used in your weekly review and AI Coach.</Text>;
  const save = async () => {
    if (effort === null) return;
    setState('saving');
    setError(null);
    try {
      await api(`/api/workouts/${encodeURIComponent(sessionId)}/feedback`, { method: 'PUT', body: { effort, painAreas: pain, note } });
      setState('saved');
    } catch (err) {
      setError(errorMessage(err, 'Could not save feedback.'));
      setState('open');
    }
  };
  return (
    <View style={{ borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, gap: 10 }}>
      <Text v="bodyStrong">How did that feel?</Text>
      <ChipRow wrap>
        {EFFORT_OPTIONS.map((o) => <Chip key={o.value} label={`${o.value} · ${o.label}`} selected={effort === o.value} onPress={() => setEffort(o.value)} />)}
      </ChipRow>
      <Text v="small" tone="muted">Any pain or discomfort? (optional, up to 3)</Text>
      <ChipRow wrap>
        {PAIN_AREAS.map((a) => (
          <Chip key={a} label={a} selected={pain.includes(a)} onPress={() => setPain((p) => (p.includes(a) ? p.filter((x) => x !== a) : p.length >= 3 ? p : [...p, a]))} />
        ))}
      </ChipRow>
      <TextInput
        value={note}
        onChangeText={setNote}
        maxLength={FEEDBACK_NOTE_MAX}
        placeholder="Note to yourself (optional, private)"
        placeholderTextColor={t.muted}
        accessibilityLabel="Private note"
        style={{ minHeight: 44, borderCurve: 'continuous', borderRadius: 10, borderWidth: 1, borderColor: t.border, paddingHorizontal: 12, color: t.text }}
      />
      {error ? <Text v="small" tone="danger">{error}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title="Skip" variant="secondary" small onPress={() => setState('skipped')} /></View>
        <View style={{ flex: 1 }}><Button title={state === 'saving' ? 'Saving…' : 'Save'} small disabled={effort === null || state === 'saving'} onPress={() => void save()} /></View>
      </View>
    </View>
  );
}

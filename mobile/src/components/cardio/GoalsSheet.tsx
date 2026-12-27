import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import type { CardioGoals } from '@shared/types/cardio';
import { fonts } from '@/theme';
import { Button, ErrorBanner, Field, Sheet, Text, success } from '@/components/ui';

const toVal = (v: string): number | null | 'bad' => {
  const t = v.trim().replace(',', '.');
  if (t === '') return null; // clears the goal
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : 'bad';
};
const clean = (v: string) => v.replace(/[^0-9.,]/g, '').slice(0, 6);

export const GoalsSheet: React.FC<{ visible: boolean; goals: CardioGoals; onClose: () => void; onSaved: (g: CardioGoals) => void }> = ({ visible, goals, onClose, onSaved }) => {
  const [dist, setDist] = useState('');
  const [mins, setMins] = useState('');
  const [sess, setSess] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDist(goals.weeklyDistanceKm ? String(goals.weeklyDistanceKm) : '');
    setMins(goals.weeklyMinutes ? String(goals.weeklyMinutes) : '');
    setSess(goals.weeklySessions ? String(goals.weeklySessions) : '');
    setError(null);
  }, [visible, goals]);

  const save = async () => {
    setError(null);
    const d = toVal(dist), m = toVal(mins), s = toVal(sess);
    if (d === 'bad' || m === 'bad' || s === 'bad') { setError('Goals must be positive numbers, or empty to clear a goal.'); return; }
    setSaving(true);
    try {
      const r = await api<{ goals: CardioGoals }>('/api/cardio/goals', { method: 'PUT', body: { weeklyDistanceKm: d, weeklyMinutes: m, weeklySessions: s } });
      success();
      onSaved(r.goals);
    } catch (err) {
      setError(errorMessage(err, 'Could not save your goals.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Weekly cardio goals">
      <Text v="small" tone="muted">Leave a field empty to clear that goal.</Text>
      <Field label="Distance (km per week)" value={dist} onChangeText={(v) => setDist(clean(v))} keyboardType="decimal-pad" placeholder="No goal" style={{ fontFamily: fonts.mono }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Minutes" value={mins} onChangeText={(v) => setMins(clean(v))} keyboardType="number-pad" placeholder="No goal" style={{ fontFamily: fonts.mono }} /></View>
        <View style={{ flex: 1 }}><Field label="Sessions" value={sess} onChangeText={(v) => setSess(clean(v))} keyboardType="number-pad" placeholder="No goal" style={{ fontFamily: fonts.mono }} /></View>
      </View>
      <ErrorBanner message={error} />
      <Button title="Save goals" loading={saving} onPress={() => void save()} />
      <Button title="Cancel" variant="ghost" onPress={onClose} />
    </Sheet>
  );
};

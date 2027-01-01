import React, { useState } from 'react';
import { View } from 'react-native';
import type { BodyMeasurement } from '@shared/types/repwise';
import { fromLen, fromW, lUnit, toW, wUnit } from '@shared/utils/units';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Button, Field, Row, Sheet, Text, success } from '@/components/ui';

const TAPE = [['waistCm', 'Waist'], ['chestCm', 'Chest'], ['armCm', 'Arm'], ['thighCm', 'Thigh']] as const;
const EMPTY = { waistCm: '', chestCm: '', armCm: '', thighCm: '' };
const num = (s: string) => Number(s.trim().replace(',', '.'));

/** Log body weight and, optionally, tape measurements. */
export const MeasurementSheet: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const { user, setMeasurements, refreshUserData, notify } = useApp();
  const [weight, setWeight] = useState(String(toW(user?.profile.weightKg ?? 75)));
  const [tape, setTape] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => { setError(null); onClose(); };
  const save = async () => {
    const w = fromW(num(weight));
    if (!weight.trim() || !Number.isFinite(w) || w <= 0) { setError(`Enter a valid body weight in ${wUnit()}.`); return; }
    setSaving(true);
    setError(null);
    try {
      const body = { weightKg: w, ...Object.fromEntries(TAPE.filter(([k]) => tape[k].trim()).map(([k]) => [k, fromLen(num(tape[k]))])) };
      const res = await api<{ measurements: BodyMeasurement[] }>('/api/progress/measurement', { method: 'POST', body });
      setMeasurements(res.measurements);
      setTape(EMPTY);
      success();
      notify('Body measurement logged.', 'success');
      close();
      void refreshUserData();
    } catch (err) {
      setError(errorMessage(err, 'Failed to log measurement.'));
    } finally {
      setSaving(false);
    }
  };
  const field = ([k, label]: (typeof TAPE)[number]) => <View key={k} style={{ flex: 1 }}><Field label={`${label} (${lUnit()})`} value={tape[k]} onChangeText={(v) => setTape((x) => ({ ...x, [k]: v }))} keyboardType="decimal-pad" /></View>;
  return (
    <Sheet visible={visible} onClose={close} title="Log body measurements">
      <Field label={`Body weight (${wUnit()}) *`} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" />
      <Row style={{ gap: 10, alignItems: 'flex-start' }}>{TAPE.slice(0, 2).map(field)}</Row>
      <Row style={{ gap: 10, alignItems: 'flex-start' }}>{TAPE.slice(2).map(field)}</Row>
      {error ? <Text v="small" tone="danger">{error}</Text> : null}
      <Button title="Save" onPress={save} loading={saving} />
    </Sheet>
  );
};

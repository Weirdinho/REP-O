/** Daily water tracker (Pro; rendered inside the already-gated nutrition screen). Follows the selected date. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { fonts } from '@/theme';
import { useApp } from '@/state/AppContext';
import { useProLock } from '@/components/nutritionLocked';
import { Button, Card, ErrorBanner, Field, ProgressBar, Sheet, Text, success } from '@/components/ui';

type Water = { date: string; ml: number; goalMl: number };

export const WaterCard: React.FC<{ date: string }> = ({ date }) => {
  const lock = useProLock();
  const { notify } = useApp();
  const [water, setWater] = useState<Water | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState('');
  const req = useRef(0);

  const load = useCallback(async () => {
    const id = ++req.current;
    try {
      const r = await api<Water>(`/api/nutrition/water?date=${date}`);
      if (id !== req.current) return;
      setWater(r);
      setError(null);
    } catch (err) {
      if (id !== req.current || lock(err)) return;
      setError(errorMessage(err, 'Could not load water.'));
    }
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setWater(null);
    setError(null);
    void load();
  }, [load]);

  const change = async (deltaMl: number) => {
    if (busy) return;
    setBusy(true);
    const id = ++req.current;
    try {
      const r = await api<Water>('/api/nutrition/water', { method: 'PUT', body: { date, deltaMl } });
      if (id === req.current) { setWater(r); setError(null); }
      if (deltaMl > 0) success();
    } catch (err) {
      if (!lock(err)) notify(errorMessage(err, 'Could not update water.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const addCustom = async () => {
    const n = Math.round(Number(amount.replace(',', '.')));
    if (!Number.isFinite(n) || n <= 0 || n > 5000) {
      notify('Enter an amount between 1 and 5000 ml.', 'error');
      return;
    }
    setCustom(false);
    setAmount('');
    await change(n);
  };

  const pct = water && water.goalMl > 0 ? Math.min(1, water.ml / water.goalMl) : 0;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text v="heading">Water</Text>
        {water ? (
          <Text style={{ fontFamily: fonts.mono, fontSize: 15 }}>
            {water.ml.toLocaleString()} <Text v="small" tone="muted">/ {water.goalMl.toLocaleString()} ml</Text>
          </Text>
        ) : null}
      </View>
      {error && !water ? (
        <ErrorBanner message={error} onRetry={() => void load()} />
      ) : !water ? (
        <Text v="small" tone="muted">Loading…</Text>
      ) : (
        <>
          <ProgressBar value={pct} />
          <Text v="caption" tone="muted">
            {water.ml >= water.goalMl ? 'Daily goal reached.' : `${(water.goalMl - water.ml).toLocaleString()} ml to go`}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button title="+250 ml" small variant="secondary" disabled={busy} onPress={() => void change(250)} style={{ minHeight: 44 }} />
            <Button title="+500 ml" small variant="secondary" disabled={busy} onPress={() => void change(500)} style={{ minHeight: 44 }} />
            <Button title="Custom" small variant="secondary" disabled={busy} onPress={() => setCustom(true)} style={{ minHeight: 44 }} />
            <Button title="−250 ml" small variant="ghost" disabled={busy || water.ml <= 0} onPress={() => void change(-250)} style={{ minHeight: 44 }} />
          </View>
        </>
      )}
      <Sheet visible={custom} onClose={() => setCustom(false)} title="Add water">
        <Field label="Amount (ml)" value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="e.g. 330" autoFocus />
        <Button title="Add" onPress={() => void addCustom()} />
      </Sheet>
    </Card>
  );
};

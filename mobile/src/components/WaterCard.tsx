/** Daily water tracker (free). Follows the selected date. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TappedAmount } from '@shared/utils/amount';
import { lastAnswer } from '@shared/utils/answers';
import { View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { fonts } from '@/theme';
import { useApp } from '@/state/AppContext';
import { useProLock } from '@/components/nutritionLocked';
import { Button, Card, ErrorBanner, Field, ProgressBar, Sheet, Skeleton, Text, success } from '@/components/ui';

type Water = { date: string; ml: number; goalMl: number };

export const WaterCard: React.FC<{ date: string }> = ({ date }) => {
  const lock = useProLock();
  const { notify } = useApp();
  const [water, setWater] = useState<Water | null>(() => lastAnswer(`/api/nutrition/water?date=${date}`));
  const [error, setError] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState('');
  const req = useRef(0);

  // Every tap shows at once and is sent in the background; a failure takes it back and offers to try again.
  const tapped = useRef<{ date: string; a: TappedAmount } | null>(null);
  const meter = useCallback((start: { ml: number; goalMl: number }) => {
    if (tapped.current?.date !== date) {
      tapped.current = { date, a: new TappedAmount(start, {
        send: (deltaMl) => api<Water>('/api/nutrition/water', { method: 'PUT', body: { date, deltaMl } }),
        show: (l) => { if (tapped.current?.date === date) setWater({ date, ...l }); },
        failed: (err, lost) => { if (!lock(err)) notify(errorMessage(err, 'Could not update water.'), 'error', { label: 'Try again', run: () => tapped.current?.a.add(lost) }); },
      }) };
    }
    return tapped.current.a;
  }, [date, notify]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    const id = ++req.current;
    try {
      const r = await api<Water>(`/api/nutrition/water?date=${date}`);
      if (id !== req.current) return;
      meter(r).learn(r);
      setError(null);
    } catch (err) {
      if (id !== req.current || lock(err)) return;
      setError(errorMessage(err, 'Could not load water.'));
    }
  }, [date, meter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setWater(lastAnswer(`/api/nutrition/water?date=${date}`));
    setError(null);
    void load();
  }, [load, date]);


  const change = (deltaMl: number) => { if (!water) return; if (deltaMl > 0) success(); meter(water).add(deltaMl); };

  const addCustom = () => {
    const n = Math.round(Number(amount.replace(',', '.')));
    if (!Number.isFinite(n) || n <= 0 || n > 5000) {
      notify('Enter an amount between 1 and 5000 ml.', 'error');
      return;
    }
    setCustom(false);
    setAmount('');
    change(n);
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
        <View accessible accessibilityLabel="Loading water" style={{ gap: 12 }}><Skeleton height={8} /><Skeleton width="40%" /><Skeleton height={44} /></View>
      ) : (
        <>
          <ProgressBar value={pct} />
          <Text v="caption" tone="muted">
            {water.ml >= water.goalMl ? 'Daily goal reached.' : `${(water.goalMl - water.ml).toLocaleString()} ml to go`}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button title="+250 ml" small variant="secondary" onPress={() => change(250)} style={{ minHeight: 44 }} />
            <Button title="+500 ml" small variant="secondary" onPress={() => change(500)} style={{ minHeight: 44 }} />
            <Button title="Custom" small variant="secondary" onPress={() => setCustom(true)} style={{ minHeight: 44 }} />
            <Button title="−250 ml" small variant="ghost" disabled={water.ml <= 0} onPress={() => change(-250)} style={{ minHeight: 44 }} />
          </View>
        </>
      )}
      <Sheet visible={custom} onClose={() => setCustom(false)} title="Add water">
        <Field label="Amount (ml)" value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="e.g. 330" autoFocus />
        <Button title="Add" onPress={addCustom} />
      </Sheet>
    </Card>
  );
};

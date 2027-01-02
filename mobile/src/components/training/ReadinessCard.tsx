/** Readiness: Home card, check-in sheet and the shared result view (used on Home and /training/readiness). */
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { loadPref, savePref } from '@/lib/storage';
import { radius, useTheme } from '@/theme';
import { Badge, Button, Card, ChipRow, Chip, Field, Icon, Sheet, Text, success } from '@/components/ui';
import { RECOVERY_MUSCLES } from '@shared/utils/recoveryEngine';
import { FATIGUE_LABEL, GUIDANCE_LABEL, SORENESS_LABEL, STATUS_LABEL } from './labels';
import { useLoad } from './hooks';
import type { CheckInPayload, ReadinessData, SavedCheckIn } from './types';

export const useReadiness = () => useLoad<ReadinessData>('/api/recovery/readiness');

const prefKey = (date: string) => `checkin_${date}`;

export const ReadinessResult: React.FC<{ r: ReadinessData; max?: number }> = ({ r, max }) => {
  const t = useTheme();
  if (r.status === 'insufficient_data') {
    return <Text v="small" tone="muted">Not enough data yet. Check in below, or log a few sessions, and guidance will appear here.</Text>;
  }
  const reasons = max ? r.reasons.slice(0, max) : r.reasons;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Text v="heading" style={{ flexShrink: 1 }}>{GUIDANCE_LABEL[r.guidance]}</Text>
        <Badge label={STATUS_LABEL[r.status]} tone={r.status === 'ready' ? 'accent' : r.status === 'rest_suggested' ? 'danger' : 'muted'} />
      </View>
      {reasons.map((x, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: t.muted, marginTop: 8 }} />
          <Text v="small" tone="soft" style={{ flex: 1 }}>{x}</Text>
        </View>
      ))}
    </View>
  );
};

const levels = [0, 1, 2, 3] as const;

export const CheckInSheet: React.FC<{ visible: boolean; date: string | null; onClose: () => void; onSaved: (r: ReadinessData) => void }> = ({ visible, date, onClose, onSaved }) => {
  const t = useTheme();
  const [fatigue, setFatigue] = useState<number | null>(null);
  const [soreness, setSoreness] = useState<Record<string, number>>({});
  const [sleep, setSleep] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Re-open with today's saved answers so the check-in can be edited.
  useEffect(() => {
    if (!visible) return;
    setError(null);
    setFatigue(null); setSoreness({}); setSleep('');
    if (!date) return;
    let live = true;
    const local = () => loadPref(prefKey(date)).then((raw) => { try { return raw ? (JSON.parse(raw) as SavedCheckIn) : null; } catch { return null; } });
    // The server's copy first, so answers given on another device show up; the phone's own copy when offline.
    api<{ checkIn?: SavedCheckIn | null }>(`/api/recovery/readiness?date=${date}`).then((r) => r.checkIn ?? null, local).then((p) => {
      if (!live || !p) return;
      try {
        setFatigue(typeof p.fatigue === 'number' ? p.fatigue : null);
        setSoreness(p.soreness ?? {});
        setSleep(typeof p.sleepHours === 'number' ? String(p.sleepHours) : '');
      } catch { /* ignore a corrupt saved draft */ }
    });
    return () => { live = false; };
  }, [visible, date]);

  const save = async () => {
    if (fatigue === null) { setError('Choose how fatigued you feel (1 to 5).'); return; }
    let sleepHours: number | undefined;
    if (sleep.trim()) {
      sleepHours = Number(sleep.replace(',', '.'));
      if (!Number.isFinite(sleepHours) || sleepHours < 0 || sleepHours > 24) { setError('Sleep hours must be between 0 and 24.'); return; }
    }
    const payload: CheckInPayload = { soreness, fatigue, ...(sleepHours !== undefined ? { sleepHours } : {}) };
    setSaving(true); setError(null);
    try {
      const res = await api<{ readiness: ReadinessData }>('/api/recovery/checkin', { method: 'POST', body: { ...payload, ...(date ? { date } : {}) } });
      if (date) void savePref(prefKey(date), JSON.stringify(payload));
      success();
      onSaved(res.readiness);
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Could not save your check-in.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="How are you feeling today?">
      <Text v="small" tone="muted">One check-in per day; saving again updates today's answers. Your own ratings only.</Text>
      <Text v="label" tone="muted">Fatigue</Text>
      <ChipRow wrap>
        {[1, 2, 3, 4, 5].map((n) => (
          <Chip key={n} label={`${n} · ${FATIGUE_LABEL[n]}`} selected={fatigue === n} onPress={() => setFatigue(n)} />
        ))}
      </ChipRow>
      <Text v="label" tone="muted">Soreness (leave blank if not sure)</Text>
      {RECOVERY_MUSCLES.map((m) => (
        <View key={m} style={{ gap: 6 }}>
          <Text v="bodyStrong">{m}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {levels.map((lv) => {
              const on = soreness[m] === lv;
              return (
                <Pressable
                  key={lv}
                  onPress={() => setSoreness((s) => { const n = { ...s }; if (n[m] === lv) delete n[m]; else n[m] = lv; return n; })}
                  accessibilityRole="button"
                  accessibilityLabel={`${m} soreness: ${SORENESS_LABEL[lv]}`}
                  accessibilityState={{ selected: on }}
                  style={{ flex: 1, minHeight: 40, borderCurve: 'continuous', borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accent : t.surfaceAlt }}
                >
                  <Text v="caption" style={{ color: on ? t.onAccent : t.soft }} numberOfLines={1} adjustsFontSizeToFit>{SORENESS_LABEL[lv]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <Field label="Sleep last night (hours, optional)" value={sleep} onChangeText={setSleep} keyboardType="decimal-pad" placeholder="e.g. 7.5" />
      {error ? <Text v="small" tone="danger" accessibilityRole="alert">{error}</Text> : null}
      <Button title="Save check-in" onPress={save} loading={saving} />
    </Sheet>
  );
};

/** Compact Home card. */
export const ReadinessCard: React.FC = () => {
  const t = useTheme();
  const { data, error, loading, reload, setData } = useReadiness();
  const [open, setOpen] = useState(false);
  const checkedIn = !!data?.basis.hasCheckIn;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="pulse-outline" size={18} color={t.accentText} />
        <Text v="heading" style={{ flex: 1 }}>How are you feeling today?</Text>
        {data ? (
          <Pressable onPress={() => router.push('/training/recovery')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Open recovery">
            <Text v="caption" tone="accent">Details</Text>
          </Pressable>
        ) : null}
      </View>
      {loading && !data ? <Text v="small" tone="muted">Loading readiness…</Text> : null}
      {error && !data ? (
        <View style={{ gap: 6 }}>
          <Text v="small" tone="muted">{error}</Text>
          <Button title="Retry" variant="ghost" small onPress={() => reload()} />
        </View>
      ) : null}
      {data ? (
        <>
          <ReadinessResult r={data} max={2} />
          <Text v="small" tone="muted">{data.disclaimer}</Text>
        </>
      ) : null}
      {data || (!loading && !error) ? (
        <Button
          title={checkedIn ? "Edit today's check-in" : 'Check in'}
          icon="create-outline"
          variant={checkedIn ? 'secondary' : 'primary'}
          small
          onPress={() => setOpen(true)}
        />
      ) : null}
      <CheckInSheet visible={open} date={data?.date ?? null} onClose={() => setOpen(false)} onSaved={setData} />
    </Card>
  );
};

import React, { useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { router } from 'expo-router';
import type { User } from '@shared/types/repwise';
import { DEFAULT_REST_CHOICES, normalizeWorkoutPrefs, type WorkoutPrefs } from '@shared/utils/preferences';
import { formatClock } from '@shared/utils/circuitLogic';
import { UnitChoice } from '@/components/UnitFields';
import { Card, Chip, ChipRow, Header, Screen, Segmented, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp, type ThemeChoice } from '@/state/AppContext';
import { useTheme } from '@/theme';

/** Units, rest defaults and appearance. Every change is saved at once. */
export default function PreferencesScreen() {
  const { user, setUser, notify, themeChoice, setThemeChoice } = useApp();
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const w = normalizeWorkoutPrefs(user?.profile.workoutPrefs);
  const save = async (workoutPrefs: Partial<WorkoutPrefs>) => {
    setBusy(true);
    try { setUser((await api<{ user: User }>('/api/profile', { method: 'PUT', body: { workoutPrefs } })).user); } catch (e) { notify(errorMessage(e, 'Could not save this. Try again.'), 'error'); } finally { setBusy(false); }
  };
  const choices = [...new Set([...DEFAULT_REST_CHOICES, ...(w.defaultRestSec ? [w.defaultRestSec] : [])])].sort((a, b) => a - b);
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Preferences" onBack={() => router.back()} />
      <Card>
        <Text v="heading">Units</Text>
        <UnitChoice />
        <Text v="small" tone="muted">Also sets your plates and the steps between suggestions.</Text>
      </Card>
      <Card>
        <Text v="heading">Workouts</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
          <View style={{ flex: 1 }}><Text v="bodyStrong">Start rest automatically</Text><Text v="small" tone="muted">The timer starts when you tick a set</Text></View>
          <Switch value={w.autoRest} disabled={busy} onValueChange={(autoRest) => void save({ autoRest })} accessibilityLabel="Start rest automatically" trackColor={{ false: t.border, true: t.accent }} thumbColor={Platform.OS === 'android' ? (w.autoRest ? t.onAccent : t.muted) : undefined} />
        </View>
        <Text v="bodyStrong">Default rest</Text>
        <ChipRow wrap>
          <Chip label="What the plan says" selected={w.defaultRestSec === null} onPress={() => void save({ defaultRestSec: null })} />
          {choices.map((s) => <Chip key={s} label={formatClock(s)} selected={w.defaultRestSec === s} onPress={() => void save({ defaultRestSec: s })} />)}
        </ChipRow>
        <Text v="small" tone="muted">Rest you set on a single exercise is always kept.</Text>
      </Card>
      <Card>
        <Text v="heading">Appearance</Text>
        <Segmented options={[{ value: 'system', label: 'Match phone' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} value={themeChoice} onChange={(v) => setThemeChoice(v as ThemeChoice)} />
      </Card>
    </Screen>
  );
}

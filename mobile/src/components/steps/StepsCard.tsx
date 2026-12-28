import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { radius, useTheme } from '@/theme';
import { Text, tap } from '@/components/ui';
import { StepRing } from './StepRing';
import { useSteps } from './useSteps';

/** Compact Home card. Shows today's ring when connected and a calm invitation when not. Hidden where there is no health store. */
export const StepsCard: React.FC = () => {
  const t = useTheme();
  const s = useSteps();
  if (s.view === 'unsupported' || s.view === 'loading') return null;
  const connected = s.view === 'ready';
  const left = s.summary.remaining;
  return (
    <Pressable onPress={() => { tap(); router.push('/steps'); }} accessibilityRole="button" accessibilityLabel={connected ? `Steps. ${s.summary.today.steps ?? 0} of ${s.goal} today. Open details` : 'Steps. Connect your health data'} style={{ backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: radius.lg, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      {connected ? <StepRing steps={s.summary.today.steps} goal={s.goal} size={84} /> : <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: t.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="footsteps-outline" size={26} color={t.accentText} /></View>}
      <View style={{ flex: 1, gap: 2 }}>
        <Text v="bodyStrong">Steps</Text>
        {connected ? (
          <Text v="small" tone="muted">{s.summary.today.steps === null ? 'No count for today yet.' : left === 0 ? 'Daily goal reached.' : `${left.toLocaleString('en-US')} to go today.`}{s.summary.avg7 ? ` 7-day average ${s.summary.avg7.toLocaleString('en-US')}.` : ''}</Text>
        ) : s.view === 'revoked' ? (
          <Text v="small" tone="muted">Step access is turned off. Tap to reconnect.</Text>
        ) : s.view === 'off' ? (
          <Text v="small" tone="muted">Optional: connect {s.platformLabel} to track steps and unlock step challenges.</Text>
        ) : (
          <Text v="small" tone="muted">Step tracking is not available on this device.</Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={18} color={t.muted} />
    </Pressable>
  );
};

import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { radius, useTheme, fonts } from '@/theme';
import { Avatar, Button, Text, success } from '@/components/ui';
import type { ChallengeMetric } from '@shared/types/engagement';

/** YYYY-MM-DD → local Date (no timezone shift). */
export function parseDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export const fmtDay = (s: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => parseDay(s).toLocaleDateString(undefined, opts);
export const fmtRange = (a: string, b: string) => `${fmtDay(a)} – ${fmtDay(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
export const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayLocal = (): string => ymd(new Date());
export const addDaysYmd = (s: string, n: number): string => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
/** True for a real calendar date written YYYY-MM-DD. */
export const isRealDay = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && ymd(parseDay(s)) === s;
export const num = (n: number, digits = 1): string => (Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: digits }) : '0');

export const METRICS: Array<{ id: ChallengeMetric; label: string; unit: string; max: number }> = [
  { id: 'workouts', label: 'Qualifying workouts', unit: 'workouts', max: 200 },
  { id: 'active_days', label: 'Active days', unit: 'days', max: 92 },
  { id: 'streak_days', label: 'Longest active streak', unit: 'days', max: 92 },
  { id: 'weeks_with_4_days', label: 'Weeks with 4+ active days', unit: 'weeks', max: 13 },
  { id: 'cardio_sessions', label: 'Verified cardio sessions', unit: 'sessions', max: 200 },
  { id: 'cardio_distance_km', label: 'Cardio distance', unit: 'km', max: 2000 },
  { id: 'cardio_minutes', label: 'Cardio minutes', unit: 'min', max: 20000 },
  { id: 'total_reps', label: 'Total reps', unit: 'reps', max: 50000 },
  { id: 'muscle_sets', label: 'Sets for one muscle group', unit: 'sets', max: 1000 },
];
export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Full Body'];
export const CATEGORY_LABEL: Record<string, string> = { workouts: 'Workouts', consistency: 'Consistency', cardio: 'Cardio', strength: 'Strength', muscle: 'Muscle', nutrition: 'Nutrition', volume: 'Volume', special: 'Special' };
export const DIFFICULTY_LABEL = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' } as const;
export const PERIOD_LABEL = { day: 'Daily', week: 'Weekly', month: 'Monthly', event: 'Special event', custom: 'Custom' } as const;
/** "3 days left", "Last day", "Starts in 5 days", "Ended". */
export function timeLeftLabel(c: { status: string; daysLeft?: number | null; startDate: string }): string {
  if (c.status === 'ended') return 'Ended';
  if (c.status === 'upcoming') {
    const n = Math.max(1, Math.round((parseDay(c.startDate).getTime() - parseDay(todayLocal()).getTime()) / 86_400_000));
    return n === 1 ? 'Starts tomorrow' : `Starts in ${n} days`;
  }
  const d = c.daysLeft ?? 0;
  return d <= 1 ? 'Last day' : `${d} days left`;
}

export const SHARED_NOTE =
  'If you join, other people on the leaderboard can see your display name, your handle if you set one, your avatar if you choose to show it, and your points. Your workouts, weights, cardio and body data are never shared. You are invisible until you join and can leave at any time.';

/** Avatar that shows the picture only when a URL exists (and loads), otherwise initials. */
export const UserAvatar: React.FC<{ name: string; url?: string; avatarId?: string; size?: number }> = ({ name, url, avatarId, size = 36 }) => {
  const t = useTheme();
  if (avatarId) return <Avatar name={name} avatarId={avatarId} seed={name} size={size} />;
  const [broken, setBroken] = useState(false);
  if (url && !broken)
    return <Image source={{ uri: url }} accessibilityIgnoresInvertColors onError={() => setBroken(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.surfaceAlt }} />;
  return <Avatar name={name} size={size} />;
};

export const InfoNote: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderCurve: 'continuous', borderRadius: radius.md, borderWidth: 1, borderColor: t.border }}>
      <Ionicons name="information-circle-outline" size={18} color={t.muted} style={{ marginTop: 1 }} />
      <Text v="small" tone="muted" style={{ flex: 1 }}>{children}</Text>
    </View>
  );
};

export const CountNote: React.FC = () => (
  <InfoNote>
    How progress is counted: only qualifying workouts (at least 5 minutes and 3 working sets) and cardio recorded with the timer or GPS count. Manual cardio entries do not count, and activity from before you joined does not count.
  </InfoNote>
);

/** Invite code in selectable text with a copy button (expo-clipboard). */
export const CopyCode: React.FC<{ code: string }> = ({ code }) => {
  const t = useTheme();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(code);
      setState('copied');
      success();
    } catch {
      setState('failed');
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ borderCurve: 'continuous', borderRadius: radius.md, borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceAlt, paddingHorizontal: 14, paddingVertical: 10 }}>
          <Text selectable accessibilityLabel={`Invite code ${code.split('').join(' ')}`} style={{ fontFamily: fonts.mono, fontSize: 20, letterSpacing: 3 }}>{code}</Text>
        </View>
        <Button title={state === 'copied' ? 'Copied' : 'Copy code'} icon={state === 'copied' ? 'checkmark' : 'copy-outline'} variant="secondary" small onPress={copy} />
      </View>
      {state === 'failed' ? <Text v="small" tone="danger">Could not copy. Press and hold the code to select it.</Text> : null}
    </View>
  );
};

/** Hook for the screens/tabs: lets pull-to-refresh on the parent trigger the active tab's loader. */
export type RefreshRef = React.MutableRefObject<(() => Promise<void>) | null>;

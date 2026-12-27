/** Manual cardio entry: log a session that was already done. */
import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { CARDIO_ACTIVITIES, type CardioActivity, type CardioSession, type CardioSummary } from '@shared/types/cardio';
import { isActivity } from '@shared/utils/cardioMath';
import { buildCardioPayload, emptyDetails, parseLocalDateTime, toHm, toYmd, type DetailValues } from '@shared/utils/cardioForm';
import { announceBadges } from '@shared/utils/badgeToast';
import type { BadgeUnlock } from '@shared/types/engagement';
import { Button, Chip, ChipRow, ErrorBanner, Field, Header, Icon, Screen, Text, success } from '@/components/ui';
import { SessionForm } from '@/components/cardio/SessionForm';
import { SavedCard } from '@/components/cardio/SavedCard';
import { bumpCardioVersion } from '@/components/cardio/store';
import { fonts, useTheme } from '@/theme';

const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };

export default function ManualCardioScreen() {
  const t = useTheme();
  const { notify } = useApp();
  const params = useLocalSearchParams<{ activity?: string }>();
  const [activity, setActivity] = useState<CardioActivity>(isActivity(params.activity) ? params.activity : 'running');
  const [dateText, setDateText] = useState(() => toYmd(new Date()));
  const [timeText, setTimeText] = useState(() => toHm(new Date()));
  const [values, setValues] = useState<DetailValues>(emptyDetails);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<CardioSession | null>(null);

  const leave = () => router.dismissTo('/cardio');

  if (saved) {
    return (
      <Screen edges={['top', 'bottom']}>
        <SavedCard session={saved} onDone={leave} onAnother={() => router.dismissTo({ pathname: '/cardio', params: { start: String(Date.now()) } })} />
      </Screen>
    );
  }

  const submit = async () => {
    if (saving) return;
    setError(null);
    const when = parseLocalDateTime(dateText, timeText);
    if ('error' in when) { setError(when.error); return; }
    let timezone: string | undefined;
    try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { timezone = undefined; }
    const built = buildCardioPayload({ activity, method: 'manual', startedAt: when.date, values, timezone });
    if ('error' in built) { setError(built.error); return; }
    setSaving(true);
    try {
      const res = await api<{ session: CardioSession; newBadges: BadgeUnlock[]; summary: CardioSummary }>('/api/cardio', { method: 'POST', body: built.payload });
      bumpCardioVersion();
      success();
      announceBadges(notify, res.newBadges);
      setSaved(res.session);
    } catch (err) {
      setError(errorMessage(err, 'Could not save this session.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen keyboard contentStyle={{ gap: 16, paddingBottom: 48 }}>
      <Header title="Manual entry" subtitle="Log a session you already did" onBack={() => router.back()} />
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Icon name="information-circle-outline" size={18} color={t.muted} />
        <Text v="small" tone="muted" style={{ flex: 1 }}>
          Manual sessions count toward your weekly totals and goals, but not toward challenges or leaderboards, because REPWISE cannot verify them.
        </Text>
      </View>

      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">Activity</Text>
        <ChipRow wrap>
          {CARDIO_ACTIVITIES.map((a) => <Chip key={a.id} label={a.label} selected={activity === a.id} onPress={() => setActivity(a.id)} />)}
        </ChipRow>
      </View>

      <View style={{ gap: 6 }}>
        <Text v="caption" tone="soft">Started</Text>
        <ChipRow wrap>
          {([['Today', 0], ['Yesterday', 1], ['2 days ago', 2]] as const).map(([label, n]) => (
            <Chip key={label} label={label} selected={dateText === toYmd(daysAgo(n))} onPress={() => setDateText(toYmd(daysAgo(n)))} />
          ))}
        </ChipRow>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 3 }}>
            <Field value={dateText} onChangeText={(v) => setDateText(v.replace(/[^0-9-]/g, '').slice(0, 10))} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" accessibilityLabel="Start date, year-month-day" style={{ fontFamily: fonts.mono }} />
          </View>
          <View style={{ flex: 2 }}>
            <Field value={timeText} onChangeText={(v) => setTimeText(v.replace(/[^0-9:]/g, '').slice(0, 5))} placeholder="HH:MM" keyboardType="numbers-and-punctuation" accessibilityLabel="Start time, 24 hour" style={{ fontFamily: fonts.mono }} />
          </View>
        </View>
        <Text v="small" tone="muted">Today or earlier (up to a year back), in your local time.</Text>
      </View>

      <SessionForm activity={activity} values={values} onChange={(p) => setValues((v) => ({ ...v, ...p }))} />
      <ErrorBanner message={error} />
      <Button title="Save session" loading={saving} onPress={() => void submit()} />
      <Button title="Cancel" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

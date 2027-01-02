import React, { useCallback, useEffect, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Avatar, IconButton, Screen, SkeletonCard, Text } from '@/components/ui';
import { BellButton } from '@/components/notifications/BellButton';
import { HomeLevelCard } from '@/components/community/HomeLevelCard';
import { ReadinessCard } from '@/components/training/ReadinessCard';
import { TodayHero } from '@/components/training/TodayHero';
import { NextTargetsCard } from '@/components/training/NextTargetsCard';
import { ResumeWorkoutCard } from '@/components/ResumeWorkoutCard';
import { CustomizeSheet } from '@/components/home/CustomizeSheet';
import { CoachWidget, DrillsWidget, NutritionWidget, RecentWidget, RecordsWidget, ScheduleWidget, WaterWidget, WeekWidget } from '@/components/home/widgets';
import { DEFAULT_LAYOUT, visibleWidgets, type DashboardLayout, type DashboardWidgetId } from '@shared/utils/dashboard';
import type { TodayResponse } from '@shared/types/today';

/** Cards that only need the /today response; the others load their own data. */
const FROM_TODAY: DashboardWidgetId[] = ['week', 'coach', 'nutrition', 'water', 'schedule', 'records'];

export default function HomeScreen() {
  const { user, plans, sessions, personalRecords, refreshUserData, notify, freshness } = useApp();
  // Said in the greeting line, so nothing moves: at once when the server does not answer, after a moment when it is only slow.
  const [slow, setSlow] = useState(false);
  useEffect(() => { setSlow(false); if (freshness !== 'updating') return; const id = setTimeout(() => setSlow(true), 2500); return () => clearTimeout(id); }, [freshness]);
  const age = freshness === 'offline' ? ' · from your last visit' : slow ? ' · updating' : '';
  const [today, setToday] = useState<TodayResponse | null>(() => lastAnswer('/api/today'));
  const [layout, setLayout] = useState<DashboardLayout | null>(() => lastAnswer<TodayResponse>('/api/today')?.layout ?? null);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  const [customize, setCustomize] = useState(false);

  // The server decides what to do today and sends the facts the cards below show. Refreshed whenever Home is opened.
  useFocusEffect(useCallback(() => {
    let live = true;
    setError(false);
    api<TodayResponse>('/api/today').then((r) => { if (live) { setToday(r); setLayout(r.layout); } }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [tick, sessions.length, plans.length])); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = { workouts: sessions.length, minutes: sessions.reduce((a, s) => a + s.durationSec, 0) / 60 };
  const widget = (id: DashboardWidgetId): React.ReactNode => {
    if (!today && FROM_TODAY.includes(id)) return error ? null : <SkeletonCard lines={id === 'week' ? 4 : 2} />;
    switch (id) {
      case 'week': return <WeekWidget today={today!} totals={totals} />;
      case 'coach': return <CoachWidget today={today!} />;
      case 'nutrition': return <NutritionWidget today={today!} />;
      case 'water': return <WaterWidget today={today!} />;
      case 'schedule': return <ScheduleWidget today={today!} />;
      case 'records': return <RecordsWidget today={today!} best={personalRecords} />;
      case 'recovery': return <ReadinessCard />;
      case 'targets': return <NextTargetsCard />;
      case 'recent': return <RecentWidget sessions={sessions} />;
      case 'level': return <HomeLevelCard />;
      case 'drills': return <DrillsWidget />;
    }
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <Screen onRefresh={async () => { await refreshUserData(); setTick((v) => v + 1); }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar name={user?.name ?? 'Athlete'} avatarId={user?.profile.avatarId} seed={user?.id ?? ''} size={48} />
          <View style={{ flex: 1 }}>
            <Text v="small" tone="muted">{greeting}{age}</Text>
            <Text v="title" numberOfLines={1}>{user?.name ?? 'Athlete'}</Text>
          </View>
          <IconButton name="options-outline" label="Customise Home" onPress={() => { if (layout) setCustomize(true); }} />
          <BellButton />
        </View>

        <ResumeWorkoutCard />
        <TodayHero today={today} error={error} onRetry={() => setTick((v) => v + 1)} />
        {visibleWidgets(layout ?? DEFAULT_LAYOUT).map((id) => <React.Fragment key={id}>{widget(id)}</React.Fragment>)}
      </Screen>
      {layout ? <CustomizeSheet visible={customize} layout={layout} onClose={() => setCustomize(false)} onSaved={(l) => { setLayout(l); notify('Home updated.', 'success'); }} /> : null}
    </>
  );
}

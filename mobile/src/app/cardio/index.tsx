/** Cardio home: in-progress session, start, weekly summary and goals, history, and Pro analytics. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import type { CardioSummary } from '@shared/types/cardio';
import { activityInfo } from '@shared/utils/cardioMath';
import { formatClock, movingSec, type ActiveCardio } from '@shared/utils/cardioClient';
import { useTheme } from '@/theme';
import { Button, Card, ErrorBanner, Header, Icon, Screen, Text, SkeletonCard } from '@/components/ui';
import { SummarySection } from '@/components/cardio/SummarySection';
import { GoalsSheet } from '@/components/cardio/GoalsSheet';
import { HistoryList } from '@/components/cardio/HistoryList';
import { AnalyticsSection } from '@/components/cardio/AnalyticsSection';
import { MobilityCard } from '@/components/cardio/MobilityCard';
import { StartSheet } from '@/components/cardio/StartSheet';
import { cardioVersion, loadActiveSession } from '@/components/cardio/store';

export default function CardioScreen() {
  const t = useTheme();
  const params = useLocalSearchParams<{ start?: string }>();
  const [summary, setSummary] = useState<CardioSummary | null>(() => lastAnswer('/api/cardio/summary'));
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [active, setActive] = useState<ActiveCardio | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [startOpen, setStartOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const loadedVersion = useRef(-1);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await api<CardioSummary>('/api/cardio/summary'));
      setSummaryError(null);
    } catch (e) {
      setSummaryError(errorMessage(e, 'Could not load your cardio summary.'));
    }
  }, []);

  // Reload when the screen regains focus after a save or delete elsewhere; always re-check for a session in progress.
  useFocusEffect(
    useCallback(() => {
      void loadActiveSession().then(setActive);
      if (loadedVersion.current !== cardioVersion()) {
        loadedVersion.current = cardioVersion();
        void loadSummary();
        setRefreshKey((k) => k + 1);
      }
    }, [loadSummary])
  );

  // "Log another" from the saved screen reopens the start sheet.
  useEffect(() => {
    if (params.start) setStartOpen(true);
  }, [params.start]);

  const refresh = useCallback(async () => {
    loadedVersion.current = cardioVersion();
    setRefreshKey((k) => k + 1);
    await loadSummary();
  }, [loadSummary]);

  return (
    <Screen onRefresh={refresh}>
      <Header title="Cardio & mobility" subtitle="Runs, rides, rows and stretching" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />

      {active ? (
        <Card style={{ borderColor: t.accent }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="timer-outline" size={24} color={t.accentText} />
            <View style={{ flex: 1 }}>
              <Text v="bodyStrong">{activityInfo(active.activity).label} session in progress</Text>
              <Text v="small" tone="muted">
                {active.pausedAtMs !== null ? 'Paused' : 'Running'} · {formatClock(movingSec(active, Date.now()))} moving
              </Text>
            </View>
          </View>
          <Button title="Resume session" icon="play" onPress={() => router.push('/cardio/session')} />
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Start session" icon="play" onPress={() => setStartOpen(true)} style={{ flex: 1 }} />
          <Button title="Log manually" icon="create-outline" variant="secondary" onPress={() => router.push('/cardio/manual')} style={{ flex: 1 }} />
        </View>
      )}

      {summaryError && !summary ? (
        <ErrorBanner message={summaryError} onRetry={() => void loadSummary()} />
      ) : !summary ? (
        <SkeletonCard lines={4} label="Loading your summary" />
      ) : (
        <SummarySection summary={summary} onEditGoals={() => setGoalsOpen(true)} />
      )}

      <MobilityCard />

      <HistoryList refreshKey={refreshKey} onChanged={() => void loadSummary()} onLogFirst={() => setStartOpen(true)} />
      <AnalyticsSection refreshKey={refreshKey} />
      <Text v="small" tone="muted">Calories are estimates unless you entered them. GPS tracking runs only while the app is open and saves only distance and elevation, never a route.</Text>

      <StartSheet visible={startOpen} onClose={() => setStartOpen(false)} />
      <GoalsSheet
        visible={goalsOpen}
        goals={summary?.goals ?? {}}
        onClose={() => setGoalsOpen(false)}
        onSaved={() => { setGoalsOpen(false); void loadSummary(); }}
      />
    </Screen>
  );
}

import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { radius, useTheme } from '@/theme';
import { Badge, Button, Card, ErrorBanner, Header, Icon, Loading, Screen, Sheet, Text } from '@/components/ui';
import { ActivityBarChart } from '@/components/Charts';
import { StepRing } from '@/components/steps/StepRing';
import { useSteps } from '@/components/steps/useSteps';

const n = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('en-US'));
const DOW = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const dowOf = (date: string) => DOW[new Date(`${date}T12:00:00`).getDay()];
const niceDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const GoalSheet: React.FC<{ visible: boolean; goal: number; busy: boolean; onClose: () => void; onSave: (g: number) => void }> = ({ visible, goal, busy, onClose, onSave }) => {
  const [value, setValue] = useState(goal);
  React.useEffect(() => { if (visible) setValue(goal); }, [visible, goal]);
  const step = (d: number) => setValue((v) => Math.max(1000, Math.min(50000, v + d)));
  return (
    <Sheet visible={visible} onClose={onClose} title="Daily step goal">
      <Text v="small" tone="muted">Pick something you can reach most days. Your goal drives the ring and the "meet your goal 7 days running" challenge. It never changes how much XP a day earns.</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <Button title="−500" variant="secondary" small onPress={() => step(-500)} />
        <Text v="title" accessibilityLiveRegion="polite">{n(value)}</Text>
        <Button title="+500" variant="secondary" small onPress={() => step(500)} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {[5000, 8000, 10000, 12000].map((g) => <Button key={g} title={n(g)} variant={value === g ? 'primary' : 'ghost'} small onPress={() => setValue(g)} />)}
      </View>
      <Button title="Save goal" loading={busy} onPress={() => { onSave(value); onClose(); }} />
    </Sheet>
  );
};

const Stat: React.FC<{ label: string; value: string; sub?: string }> = ({ label, value, sub }) => (
  <View style={{ flex: 1, minWidth: 130, gap: 2 }} accessible accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ''}`}>
    <Text v="caption" tone="muted">{label}</Text>
    <Text v="heading">{value}</Text>
    {sub ? <Text v="caption" tone="muted">{sub}</Text> : null}
  </View>
);

export default function StepsScreen() {
  const t = useTheme();
  const s = useSteps();
  const [goalOpen, setGoalOpen] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const confirmOff = () =>
    Alert.alert('Turn off step syncing?', `REPWISE will stop reading ${s.platformLabel} and delete the step data it stored. Your data in ${s.platformLabel} is not touched. Step challenges you joined will stop counting.`, [
      { text: 'Keep syncing', style: 'cancel' },
      { text: 'Turn off and delete', style: 'destructive', onPress: () => void s.disconnect() },
    ]);

  return (
    <Screen onRefresh={() => s.refresh(true)}>
      <Header title="Steps" subtitle={s.platformLabel || undefined} onBack={back} />
      <ErrorBanner message={s.error} onRetry={() => void s.refresh(true)} />

      {s.view === 'loading' ? <View style={{ height: 200 }}><Loading /></View> : null}

      {s.view === 'unsupported' ? <Card><Text v="body">Step tracking needs the REPWISE app on an iPhone or an Android phone.</Text></Card> : null}

      {s.view === 'unavailable' ? (
        <Card style={{ gap: 8 }}>
          <Text v="heading">{s.platformLabel || 'Health data'} is not available</Text>
          <Text v="small" tone="muted">This device does not offer {s.platformLabel || 'a health data store'}, or this build of REPWISE does not include it (for example Expo Go). Step tracking works in the installed REPWISE app on a supported phone. Manual step entry is not supported because it cannot be verified.</Text>
        </Card>
      ) : null}

      {s.view === 'update_required' ? (
        <Card style={{ gap: 8 }}>
          <Text v="heading">Update Health Connect</Text>
          <Text v="small" tone="muted">Health Connect on this phone needs an update from Google Play before REPWISE can read steps. Update it, then come back.</Text>
          <Button title="Check again" variant="secondary" onPress={() => void s.refresh(true)} />
        </Card>
      ) : null}

      {s.view === 'off' || s.view === 'revoked' ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Icon name="footsteps-outline" size={26} color={t.accentText} />
            <Text v="heading" style={{ flex: 1 }}>{s.view === 'revoked' ? 'Step access is turned off' : `Connect ${s.platformLabel}`}</Text>
          </View>
          <Text v="small">{s.view === 'revoked' ? `REPWISE can no longer read your steps from ${s.platformLabel}. Reconnect to keep your history, ring and step challenges up to date.` : `See today's steps, track a daily goal and join step challenges, using the step counts your phone already records.`}</Text>
          <View style={{ gap: 6, borderWidth: 1, borderColor: t.border, borderRadius: radius.md, padding: 12 }}>
            <Text v="bodyStrong" style={{ fontSize: 13 }}>What REPWISE reads and why</Text>
            <Text v="small" tone="muted">• Only your daily step totals, read-only. Nothing else in {s.platformLabel} is requested.</Text>
            <Text v="small" tone="muted">• Used to show your progress and to verify step challenges and rewards.</Text>
            <Text v="small" tone="muted">• Private to you. Steps are never shown to other people, on leaderboards or in friend challenges.</Text>
            <Text v="small" tone="muted">• Optional. Turn it off any time and your stored step data is deleted.</Text>
          </View>
          <Button title={s.view === 'revoked' ? 'Reconnect' : `Connect ${s.platformLabel}`} icon="link-outline" loading={s.busy} onPress={() => void s.connect()} />
          {s.view === 'revoked' ? <Button title={`Review access in ${s.platformLabel}`} variant="ghost" onPress={s.openManage} /> : null}
        </Card>
      ) : null}

      {s.view === 'ready' ? (
        <>
          {s.offline ? <Card alt><Text v="small">You are offline or REPWISE could not be reached. These numbers come straight from {s.platformLabel} and will upload when you are back online.</Text></Card> : null}
          {s.note ? <Card alt><Text v="bodyStrong" tone="accent">{s.note}</Text></Card> : null}

          <Card style={{ alignItems: 'center', gap: 12 }}>
            <StepRing steps={s.summary.today.steps} goal={s.goal} size={190} />
            <Text v="body" style={{ textAlign: 'center' }}>{s.summary.today.steps === null ? 'No count for today yet.' : s.summary.remaining === 0 ? 'You reached your goal today.' : `${n(s.summary.remaining)} steps to your goal`}</Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
              <Badge label={`From ${s.platformLabel}`} />
              {s.syncing ? <Text v="caption" tone="muted">Syncing…</Text> : null}
            </View>
            <Button title={`Goal: ${n(s.goal)} steps`} icon="create-outline" variant="ghost" small onPress={() => setGoalOpen(true)} />
          </Card>

          {s.noData ? (
            <Card alt style={{ gap: 4 }}>
              <Text v="bodyStrong">No steps found yet</Text>
              <Text v="small" tone="muted">{s.platformLabel} returned no steps. If you just connected, carry your phone for a while and pull to refresh. If you allowed access and still see nothing, check that step tracking is on and that REPWISE can read steps in {s.platformLabel}.</Text>
              <Button title={`Review access in ${s.platformLabel}`} variant="ghost" small onPress={s.openManage} />
            </Card>
          ) : null}

          <Card style={{ gap: 10 }}>
            <Text v="heading">Last 7 days</Text>
            <ActivityBarChart data={s.summary.week.map((d, i) => ({ label: i === 6 ? 'Today' : dowOf(d.date), value: d.steps ?? 0, highlight: d.met }))} height={120} />
            <Text v="caption" tone="muted">Days at or above your goal are highlighted. Days without data are left empty, never filled in.</Text>
          </Card>

          <Card style={{ gap: 12 }}>
            <Text v="heading">Averages and records</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <Stat label="7-day average" value={s.summary.avg7 === null ? 'Not enough data' : n(s.summary.avg7)} />
              <Stat label="30-day average" value={s.summary.avg30 === null ? 'Not enough data' : n(s.summary.avg30)} />
              <Stat label="Best day" value={s.summary.bestDay ? n(s.summary.bestDay.steps) : '—'} sub={s.summary.bestDay ? niceDate(s.summary.bestDay.date) : 'Records appear after 14 days of data'} />
              <Stat label="Best week" value={s.summary.bestWeek ? n(s.summary.bestWeek.steps) : '—'} sub={s.summary.bestWeek ? `from ${niceDate(s.summary.bestWeek.start)}` : 'Needs seven full days'} />
            </View>
          </Card>

          <Card style={{ gap: 8 }}>
            <Text v="heading">Challenges and rewards</Text>
            <Text v="small" tone="muted">Only steps counted by {s.platformLabel} after you connected earn XP, badges and challenge progress. Earlier days are shown here for your history. 5,000 steps in a day earns 10 XP, once per day, however often the data syncs.</Text>
            <Button title="See step challenges" variant="secondary" icon="trophy-outline" onPress={() => router.navigate({ pathname: '/community', params: { section: 'challenges' } })} />
          </Card>

          <Card style={{ gap: 8 }}>
            <Text v="heading">Connection</Text>
            <Text v="small" tone="muted">REPWISE reads daily step totals only, with your permission. Steps are private and never shown to others.</Text>
            <Button title={`Manage access in ${s.platformLabel}`} variant="ghost" onPress={s.openManage} />
            <Button title="Turn off step syncing" variant="danger" onPress={confirmOff} loading={s.busy} />
          </Card>
          <GoalSheet visible={goalOpen} goal={s.goal} busy={s.busy} onClose={() => setGoalOpen(false)} onSave={(g) => void s.setGoal(g)} />
        </>
      ) : null}
    </Screen>
  );
}

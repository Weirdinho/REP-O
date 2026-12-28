import React, { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Header, Screen, Segmented } from '@/components/ui';
import { BadgesTab } from '@/components/community/BadgesTab';
import { ChallengesTab } from '@/components/community/ChallengesTab';
import { LevelCard } from '@/components/community/LevelCard';
import { LeaderboardTab } from '@/components/community/LeaderboardTab';

type Section = 'challenges' | 'badges' | 'leaderboard';
const isSection = (s: unknown): s is Section => s === 'challenges' || s === 'badges' || s === 'leaderboard';

export default function CommunityScreen() {
  const params = useLocalSearchParams<{ section?: string; id?: string }>();
  const [section, setSection] = useState<Section>(isSection(params.section) ? params.section : 'challenges');
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const handled = useRef('');
  const [focusFriends, setFocusFriends] = useState(0);

  // Deep links: ?section=badges|leaderboard|challenges|leaderboard-settings and ?id=<challengeId>.
  useEffect(() => {
    const key = `${params.section ?? ''}|${params.id ?? ''}`;
    if (key === '|' || handled.current === key) return;
    handled.current = key;
    if (isSection(params.section)) setSection(params.section);
    if (params.section === 'leaderboard-settings') router.push('/community/leaderboard-settings');
    else if (params.id && String(params.id).startsWith('duel-')) { setSection('challenges'); setFocusFriends((n) => n + 1); }
    else if (params.id) router.push({ pathname: '/community/challenge/[id]', params: { id: String(params.id) } });
  }, [params.section, params.id]);

  return (
    <Screen onRefresh={async () => { await refreshRef.current?.(); }}>
      <Header title="Community" subtitle="Challenges, badges and leaderboards" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <LevelCard refreshRef={refreshRef} onOpen={(x) => setSection(x)} />
      <Segmented
        options={[{ value: 'challenges', label: 'Challenges' }, { value: 'badges', label: 'Badges' }, { value: 'leaderboard', label: 'Leaderboard' }]}
        value={section}
        onChange={(v) => setSection(v as Section)}
      />
      {section === 'challenges' ? <ChallengesTab refreshRef={refreshRef} focusFriends={focusFriends} /> : section === 'badges' ? <BadgesTab refreshRef={refreshRef} /> : <LeaderboardTab refreshRef={refreshRef} />}
    </Screen>
  );
}

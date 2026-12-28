import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { SegmentedControl } from '../components/community/common';
import { ChallengesTab } from '../components/community/ChallengesTab';
import { BadgesTab } from '../components/community/BadgesTab';
import { LevelCard } from '../components/community/LevelCard';
import { LeaderboardTab } from '../components/community/LeaderboardTab';

type Tab = 'challenges' | 'badges' | 'leaderboard';

export const CommunityPage: React.FC = () => {
  const { tabIntent, clearTabIntent } = useApp();
  const [tab, setTab] = useState<Tab>('challenges');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [lbSettings, setLbSettings] = useState(false);

  useEffect(() => {
    if (!tabIntent) return;
    const s = tabIntent.section;
    if (s === 'badges') setTab('badges');
    else if (s === 'leaderboard' || s === 'leaderboard-settings') {
      setTab('leaderboard');
      setLbSettings(s === 'leaderboard-settings');
    } else {
      setTab('challenges');
    }
    if (tabIntent.id) setChallengeId(tabIntent.id);
    clearTabIntent();
  }, [tabIntent, clearTabIntent]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">Community</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Challenges, badges & leaderboard</h1>
        </div>
        <SegmentedControl
          label="Community sections"
          value={tab}
          onChange={(t) => { setTab(t); setLbSettings(false); }}
          options={[{ id: 'challenges', label: 'Challenges' }, { id: 'badges', label: 'Badges' }, { id: 'leaderboard', label: 'Leaderboard' }]}
        />
      </div>
      <LevelCard onOpenBadges={() => setTab('badges')} onOpenChallenges={() => setTab('challenges')} />
      {tab === 'challenges' && <ChallengesTab openId={challengeId} />}
      {tab === 'badges' && <BadgesTab />}
      {tab === 'leaderboard' && <LeaderboardTab openSettings={lbSettings} />}
    </div>
  );
};

import { MobilityCard } from '../components/mobility/MobilityCard';
import React, { useCallback, useEffect, useState } from 'react';
import { Keyboard, Play } from 'lucide-react';
import { AreaHeader } from '../components/AreaTabs';
import type { CardioActivity, CardioSession, CardioSummary } from '../types/cardio';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { lastAnswer } from '../utils/answers';
import { useLayer } from '../utils/useLayer';
import type { RewardSummary } from '../types/engagement.ts';
import { clearActive, loadActive, resumeActive, saveActive, startActive } from '../utils/cardioClient';
import type { ActiveCardio } from '../utils/cardioClient';
import { SkeletonCard } from '../components/Skeleton';
import { BTN_GHOST, BTN_PRIMARY, ErrorState, errMsg } from '../components/nutrition/ui';
import { ActiveSession } from '../components/cardio/ActiveSession';
import type { FinishedSession } from '../components/cardio/ActiveSession';
import { CardioAnalyticsSection } from '../components/cardio/CardioAnalyticsSection';
import { FinishReview } from '../components/cardio/FinishReview';
import { History } from '../components/cardio/History';
import { ManualForm } from '../components/cardio/ManualForm';
import { SavedSummary } from '../components/cardio/SavedSummary';
import { StartFlow } from '../components/cardio/StartFlow';
import type { StartChoice } from '../components/cardio/StartFlow';
import { SummarySection } from '../components/cardio/SummarySection';
import type { SaveResult } from '../components/cardio/saveSession';

type View =
  | { name: 'home' }
  | { name: 'pick' }
  | { name: 'manual'; activity: CardioActivity }
  | { name: 'active'; recovered: boolean }
  | { name: 'review'; finished: FinishedSession }
  | { name: 'saved'; session: CardioSession; rewards?: RewardSummary | null };

export const CardioPage: React.FC = () => {
  const { tabIntent, clearTabIntent } = useApp();
  const [active, setActiveState] = useState<ActiveCardio | null>(() => loadActive());
  const [view, setView] = useState<View>(() => (loadActive() ? { name: 'active', recovered: true } : { name: 'home' }));
  const [summary, setSummary] = useState<CardioSummary | null>(() => lastAnswer('/api/cardio/summary'));
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [dataKey, setDataKey] = useState(0);

  useEffect(() => {
    if (!tabIntent?.section) return;
    if (tabIntent.section === 'start') setView((v) => (v.name === 'home' || v.name === 'saved' ? { name: 'pick' } : v)); // a running session stays
    clearTabIntent();
  }, [tabIntent, clearTabIntent]);

  const setActive = useCallback((s: ActiveCardio) => setActiveState(s), []);

  useEffect(() => {
    let off = false;
    setSummaryError(null);
    apiRequest<CardioSummary>('/api/cardio/summary')
      .then((r) => !off && setSummary(r))
      .catch((e) => !off && setSummaryError(errMsg(e, 'Could not load your cardio summary.')));
    return () => {
      off = true;
    };
  }, [nonce, dataKey]);

  const startFrom = (activity: CardioActivity, method: StartChoice) => {
    if (method === 'manual') return setView({ name: 'manual', activity });
    const s = startActive(activity, method, Date.now());
    saveActive(s);
    setActiveState(s);
    setView({ name: 'active', recovered: false });
  };

  const saved = (r: SaveResult) => {
    clearActive();
    setActiveState(null);
    setSummary(r.summary);
    setDataKey((k) => k + 1);
    setView({ name: 'saved', session: r.session, rewards: r.rewards });
    window.scrollTo?.({ top: 0 });
  };

  const discard = () => {
    clearActive();
    setActiveState(null);
    setView({ name: 'home' });
  };

  const onFinish = (f: FinishedSession) => {
    saveActive(f.active);
    setActiveState(f.active);
    setView({ name: 'review', finished: f });
  };

  const backToSession = (f: FinishedSession) => {
    const resumed = resumeActive(f.active, Date.now());
    saveActive(resumed);
    setActiveState(resumed);
    setView({ name: 'active', recovered: false });
  };

  const focusFlow = view.name === 'active' || view.name === 'review';
  // Back goes one step back inside this page first. A running session is not one of them: it is kept on the device and continues when you return.
  useLayer(view.name !== 'home' && view.name !== 'active', () => (view.name === 'review' ? backToSession(view.finished) : setView({ name: 'home' })));

  return (
    <div className="space-y-6">
      <AreaHeader area="workouts" title="Workouts" current="cardio" />
      <div className="flex flex-wrap items-center justify-between gap-4 empty:hidden">
        {!focusFlow && view.name !== 'pick' && view.name !== 'manual' && (
          <div className="flex flex-wrap gap-2.5">
            <button type="button" onClick={() => setView({ name: 'pick' })} className={BTN_PRIMARY}>
              <Play className="h-4 w-4" aria-hidden="true" /> Start session
            </button>
            <button type="button" onClick={() => setView({ name: 'manual', activity: 'running' })} className={BTN_GHOST}>
              <Keyboard className="h-4 w-4" aria-hidden="true" /> Add manually
            </button>
          </div>
        )}
      </div>

      {view.name === 'active' && active && (
        <ActiveSession active={active} setActive={setActive} recovered={view.recovered} onFinish={onFinish} onDiscard={discard} />
      )}
      {view.name === 'review' && (
        <FinishReview finished={view.finished} onSaved={saved} onResume={() => backToSession(view.finished)} onDiscard={discard} />
      )}
      {view.name === 'pick' && <StartFlow onStart={startFrom} onCancel={() => setView({ name: 'home' })} />}
      {view.name === 'manual' && <ManualForm initialActivity={view.activity} onSaved={saved} onCancel={() => setView({ name: 'home' })} />}
      {view.name === 'saved' && (
        <SavedSummary session={view.session} rewards={view.rewards} onDone={() => setView({ name: 'home' })} onAnother={() => setView({ name: 'pick' })} />
      )}

      {!focusFlow && (
        <>
          {summaryError && !summary ? (
            <ErrorState message={summaryError} onRetry={() => setNonce((n) => n + 1)} />
          ) : !summary ? (
            <SkeletonCard lines={4} label="Loading your cardio summary" />
          ) : (
            <SummarySection summary={summary} onGoals={() => setNonce((n) => n + 1)} />
          )}
          {view.name === 'home' && <MobilityCard />}
          <History refreshKey={dataKey} onDeleted={() => setDataKey((k) => k + 1)} onLogFirst={() => setView({ name: 'pick' })} />
          <CardioAnalyticsSection refreshKey={dataKey} />
        </>
      )}
    </div>
  );
};

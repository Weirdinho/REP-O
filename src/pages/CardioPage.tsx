import { MobilityCard } from '../components/mobility/MobilityCard';
import React, { useCallback, useEffect, useState } from 'react';
import { HeartPulse, Keyboard, Play } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { CardioActivity, CardioSession, CardioSummary } from '../types/cardio';
import { apiRequest } from '../utils/api';
import { announceBadges } from '../utils/badgeToast';
import { clearActive, loadActive, resumeActive, saveActive, startActive } from '../utils/cardioClient';
import type { ActiveCardio } from '../utils/cardioClient';
import { BTN_GHOST, BTN_PRIMARY, CARD, ErrorState, Spinner, errMsg } from '../components/nutrition/ui';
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
  | { name: 'saved'; session: CardioSession };

export const CardioPage: React.FC = () => {
  const { setConsumerTab, notify } = useApp();
  const [active, setActiveState] = useState<ActiveCardio | null>(() => loadActive());
  const [view, setView] = useState<View>(() => (loadActive() ? { name: 'active', recovered: true } : { name: 'home' }));
  const [summary, setSummary] = useState<CardioSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [dataKey, setDataKey] = useState(0);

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
    announceBadges(notify, r.newBadges);
    setView({ name: 'saved', session: r.session });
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-1" role="group" aria-label="Training type">
            <button
              type="button"
              onClick={() => setConsumerTab('workouts')}
              className="min-h-[36px] rounded-lg px-3 text-xs font-semibold text-[#5A635C] dark:text-[#929B94] hover:text-[#111412] dark:hover:text-[#F4F6F2]"
            >
              Strength &amp; circuits
            </button>
            <button type="button" aria-current="page" className="min-h-[36px] rounded-lg bg-[#B7F36B] px-3 text-xs font-semibold text-[#0B0D0C]">
              Cardio
            </button>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold flex items-center gap-2">
            <HeartPulse className="h-6 w-6 text-[#B7F36B]" aria-hidden="true" /> Cardio
          </h1>
        </div>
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
      {view.name === 'home' && <MobilityCard />}
      {view.name === 'manual' && <ManualForm initialActivity={view.activity} onSaved={saved} onCancel={() => setView({ name: 'home' })} />}
      {view.name === 'saved' && (
        <SavedSummary session={view.session} onDone={() => setView({ name: 'home' })} onAnother={() => setView({ name: 'pick' })} />
      )}

      {!focusFlow && (
        <>
          {summaryError && !summary ? (
            <ErrorState message={summaryError} onRetry={() => setNonce((n) => n + 1)} />
          ) : !summary ? (
            <div className={CARD}><Spinner label="Loading your cardio summary…" /></div>
          ) : (
            <SummarySection summary={summary} onGoals={() => setNonce((n) => n + 1)} />
          )}
          <History refreshKey={dataKey} onDeleted={() => setDataKey((k) => k + 1)} onLogFirst={() => setView({ name: 'pick' })} />
          <CardioAnalyticsSection refreshKey={dataKey} />
        </>
      )}
    </div>
  );
};

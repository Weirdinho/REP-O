import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { activityInfo } from '../../utils/cardioMath';
import { formatDurationShort } from '../../utils/cardioClient';
import type { CardioSession } from '../../types/cardio';
import type { RewardSummary } from '../../types/engagement';
import { RewardPanel } from '../workout/RewardPanel';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED } from '../nutrition/ui';
import { METHOD_LABEL, SourceTag, Stat, fmtDateTime, fmtKm, paceOrSpeed } from './shared';

export const SavedSummary: React.FC<{ session: CardioSession; rewards?: RewardSummary | null; onDone: () => void; onAnother: () => void }> = ({ session: s, rewards, onDone, onAnother }) => {
  const info = activityInfo(s.activity);
  const ps = paceOrSpeed(s);
  return (
    <section className={`${CARD} p-5 sm:p-6 space-y-5`} aria-labelledby="saved-heading">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#B7F36B]" aria-hidden="true" />
        <div>
          <h2 id="saved-heading" className="font-display text-xl font-bold">Session saved</h2>
          <p className={`text-xs ${MUTED}`}>{info.label} · {fmtDateTime(s.startedAt)} · {METHOD_LABEL[s.method]}</p>
        </div>
      </div>
      <RewardPanel rewards={rewards} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
        <Stat label="Duration" value={formatDurationShort(s.durationSec)} sub={<SourceTag source={s.durationSource} />} />
        <Stat label="Distance" value={s.distanceKm ? fmtKm(s.distanceKm) : '–'} sub={s.distanceKm ? <SourceTag source={s.distanceSource} /> : 'Not recorded'} />
        <Stat label={ps?.label ?? 'Pace'} value={ps?.value ?? '–'} sub={ps ? 'Calculated' : 'Needs distance'} />
        <Stat
          label="Calories"
          value={s.calories !== undefined ? <>{s.caloriesSource === 'estimated' ? '≈ ' : ''}{s.calories} <span className="text-xs">kcal{s.caloriesSource === 'estimated' ? ' est.' : ''}</span></> : '–'}
          sub={s.calories !== undefined ? <SourceTag source={s.caloriesSource} /> : 'Add weight to your profile for estimates'}
        />
      </dl>
      {(s.inclinePercent !== undefined || s.elevationGainM !== undefined || (s.pausedSec ?? 0) > 0) && (
        <p className={`font-mono-tabular text-xs ${MUTED}`}>
          {s.inclinePercent !== undefined && <>Incline {s.inclinePercent}% · </>}
          {s.elevationGainM !== undefined && <>Elevation +{Math.round(s.elevationGainM)} m · </>}
          {(s.pausedSec ?? 0) > 0 && <>Paused {formatDurationShort(s.pausedSec!)}</>}
        </p>
      )}
      <p className={`text-xs ${MUTED}`}>
        {s.verified
          ? 'This session was timed in REPWISE, so it counts toward challenges and leaderboards.'
          : 'Manual sessions count toward your totals and goals, but not toward challenges or leaderboards.'}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <button type="button" onClick={onDone} className={BTN_PRIMARY}>Done</button>
        <button type="button" onClick={onAnother} className={BTN_GHOST}>Log another</button>
      </div>
    </section>
  );
};

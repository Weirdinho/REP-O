import React, { useState } from 'react';
import { Keyboard, MapPin, Timer as TimerIcon } from 'lucide-react';
import { CARDIO_ACTIVITIES } from '../../types/cardio';
import type { CardioActivity } from '../../types/cardio';
import { activityInfo } from '../../utils/cardioMath';
import { BTN_GHOST, BTN_PRIMARY, CARD, MUTED } from '../nutrition/ui';
import { ModalSheet } from '../ModalSheet';

export type StartChoice = 'timer' | 'gps' | 'manual';

const hasGeolocation = () => typeof navigator !== 'undefined' && 'geolocation' in navigator && !!navigator.geolocation;

export const StartFlow: React.FC<{ onStart: (activity: CardioActivity, method: StartChoice) => void; onCancel: () => void }> = ({ onStart, onCancel }) => {
  const [activity, setActivity] = useState<CardioActivity | null>(null);
  const [explain, setExplain] = useState(false);
  const info = activity ? activityInfo(activity) : null;
  const gpsOk = !!info?.gpsCapable && hasGeolocation();

  return (
    <section className={`${CARD} p-5 sm:p-6 space-y-5`} aria-labelledby="start-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="start-heading" className="font-display text-xl font-bold">Start a session</h2>
          <p className={`text-xs ${MUTED}`}>1. Pick an activity. 2. Choose how to track it.</p>
        </div>
        <button type="button" onClick={onCancel} className={BTN_GHOST}>Cancel</button>
      </div>

      <div role="radiogroup" aria-label="Activity" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {CARDIO_ACTIVITIES.map((a) => {
          const on = activity === a.id;
          return (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setActivity(a.id)}
              className={`min-h-[48px] rounded-xl border px-3 py-2 text-left text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-[#B7F36B] ${
                on ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]' : 'border-black/12 dark:border-white/12 hover:border-[#B7F36B]'
              }`}
            >
              {a.label}
            </button>
          );
        })}
      </div>

      {activity && info && (
        <div className="space-y-3" aria-live="polite">
          <h3 className="text-sm font-semibold">How do you want to track {info.label.toLowerCase()}?</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <MethodCard icon={<TimerIcon className="h-5 w-5" />} title="Timer" desc="Time it live. Add the distance at the end if you want." onClick={() => onStart(activity, 'timer')} />
            {info.gpsCapable &&
              (gpsOk ? (
                <MethodCard icon={<MapPin className="h-5 w-5" />} title="GPS" desc="Track distance and pace outdoors with your device location." onClick={() => setExplain(true)} />
              ) : (
                <MethodCard icon={<MapPin className="h-5 w-5" />} title="GPS unavailable" desc="This browser or device does not offer location. Use the timer instead." disabled />
              ))}
            <MethodCard icon={<Keyboard className="h-5 w-5" />} title="Manual entry" desc="Log a session you already did, with any past date." onClick={() => onStart(activity, 'manual')} />
          </div>
          {!info.gpsCapable && <p className={`text-xs ${MUTED}`}>GPS is offered for outdoor activities only.</p>}
        </div>
      )}

      {explain && activity && (
        <ModalSheet title="Use your location for this session?" description="Location access is requested only after you tap Start GPS." onClose={() => setExplain(false)}>
          <ul className="list-disc space-y-2 pl-5 text-sm">
            <li>Your location is used only while this session is running.</li>
            <li>Only the total distance and elevation gain are saved. No route or map is stored.</li>
            <li>Pausing or finishing stops location tracking. Keep this screen open for the best accuracy.</li>
            <li>If you say no, you can still use the timer and enter the distance yourself.</li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button type="button" data-autofocus onClick={() => { setExplain(false); onStart(activity, 'gps'); }} className={BTN_PRIMARY}>Start GPS</button>
            <button type="button" onClick={() => setExplain(false)} className={BTN_GHOST}>Not now</button>
          </div>
        </ModalSheet>
      )}
    </section>
  );
};

const MethodCard: React.FC<{ icon: React.ReactNode; title: string; desc: string; onClick?: () => void; disabled?: boolean }> = ({ icon, title, desc, onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="flex min-h-[96px] flex-col items-start gap-1.5 rounded-xl border border-black/12 dark:border-white/12 p-4 text-left transition hover:border-[#B7F36B] disabled:opacity-50 disabled:hover:border-black/12 focus-visible:outline-2 focus-visible:outline-[#B7F36B]"
  >
    <span className="text-[#5A8F1F] dark:text-[#B7F36B]" aria-hidden="true">{icon}</span>
    <span className="text-sm font-semibold">{title}</span>
    <span className={`text-xs ${MUTED}`}>{desc}</span>
  </button>
);

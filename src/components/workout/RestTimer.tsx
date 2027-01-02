import React, { useState } from 'react';
import { Bell, Minus, Pause, Play, Plus, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { askRestNotice, canAskRestNotice, restSoundOn, setRestSound } from '../../utils/restAlert';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const btn = 'inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] px-3 text-sm font-semibold transition hover:bg-white/[0.14] active:scale-95 focus-visible:outline-2 focus-visible:outline-[#B7F36B]';

/** Stays at the top of the screen while resting, so the next set can be prepared underneath it. */
export const RestTimer: React.FC<{
  remaining: number;
  total: number;
  paused: boolean;
  /** Shown for a few seconds after the countdown reaches zero. */
  finished: boolean;
  next: string;
  onAdd: (sec: number) => void;
  onTogglePause: () => void;
  onSkip: () => void;
}> = ({ remaining, total, paused, finished, next, onAdd, onTogglePause, onSkip }) => {
  const [sound, setSound] = useState(restSoundOn);
  const [canAsk, setCanAsk] = useState(canAskRestNotice);
  const frac = finished ? 0 : Math.max(0, Math.min(1, remaining / Math.max(1, total)));
  const R = 23, C = 2 * Math.PI * R;
  return (
    <section
      aria-label="Rest timer"
      className={`repwise-page-in sticky top-[calc(var(--app-header)+0.5rem)] z-20 rounded-2xl px-3 py-2.5 text-[#F4F6F2] shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)] lg:top-[calc(0.75rem+var(--sat))] ${finished ? 'bg-[#26361A]' : 'bg-[#1B211D]'}`}
    >
      <div className="flex items-center gap-3">
        <div className="relative h-[54px] w-[54px] shrink-0">
          <svg viewBox="0 0 54 54" className="h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="27" cy="27" r={R} fill="none" strokeWidth="5" className="stroke-white/10" />
            <circle cx="27" cy="27" r={R} fill="none" stroke="#B7F36B" strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} className="transition-[stroke-dashoffset] duration-1000 ease-linear" />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center font-mono-tabular text-[13px] font-bold" role="timer" aria-label="Rest remaining">{finished ? 'Go' : clock(remaining)}</span>
        </div>
        <div className="min-w-0 flex-1" aria-live={finished ? 'assertive' : 'off'}>
          <p className="text-sm font-bold">{finished ? 'Rest is over' : paused ? 'Rest paused' : 'Rest'}</p>
          <p className="truncate text-xs text-[#C8CFC9]">{next}</p>
        </div>
        {!finished && (
          <button type="button" onClick={onTogglePause} aria-label={paused ? 'Resume rest' : 'Pause rest'} className={btn}>
            {paused ? <Play className="h-4 w-4 fill-current" /> : <Pause className="h-4 w-4 fill-current" />}
          </button>
        )}
        <button type="button" data-shortcut="skip-rest" onClick={onSkip} className={`${btn} !bg-[#B7F36B] !text-[#0B0D0C]`}>
          {!finished && <SkipForward className="h-4 w-4" aria-hidden="true" />}{finished ? 'OK' : 'Skip'}
        </button>
      </div>
      {!finished && (
        <div className="mt-2 flex items-center gap-2">
          <button type="button" onClick={() => onAdd(-15)} aria-label="15s less rest" className={`${btn} flex-1`}><Minus className="h-3.5 w-3.5" aria-hidden="true" />15s</button>
          <button type="button" onClick={() => onAdd(15)} aria-label="15s more rest" className={`${btn} flex-1`}><Plus className="h-3.5 w-3.5" aria-hidden="true" />15s</button>
          {canAsk && (
            <button type="button" onClick={() => void askRestNotice().then(() => setCanAsk(canAskRestNotice()))} className={btn} title="Notify me when rest ends and this tab is in the background">
              <Bell className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Notify me</span><span className="sr-only sm:hidden">Notify me when rest ends</span>
            </button>
          )}
          <button type="button" onClick={() => { setRestSound(!sound); setSound(!sound); }} aria-pressed={sound} aria-label="Sound when rest ends" className={btn}>
            {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      )}
    </section>
  );
};

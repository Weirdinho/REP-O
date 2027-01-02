import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Rotate3d, RotateCcw, X } from 'lucide-react';
import { FINE_MUSCLE_BY_ID, type FineMuscleId, type MuscleRole } from '../../data/anatomy/muscles';
import { SHORT_LABELS } from '../../data/anatomy/body';
import { FIGURE_VIEWS, REPS, ROLE_COLOURS, figureOf, muscleAt, poseAt, stageOf, turnCamera, viewShowing, type Camera, type Figure, type FigureView } from '../../utils/figure/index';
import type { Exercise } from '../../types/repwise';
import { FigureStage } from './FigureStage';

export interface ExerciseFigureProps {
  exercise: Exercise;
  aspect?: 'square' | 'vertical';
  overlayText?: string;
  captionText?: string;
  showControls?: boolean;
  autoPlay?: boolean;
  /** 0-1, set from outside (the timeline of the studio). */
  externalProgress?: number;
  className?: string;
  /** List the muscles under the figure. Pass false where ExerciseAnatomyPanel does that; the figure itself always lights them. */
  legend?: boolean;
}

export const reducedMotion = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const coarse = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const ROLES: ReadonlyArray<{ role: MuscleRole; title: string; one: string }> = [
  { role: 'primary', title: 'Primary', one: 'Primary mover' },
  { role: 'secondary', title: 'Secondary', one: 'Secondary mover' },
  { role: 'stabiliser', title: 'Stabilising', one: 'Stabiliser' },
];
const TURN_MS = 340;
const Dot = ({ role }: { role: MuscleRole }) => <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: ROLE_COLOURS[role] }} aria-hidden="true" />;

/** The demonstration of an exercise: a 3D figure that does the movement, can be turned, and lights the working muscles. */
export const ExerciseFigure: React.FC<ExerciseFigureProps> = (props) => {
  const figure = figureOf(props.exercise);
  const [speed, setSpeed] = useState(1);
  if (!figure) return <div className={`flex min-h-[200px] items-center justify-center rounded-2xl border border-black/10 bg-[#101311] p-6 text-center text-sm text-[#929B94] dark:border-white/10 ${props.className ?? ''}`}>There is no demonstration for this exercise yet.</div>;
  return <Player key={props.exercise.id} {...props} figure={figure} speed={speed} setSpeed={setSpeed} />;
};

const Player: React.FC<ExerciseFigureProps & { figure: Figure; speed: number; setSpeed: (s: number) => void }> = ({ exercise, figure, aspect = 'square', overlayText, captionText, showControls = true, autoPlay = true, externalProgress, className = '', legend = true, speed, setSpeed }) => {
  const [playing, setPlaying] = useState(() => autoPlay && !reducedMotion());
  // Counts repetitions: they differ a little from each other, like those of a person.
  const [clock, setClock] = useState(() => (autoPlay && !reducedMotion() ? 0 : figure.peak));
  const [view, setView] = useState<FigureView>('angle');
  const [camera, setCamera] = useState<Camera>(figure.cameras.angle);
  const [turned, setTurned] = useState(false);
  const [selected, setSelected] = useState<FineMuscleId | null>(null);
  const root = useRef<HTMLDivElement>(null), turn = useRef<{ from: Camera; to: Camera; at: number } | null>(null);
  const [turning, setTurning] = useState(false), [visible, setVisible] = useState(true);
  const external = typeof externalProgress === 'number', first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } setPlaying(autoPlay && !reducedMotion()); }, [autoPlay]);

  // Nobody looks at a figure that is scrolled away, so it stands still there.
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const o = new IntersectionObserver((e) => setVisible(e[e.length - 1].isIntersecting), { rootMargin: '80px' });
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const moving = playing && !external;
  useEffect(() => {
    if (!visible || (!moving && !turning)) return;
    let id = 0, last: number | null = null;
    const least = coarse() ? 30 : 0;
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      if (last !== null && now - last < least) return;
      const dt = last === null ? 0 : Math.min(120, now - last);
      last = now;
      if (moving) setClock((p) => (p + (dt * speed) / figure.repMs) % REPS);
      const t = turn.current;
      if (t) {
        t.at = Math.min(1, t.at + dt / TURN_MS);
        setCamera(turnCamera(t.from, t.to, 1 - (1 - t.at) ** 3));
        if (t.at >= 1) { turn.current = null; setTurning(false); }
      }
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [moving, turning, visible, speed, figure]);

  const look = (v: FigureView) => {
    setView(v);
    setTurned(true);
    if (reducedMotion()) { setCamera(figure.cameras[v]); return; }
    turn.current = { from: camera, to: figure.cameras[v], at: 0 };
    setTurning(true);
  };
  const onTurn = useCallback((deg: number) => {
    turn.current = null;
    setTurning(false);
    setTurned(true);
    setView('angle');
    setCamera((c) => ({ ...c, yaw: c.yaw + deg }));
  }, []);

  const at = external ? externalProgress : clock, share = at % 1, now = poseAt(figure.motion, at).body, tall = aspect === 'vertical', listed = showControls && legend;
  const groups = useMemo(() => ROLES.map((g) => ({ ...g, ids: [...figure.roles].filter(([, r]) => r === g.role).map(([id]) => id) })).filter((g) => g.ids.length > 0), [figure]);
  const choose = (id: FineMuscleId | null) => {
    const next = id && id !== selected ? id : null;
    setSelected(next);
    const better = next && viewShowing(figure, next, camera, at);
    if (better) look(better);
  };
  const role = selected ? figure.roles.get(selected) : undefined;

  return (
    <div ref={root} data-testid="exercise-figure" className={`relative flex flex-col overflow-hidden rounded-2xl border border-black/10 bg-[#101311] text-[#F4F6F2] dark:border-white/10 ${className}`}>
      <div className="flex items-center justify-between gap-3 border-b border-white/8 px-4 py-2.5 text-xs">
        <span className="truncate font-medium">{now.label}</span>
        <span className="shrink-0 font-mono-tabular text-[#B7F36B]">{now.phase} · {Math.round(share * 100)}%</span>
      </div>

      {showControls && (
        <div className="flex justify-center gap-1 border-b border-white/8 bg-[#151917] px-2 py-2" role="group" aria-label="Camera view">
          {FIGURE_VIEWS.map((v) => (
            <button key={v.id} type="button" onClick={() => look(v.id)} aria-pressed={view === v.id} aria-label={v.name}
              className={`min-h-[40px] min-w-[60px] rounded-md px-3 py-1 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F6F2] ${view === v.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#929B94] hover:text-[#F4F6F2]'}`}>
              {v.label}
            </button>
          ))}
        </div>
      )}

      <FigureStage
        label={`Animated 3D figure doing ${exercise.name}`}
        draw={(ratio) => stageOf(figure, at, camera, ratio, { tall, selected })}
        onTurn={showControls ? onTurn : undefined}
        onTap={listed ? (x, y, reach) => choose(muscleAt(figure, at, camera, x, y, reach)) : undefined}
        className={tall ? 'aspect-[9/16] w-full' : 'aspect-square max-h-[250px] w-full sm:max-h-[380px]'}
      >
        {showControls && !tall && !turned && (
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#929B94]"><Rotate3d className="h-3.5 w-3.5" />Drag to turn</span>
        )}
        {overlayText && (
          <div className="pointer-events-none absolute left-4 right-4 top-4 text-center">
            <span className="inline-block rounded-lg bg-[#B7F36B] px-3 py-1 font-display text-xs font-bold tracking-wide text-[#0B0D0C]">{overlayText}</span>
          </div>
        )}
        {captionText && <div className="pointer-events-none absolute bottom-4 left-4 right-4 rounded-xl bg-black/70 px-3.5 py-2 text-center text-xs font-medium leading-snug backdrop-blur-sm">{captionText}</div>}
      </FigureStage>

      {listed && groups.length > 0 && (
        <div className="space-y-2 border-t border-white/8 bg-[#151917] px-3.5 py-2.5">
          {groups.map((g) => (
            <div key={g.role} role="group" aria-label={`${g.title} muscles`} className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-semibold"><Dot role={g.role} />{g.title}</span>
              {g.ids.map((id) => (
                <button key={id} type="button" onClick={() => choose(id)} aria-pressed={selected === id}
                  className={`min-h-[32px] rounded-md border px-2 py-0.5 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-[#F4F6F2] ${selected === id ? 'border-[#F4F6F2] bg-white/15' : 'border-white/10 text-[#929B94] hover:text-[#F4F6F2]'}`}>
                  {SHORT_LABELS[id]}
                </button>
              ))}
            </div>
          ))}
          {selected && role && (
            <div className="relative rounded-xl border border-white/10 bg-[#101311] p-3 pr-11" role="status">
              <p className="text-xs font-semibold">{FINE_MUSCLE_BY_ID[selected].label}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-[#929B94]"><Dot role={role} />{ROLES.find((r) => r.role === role)!.one}</p>
              <p className="mt-1.5 text-[11px] leading-snug text-[#F4F6F2]/80">{FINE_MUSCLE_BY_ID[selected].blurb}</p>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close muscle info" className="absolute right-1 top-1 inline-flex h-9 w-9 items-center justify-center rounded-md text-[#929B94] hover:text-[#F4F6F2]"><X className="h-3.5 w-3.5" /></button>
            </div>
          )}
        </div>
      )}

      {showControls && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#151917] px-3.5 py-2.5">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause animation' : 'Play animation'} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#B7F36B] px-3 py-1.5 text-xs font-semibold text-[#0B0D0C] transition hover:brightness-95">
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}<span>{playing ? 'Pause' : 'Play'}</span>
            </button>
            <button type="button" onClick={() => { setClock(0); setPlaying(true); }} aria-label="Replay animation" className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-medium transition hover:bg-white/5">
              <RotateCcw className="h-3.5 w-3.5" /><span>Replay</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="Playback speed">
            {[0.5, 1, 1.5, 2].map((s) => (
              <button key={s} type="button" onClick={() => setSpeed(s)} aria-pressed={speed === s} className={`min-h-[44px] min-w-[36px] rounded-md px-1.5 py-1 font-mono-tabular text-[11px] font-medium transition ${speed === s ? 'bg-white/15 text-[#B7F36B]' : 'text-[#929B94] hover:text-[#F4F6F2]'}`}>{s}x</button>
            ))}
          </div>
          <input type="range" min={0} max={0.99} step={0.01} value={share} aria-label="Scrub exercise movement phase" aria-valuetext={now.label} onChange={(e) => { setPlaying(false); setClock(Number(e.target.value)); }} className="h-6 min-h-[24px] w-full cursor-pointer accent-[#B7F36B]" />
        </div>
      )}
    </div>
  );
};

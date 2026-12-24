import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { interpolatePose } from '../utils/fitnessMath';
import type { Exercise, StickPose } from '../types/repwise';

interface StickFigurePlayerProps {
  exercise: Exercise;
  aspect?: 'square' | 'vertical';
  overlayText?: string;
  captionText?: string;
  showControls?: boolean;
  autoPlay?: boolean;
  externalProgress?: number; // 0..1 controlled scrub
  className?: string;
}

export function buildLottieCompatibleManifest(exercise: Exercise) {
  return {
    v: '5.9.0',
    fr: 60,
    ip: 0,
    op: 180,
    w: 1080,
    h: 1920,
    nm: `REPWISE_${exercise.id}`,
    meta: {
      generator: 'REPWISE Visual Movement Engine',
      muscleGroup: exercise.muscleGroup,
      equipment: exercise.equipment,
    },
    keyframes: exercise.poses.map((p, idx) => ({
      timeSec: idx * 1.2,
      phase: p.phase,
      label: p.label,
      joints: {
        head: p.head,
        neck: p.neck,
        shoulderL: p.shoulderL,
        shoulderR: p.shoulderR,
        elbowL: p.elbowL,
        elbowR: p.elbowR,
        wristL: p.wristL,
        wristR: p.wristR,
        hip: p.hip,
        kneeL: p.kneeL,
        kneeR: p.kneeR,
        ankleL: p.ankleL,
        ankleR: p.ankleR,
      },
    })),
  };
}

export const StickFigurePlayer: React.FC<StickFigurePlayerProps> = ({
  exercise,
  aspect = 'square',
  overlayText,
  captionText,
  showControls = true,
  autoPlay = true,
  externalProgress,
  className = '',
}) => {
  const [playing, setPlaying] = useState(autoPlay);
  const [speed, setSpeed] = useState<number>(1);
  const [progress, setProgress] = useState(0);
  const [view, setView] = useState<'front' | 'side'>('front');
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  useEffect(() => {
    setPlaying(autoPlay);
  }, [autoPlay, exercise.id]);

  const hasSideView = !!exercise.sidePoses && exercise.sidePoses.length > 0;
  useEffect(() => {
    setView('front');
  }, [exercise.id]);
  const activePoses = view === 'side' && hasSideView ? exercise.sidePoses! : exercise.poses;

  useEffect(() => {
    if (typeof externalProgress === 'number') {
      setProgress(externalProgress);
      return;
    }
    if (!playing) {
      lastTimeRef.current = null;
      return;
    }

    const cycleMs = 3600 / speed;
    const tick = (now: number) => {
      if (lastTimeRef.current !== null) {
        const dt = now - lastTimeRef.current;
        setProgress((prev) => (prev + dt / cycleMs) % 1);
      }
      lastTimeRef.current = now;
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTimeRef.current = null;
    };
  }, [playing, speed, externalProgress]);

  const effectiveProgress = typeof externalProgress === 'number' ? externalProgress : progress;
  const pose: StickPose = interpolatePose(activePoses, effectiveProgress);

  const highlightSet = new Set(exercise.highlightZones);
  const isVertical = aspect === 'vertical';

  const renderEquipment = () => {
    const eq = pose.equipment;
    if (!eq || eq === 'none') return null;

    if (eq === 'barbell' && pose.propAnchorA && pose.propAnchorB) {
      if (Math.hypot(pose.propAnchorA.x - pose.propAnchorB.x, pose.propAnchorA.y - pose.propAnchorB.y) < 8) {
        // Side view: the bar points at the viewer, so only the plate is visible.
        const c = { x: (pose.propAnchorA.x + pose.propAnchorB.x) / 2, y: (pose.propAnchorA.y + pose.propAnchorB.y) / 2 };
        return (
          <g>
            <circle cx={c.x} cy={c.y} r="13" fill="#1D221F" stroke="#B7F36B" strokeWidth="3" />
            <circle cx={c.x} cy={c.y} r="3" fill="#929B94" />
          </g>
        );
      }
      return (
        <g>
          <line
            x1={pose.propAnchorA.x - 16}
            y1={pose.propAnchorA.y}
            x2={pose.propAnchorB.x + 16}
            y2={pose.propAnchorB.y}
            stroke="#929B94"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <rect
            x={pose.propAnchorA.x - 20}
            y={pose.propAnchorA.y - 12}
            width="6"
            height="24"
            rx="2"
            fill="#B7F36B"
          />
          <rect
            x={pose.propAnchorB.x + 14}
            y={pose.propAnchorB.y - 12}
            width="6"
            height="24"
            rx="2"
            fill="#B7F36B"
          />
        </g>
      );
    }

    if (eq === 'dumbbell') {
      return (
        <g>
          {[pose.wristL, pose.wristR].map((w, i) => (
            <g key={i}>
              <line x1={w.x - 7} y1={w.y} x2={w.x + 7} y2={w.y} stroke="#929B94" strokeWidth="3" strokeLinecap="round" />
              <rect x={w.x - 9} y={w.y - 5} width="4" height="10" rx="1.5" fill="#B7F36B" />
              <rect x={w.x + 5} y={w.y - 5} width="4" height="10" rx="1.5" fill="#B7F36B" />
            </g>
          ))}
        </g>
      );
    }

    if (eq === 'kettlebell' && pose.propAnchorA) {
      return (
        <g>
          <circle cx={pose.propAnchorA.x} cy={pose.propAnchorA.y + 8} r="8" fill="#1D221F" stroke="#B7F36B" strokeWidth="2.5" />
          <path
            d={`M ${pose.propAnchorA.x - 4} ${pose.propAnchorA.y + 1} A 4 4 0 0 1 ${pose.propAnchorA.x + 4} ${pose.propAnchorA.y + 1}`}
            fill="none"
            stroke="#B7F36B"
            strokeWidth="2"
          />
        </g>
      );
    }

    if (eq === 'pullup_bar' && pose.propAnchorA && pose.propAnchorB) {
      return (
        <g>
          <line
            x1={pose.propAnchorA.x}
            y1={pose.propAnchorA.y}
            x2={pose.propAnchorB.x}
            y2={pose.propAnchorB.y}
            stroke="#929B94"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        </g>
      );
    }

    if (eq === 'bench') {
      return (
        <g>
          <rect x="64" y="160" width="96" height="8" rx="3" fill="#2A312D" />
          <line x1="78" y1="168" x2="78" y2="210" stroke="#2A312D" strokeWidth="4" strokeLinecap="round" />
          <line x1="148" y1="168" x2="148" y2="210" stroke="#2A312D" strokeWidth="4" strokeLinecap="round" />
        </g>
      );
    }

    if (eq === 'mat') {
      return <line x1="36" y1="212" x2="214" y2="212" stroke="#B7F36B" strokeOpacity="0.4" strokeWidth="4" strokeLinecap="round" />;
    }

    return null;
  };

  const torsoMid = {
    x: (pose.neck.x + pose.hip.x) / 2,
    y: (pose.neck.y + pose.hip.y) / 2,
  };

  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-2xl border border-black/10 bg-[#101311] text-[#F4F6F2] dark:border-white/10 ${className}`}
      data-testid="stick-figure-player"
    >
      {/* Top phase bar */}
      <div className="flex items-center justify-between border-b border-white/8 px-4 py-2.5 text-xs">
        <span className="font-medium text-[#F4F6F2] truncate">{pose.label}</span>
        <span className="font-mono-tabular text-[#B7F36B] shrink-0">
          {pose.phase} · {Math.round(effectiveProgress * 100)}%
        </span>
      </div>

      {showControls && hasSideView && (
        <div className="flex justify-center gap-1 border-b border-white/8 bg-[#151917] px-3 py-2" role="group" aria-label="Camera view">
          {(['front', 'side'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`min-h-[32px] rounded-md px-4 py-1 text-xs font-semibold capitalize transition ${
                view === v ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'text-[#929B94] hover:text-[#F4F6F2]'
              }`}
            >
              {v} view
            </button>
          ))}
        </div>
      )}

      {/* Stage */}
      <div
        className={`relative flex items-center justify-center ${
          isVertical ? 'aspect-[9/16] w-full' : 'aspect-square w-full max-h-[360px]'
        }`}
      >
        <svg
          viewBox={isVertical ? '0 -40 240 320' : '0 0 240 240'}
          className="h-full w-full"
          role="img"
          aria-label={`Animated stick-figure demonstration of ${exercise.name}`}
        >
          <defs>
            <radialGradient id={`glow-${exercise.id}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#B7F36B" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#B7F36B" stopOpacity="0" />
            </radialGradient>
            <marker id="lime-arrow" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#B7F36B" />
            </marker>
          </defs>

          {/* Subtle architectural ground line & alignment grid */}
          <line x1="20" y1="212" x2="220" y2="212" stroke="rgba(244,246,242,0.12)" strokeWidth="1.5" />
          <line x1="120" y1="16" x2="120" y2="212" stroke="rgba(244,246,242,0.05)" strokeDasharray="3 5" strokeWidth="1" />

          {/* Muscle target highlight zones */}
          {(highlightSet.has('chest') || highlightSet.has('back')) && (
            <circle cx={torsoMid.x} cy={pose.neck.y + 18} r="22" fill={`url(#glow-${exercise.id})`} />
          )}
          {highlightSet.has('core') && (
            <circle cx={torsoMid.x} cy={torsoMid.y + 8} r="20" fill={`url(#glow-${exercise.id})`} />
          )}
          {highlightSet.has('glutes') && (
            <circle cx={pose.hip.x} cy={pose.hip.y} r="20" fill={`url(#glow-${exercise.id})`} />
          )}
          {(highlightSet.has('quads') || highlightSet.has('hamstrings')) && (
            <>
              <circle cx={(pose.hip.x + pose.kneeL.x) / 2} cy={(pose.hip.y + pose.kneeL.y) / 2} r="16" fill={`url(#glow-${exercise.id})`} />
              <circle cx={(pose.hip.x + pose.kneeR.x) / 2} cy={(pose.hip.y + pose.kneeR.y) / 2} r="16" fill={`url(#glow-${exercise.id})`} />
            </>
          )}
          {highlightSet.has('shoulders') && (
            <>
              <circle cx={pose.shoulderL.x} cy={pose.shoulderL.y} r="14" fill={`url(#glow-${exercise.id})`} />
              <circle cx={pose.shoulderR.x} cy={pose.shoulderR.y} r="14" fill={`url(#glow-${exercise.id})`} />
            </>
          )}
          {highlightSet.has('arms') && (
            <>
              <circle cx={pose.elbowL.x} cy={pose.elbowL.y} r="14" fill={`url(#glow-${exercise.id})`} />
              <circle cx={pose.elbowR.x} cy={pose.elbowR.y} r="14" fill={`url(#glow-${exercise.id})`} />
            </>
          )}
          {highlightSet.has('calves') && (
            <>
              <circle cx={(pose.kneeL.x + pose.ankleL.x) / 2} cy={(pose.kneeL.y + pose.ankleL.y) / 2} r="14" fill={`url(#glow-${exercise.id})`} />
              <circle cx={(pose.kneeR.x + pose.ankleR.x) / 2} cy={(pose.kneeR.y + pose.ankleR.y) / 2} r="14" fill={`url(#glow-${exercise.id})`} />
            </>
          )}

          {/* Scenery (benches, boxes) */}
          {pose.scenery?.map((sc, i) => (
            <line key={`sc-${i}`} x1={sc.from.x} y1={sc.from.y} x2={sc.to.x} y2={sc.to.y} stroke="#2A312D" strokeWidth={sc.width} strokeLinecap="round" />
          ))}

          {/* Equipment */}
          {renderEquipment()}

          {/* Movement direction indicator */}
          {pose.motionArrow && (
            <line
              x1={pose.motionArrow.from.x}
              y1={pose.motionArrow.from.y}
              x2={pose.motionArrow.to.x}
              y2={pose.motionArrow.to.y}
              stroke="#B7F36B"
              strokeWidth="2"
              strokeDasharray="4 4"
              strokeOpacity="0.85"
              markerEnd="url(#lime-arrow)"
            />
          )}

          {/* Stick-figure skeleton */}
          <g stroke="#F4F6F2" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
            {/* Spine & Shoulders & Pelvis */}
            <line x1={pose.neck.x} y1={pose.neck.y} x2={pose.hip.x} y2={pose.hip.y} />
            <line x1={pose.shoulderL.x} y1={pose.shoulderL.y} x2={pose.shoulderR.x} y2={pose.shoulderR.y} />
            {/* Left Arm */}
            <line x1={pose.shoulderL.x} y1={pose.shoulderL.y} x2={pose.elbowL.x} y2={pose.elbowL.y} />
            <line x1={pose.elbowL.x} y1={pose.elbowL.y} x2={pose.wristL.x} y2={pose.wristL.y} />
            {/* Right Arm */}
            <line x1={pose.shoulderR.x} y1={pose.shoulderR.y} x2={pose.elbowR.x} y2={pose.elbowR.y} />
            <line x1={pose.elbowR.x} y1={pose.elbowR.y} x2={pose.wristR.x} y2={pose.wristR.y} />
            {/* Left Leg */}
            <line x1={pose.hip.x} y1={pose.hip.y} x2={pose.kneeL.x} y2={pose.kneeL.y} />
            <line x1={pose.kneeL.x} y1={pose.kneeL.y} x2={pose.ankleL.x} y2={pose.ankleL.y} />
            {/* Right Leg */}
            <line x1={pose.hip.x} y1={pose.hip.y} x2={pose.kneeR.x} y2={pose.kneeR.y} />
            <line x1={pose.kneeR.x} y1={pose.kneeR.y} x2={pose.ankleR.x} y2={pose.ankleR.y} />
          </g>

          {/* Head */}
          <circle cx={pose.head.x} cy={pose.head.y} r="10.5" fill="#101311" stroke="#F4F6F2" strokeWidth="3.5" />

          {/* Lime joint articulation indicators */}
          {[pose.shoulderL, pose.shoulderR, pose.elbowL, pose.elbowR, pose.hip, pose.kneeL, pose.kneeR].map((pt, i) => (
            <circle key={i} cx={pt.x} cy={pt.y} r="3.4" fill="#B7F36B" />
          ))}
        </svg>

        {/* Vertical Studio / Explore on-screen text & captions */}
        {overlayText && (
          <div className="pointer-events-none absolute top-4 left-4 right-4 text-center">
            <span className="inline-block rounded-lg bg-[#B7F36B] px-3 py-1 font-display text-xs font-bold tracking-wide text-[#0B0D0C]">
              {overlayText}
            </span>
          </div>
        )}

        {captionText && (
          <div className="pointer-events-none absolute bottom-4 left-4 right-4 rounded-xl bg-black/70 px-3.5 py-2 text-center text-xs font-medium leading-snug text-[#F4F6F2] backdrop-blur-sm">
            {captionText}
          </div>
        )}
      </div>

      {/* Controls */}
      {showControls && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#151917] px-3.5 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pause animation' : 'Play animation'}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#B7F36B] px-3 py-1.5 text-xs font-semibold text-[#0B0D0C] transition hover:brightness-95"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProgress(0);
                setPlaying(true);
              }}
              aria-label="Replay animation"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-medium text-[#F4F6F2] transition hover:bg-white/5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Replay</span>
            </button>
          </div>

          <div className="flex items-center gap-1" role="group" aria-label="Playback speed">
            {[0.5, 1, 1.5, 2].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={`min-h-[32px] rounded-md px-2 py-1 font-mono-tabular text-[11px] font-medium transition ${
                  speed === s
                    ? 'bg-white/15 text-[#B7F36B]'
                    : 'text-[#929B94] hover:text-[#F4F6F2]'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>

          <input
            type="range"
            min={0}
            max={0.99}
            step={0.01}
            value={effectiveProgress}
            aria-label="Scrub exercise movement phase"
            onChange={(e) => {
              setPlaying(false);
              setProgress(Number(e.target.value));
            }}
            className="w-full accent-[#B7F36B] cursor-pointer h-1.5"
          />
        </div>
      )}
    </div>
  );
};

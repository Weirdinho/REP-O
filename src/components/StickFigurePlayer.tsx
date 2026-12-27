import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { interpolatePose } from '../utils/fitnessMath';
import {
  MUSCLE_COLORS,
  MUSCLES,
  buildBodyMass,
  buildMuscleShapes,
  muscleRoleMap,
  resolveMuscles,
  type MuscleShape,
} from '../utils/anatomy';
import type { Exercise, MuscleId, StickPose } from '../types/repwise';

interface StickFigurePlayerProps {
  exercise: Exercise;
  aspect?: 'square' | 'vertical';
  overlayText?: string;
  captionText?: string;
  showControls?: boolean;
  autoPlay?: boolean;
  externalProgress?: number; // 0..1 controlled scrub
  className?: string;
  /**
   * Draw the coarse muscle overlay and its legend (default). Pass false where the anatomical ExerciseAnatomyPanel is shown,
   * so the screen has one muscle visual and the figure only demonstrates technique.
   */
  showMuscles?: boolean;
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
  showMuscles = true,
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

  const [selectedMuscle, setSelectedMuscle] = useState<MuscleId | null>(null);
  useEffect(() => {
    setSelectedMuscle(null);
  }, [exercise.id]);

  const muscles = useMemo(() => resolveMuscles(exercise), [exercise]);
  const roleMap = useMemo(() => muscleRoleMap(muscles), [muscles]);
  const anatomyView: 'front' | 'side' = view === 'side' && hasSideView ? 'side' : 'front';
  // Recomputed every frame from the current interpolated pose and current view so shapes track the figure.
  const bodyMass = buildBodyMass(pose, anatomyView);
  const activeShapes = showMuscles ? buildMuscleShapes(pose, anatomyView).filter((m) => roleMap.has(m.id)) : [];
  const secondaryShapes = activeShapes.filter((m) => roleMap.get(m.id) === 'secondary');
  const primaryShapes = activeShapes.filter((m) => roleMap.get(m.id) === 'primary');
  const selectedRole = selectedMuscle ? roleMap.get(selectedMuscle) : undefined;
  const toggleMuscle = (id: MuscleId) => setSelectedMuscle((cur) => (cur === id ? null : id));

  const renderMuscle = (m: MuscleShape, i: number, role: 'primary' | 'secondary') => {
    const base = role === 'primary' ? 0.85 : 0.55;
    const opacity = m.hidden ? base * 0.4 : base;
    const selected = selectedMuscle === m.id;
    // Nudge degenerate (point) capsules so round caps still render everywhere.
    const x2 = m.x1 === m.x2 && m.y1 === m.y2 ? m.x2 + 0.01 : m.x2;
    return (
      <g
        key={`${role}-${m.id}-${i}`}
        onClick={showControls ? () => toggleMuscle(m.id) : undefined}
        style={showControls ? { cursor: 'pointer' } : undefined}
        pointerEvents={showControls ? 'stroke' : 'none'}
      >
        {selected && (
          <line
            x1={m.x1}
            y1={m.y1}
            x2={x2}
            y2={m.y2}
            stroke="#FFFFFF"
            strokeWidth={m.w + 3.5}
            strokeLinecap="round"
            strokeOpacity={0.9}
            className="animate-pulse"
          />
        )}
        <line
          x1={m.x1}
          y1={m.y1}
          x2={x2}
          y2={m.y2}
          stroke={MUSCLE_COLORS[role]}
          strokeWidth={m.w}
          strokeLinecap="round"
          strokeOpacity={selected ? Math.max(opacity, 0.95) : opacity}
        />
      </g>
    );
  };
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
              className={`min-h-[40px] rounded-md px-4 py-1 text-xs font-semibold capitalize transition ${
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
          isVertical ? 'aspect-[9/16] w-full' : 'aspect-square w-full max-h-[210px] sm:max-h-[360px]'
        }`}
      >
        <svg
          viewBox={isVertical ? '0 -40 240 320' : '0 0 240 240'}
          className="h-full w-full"
          role="img"
          aria-label={`Animated stick-figure demonstration of ${exercise.name}`}
        >
          <defs>
            <marker id="lime-arrow" markerWidth="6" markerHeight="6" refX="4" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#B7F36B" />
            </marker>
          </defs>

          {/* Subtle architectural ground line & alignment grid */}
          <line x1="20" y1="212" x2="220" y2="212" stroke="rgba(244,246,242,0.12)" strokeWidth="1.5" />
          <line x1="120" y1="16" x2="120" y2="212" stroke="rgba(244,246,242,0.05)" strokeDasharray="3 5" strokeWidth="1" />

          {/* Faint body mass */}
          <g stroke="#F4F6F2" strokeOpacity="0.06" strokeLinecap="round" pointerEvents="none">
            {bodyMass.map((b, i) => (
              <line key={i} x1={b.x1} y1={b.y1} x2={b.x2 + 0.01} y2={b.y2} strokeWidth={b.w} />
            ))}
          </g>

          {/* Muscles: secondary first, then primary */}
          {secondaryShapes.map((m, i) => renderMuscle(m, i, 'secondary'))}
          {primaryShapes.map((m, i) => renderMuscle(m, i, 'primary'))}

          {/* Scenery (benches, boxes) */}
          {pose.scenery?.map((sc, i) => (
            <line key={`sc-${i}`} x1={sc.from.x} y1={sc.from.y} x2={sc.to.x} y2={sc.to.y} stroke={sc.color ?? "#2A312D"} strokeWidth={sc.width} strokeLinecap="round" />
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
          <g stroke="#F4F6F2" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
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
          <circle cx={pose.head.x} cy={pose.head.y} r="10.5" fill="#101311" stroke="#F4F6F2" strokeWidth="3.5" pointerEvents="none" />

          {/* Lime joint articulation indicators */}
          {[pose.shoulderL, pose.shoulderR, pose.elbowL, pose.elbowR, pose.hip, pose.kneeL, pose.kneeR].map((pt, i) => (
            <circle key={i} cx={pt.x} cy={pt.y} r="3.4" fill="#B7F36B" pointerEvents="none" />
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

      {/* Muscle legend */}
      {showControls && activeShapes.length > 0 && (
        <div className="space-y-2 border-t border-white/8 bg-[#151917] px-3.5 py-2.5">
          {(['primary', 'secondary'] as const).map((role) => {
            const ids = (role === 'primary' ? muscles.primary : muscles.secondary).filter((id) => roleMap.get(id) === role);
            if (ids.length === 0) return null;
            return (
              <div key={role} className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 pr-1 text-[11px] font-semibold text-[#F4F6F2]">
                  <span className="h-2 w-2 rounded-full" style={{ background: MUSCLE_COLORS[role] }} aria-hidden="true" />
                  {role === 'primary' ? 'Primary' : 'Secondary'}
                </span>
                {ids.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleMuscle(id)}
                    aria-pressed={selectedMuscle === id}
                    className={`min-h-[28px] rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                      selectedMuscle === id
                        ? 'border-[#F4F6F2] bg-white/15 text-[#F4F6F2]'
                        : 'border-white/10 text-[#929B94] hover:text-[#F4F6F2]'
                    }`}
                  >
                    {MUSCLES[id].name}
                  </button>
                ))}
              </div>
            );
          })}
          {selectedMuscle && selectedRole && (
            <div className="relative rounded-xl border border-white/10 bg-[#101311] p-3 pr-9" role="status">
              <p className="text-xs font-semibold text-[#F4F6F2]">{MUSCLES[selectedMuscle].name}</p>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-[#929B94]">
                <span className="h-2 w-2 rounded-full" style={{ background: MUSCLE_COLORS[selectedRole] }} aria-hidden="true" />
                {selectedRole === 'primary' ? 'Primary mover' : 'Secondary mover'}
              </p>
              <p className="mt-1.5 text-[11px] leading-snug text-[#F4F6F2]/80">{MUSCLES[selectedMuscle].description}</p>
              <button
                type="button"
                onClick={() => setSelectedMuscle(null)}
                aria-label="Close muscle info"
                className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-[#929B94] hover:text-[#F4F6F2]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Controls */}
      {showControls && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#151917] px-3.5 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pause animation' : 'Play animation'}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#B7F36B] px-3 py-1.5 text-xs font-semibold text-[#0B0D0C] transition hover:brightness-95"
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
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs font-medium text-[#F4F6F2] transition hover:bg-white/5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Replay</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="Playback speed">
            {[0.5, 1, 1.5, 2].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSpeed(s)}
                className={`min-h-[44px] min-w-[36px] rounded-md px-1.5 py-1 font-mono-tabular text-[11px] font-medium transition ${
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
            className="w-full accent-[#B7F36B] cursor-pointer h-6 min-h-[24px]"
          />
        </div>
      )}
    </div>
  );
};

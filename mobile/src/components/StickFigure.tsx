/** Native port of the website's StickFigurePlayer: same poses, same interpolation, rendered with react-native-svg. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text as RNText, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Marker, Path, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { interpolatePose } from '@shared/utils/fitnessMath';
import { MUSCLES, MUSCLE_COLORS, buildBodyMass, buildMuscleShapes, muscleRoleMap, resolveMuscles } from '@shared/utils/anatomy';
import type { MuscleRole, ViewAngle } from '@shared/utils/anatomy';
import type { Exercise, MuscleId, StickPose } from '@shared/types/repwise';
import { fonts } from '@/theme';
import { tap } from './ui';

const LIME = '#B7F36B';
const INK = '#F4F6F2';

const Stage = React.memo(function Stage({ pose, vertical, frame, view, roles, selected, onSelect }: {
  pose: StickPose;
  vertical: boolean;
  frame: number;
  view: ViewAngle;
  roles: Map<MuscleId, MuscleRole>;
  selected: MuscleId | null;
  onSelect: (id: MuscleId) => void;
}) {
  // Muscle capsules come from the current interpolated pose + view, so they always match the figure.
  const shapes = buildMuscleShapes(pose, view).filter((m) => roles.has(m.id));
  const mass = buildBodyMass(pose, view);
  const muscleLayer = (role: MuscleRole) =>
    shapes.filter((m) => roles.get(m.id) === role).map((m, i) => {
      const isSel = selected === m.id;
      const base = (role === 'primary' ? 0.85 : 0.55) * (m.hidden ? 0.4 : 1);
      const color = MUSCLE_COLORS[role];
      const press = () => onSelect(m.id);
      const dot = Math.hypot(m.x2 - m.x1, m.y2 - m.y1) < 0.5;
      return (
        <G key={`${role}-${m.id}-${i}`}>
          {isSel && (dot
            ? <Circle cx={m.x1} cy={m.y1} r={m.w / 2 + 2} fill="#FFFFFF" fillOpacity={0.9} />
            : <Line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={m.w + 4} strokeLinecap="round" />)}
          {dot
            ? <Circle cx={m.x1} cy={m.y1} r={m.w / 2} fill={color} fillOpacity={isSel ? 1 : base} onPress={press} />
            : <Line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke={color} strokeOpacity={isSel ? 1 : base} strokeWidth={m.w} strokeLinecap="round" onPress={press} />}
        </G>
      );
    });
  const equipment = () => {
    const eq = pose.equipment;
    if (!eq || eq === 'none') return null;
    if (eq === 'barbell' && pose.propAnchorA && pose.propAnchorB) {
      const a = pose.propAnchorA, b = pose.propAnchorB;
      if (Math.hypot(a.x - b.x, a.y - b.y) < 8) {
        // Side view: the bar points at the viewer, so only the plate shows.
        return (
          <G>
            <Circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r={13} fill="#1D221F" stroke={LIME} strokeWidth={3} />
            <Circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r={3} fill="#929B94" />
          </G>
        );
      }
      return (
        <G>
          <Line x1={a.x - 16} y1={a.y} x2={b.x + 16} y2={b.y} stroke="#929B94" strokeWidth={3.5} strokeLinecap="round" />
          <Rect x={a.x - 20} y={a.y - 12} width={6} height={24} rx={2} fill={LIME} />
          <Rect x={b.x + 14} y={b.y - 12} width={6} height={24} rx={2} fill={LIME} />
        </G>
      );
    }
    if (eq === 'dumbbell')
      return (
        <G>
          {[pose.wristL, pose.wristR].map((w, i) => (
            <G key={i}>
              <Line x1={w.x - 7} y1={w.y} x2={w.x + 7} y2={w.y} stroke="#929B94" strokeWidth={3} strokeLinecap="round" />
              <Rect x={w.x - 9} y={w.y - 5} width={4} height={10} rx={1.5} fill={LIME} />
              <Rect x={w.x + 5} y={w.y - 5} width={4} height={10} rx={1.5} fill={LIME} />
            </G>
          ))}
        </G>
      );
    if (eq === 'kettlebell' && pose.propAnchorA) {
      const a = pose.propAnchorA;
      return (
        <G>
          <Circle cx={a.x} cy={a.y + 8} r={8} fill="#1D221F" stroke={LIME} strokeWidth={2.5} />
          <Path d={`M ${a.x - 4} ${a.y + 1} A 4 4 0 0 1 ${a.x + 4} ${a.y + 1}`} fill="none" stroke={LIME} strokeWidth={2} />
        </G>
      );
    }
    if (eq === 'pullup_bar' && pose.propAnchorA && pose.propAnchorB)
      return <Line x1={pose.propAnchorA.x} y1={pose.propAnchorA.y} x2={pose.propAnchorB.x} y2={pose.propAnchorB.y} stroke="#929B94" strokeWidth={4.5} strokeLinecap="round" />;
    if (eq === 'bench')
      return (
        <G>
          <Rect x={64} y={160} width={96} height={8} rx={3} fill="#2A312D" />
          <Line x1={78} y1={168} x2={78} y2={210} stroke="#2A312D" strokeWidth={4} strokeLinecap="round" />
          <Line x1={148} y1={168} x2={148} y2={210} stroke="#2A312D" strokeWidth={4} strokeLinecap="round" />
        </G>
      );
    if (eq === 'mat') return <Line x1={36} y1={212} x2={214} y2={212} stroke={LIME} strokeOpacity={0.4} strokeWidth={4} strokeLinecap="round" />;
    return null;
  };
  const seg = (a: { x: number; y: number }, b: { x: number; y: number }, k: string) => <Line key={k} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
  return (
        <Svg key={frame} width="100%" height="100%" viewBox={vertical ? '0 -40 240 320' : '0 0 240 240'}>
          <Defs>
            <Marker id="arrow" markerWidth={6} markerHeight={6} refX={4} refY={3} orient="auto">
              <Path d="M0,0 L6,3 L0,6 Z" fill={LIME} />
            </Marker>
          </Defs>
          <Line x1={20} y1={212} x2={220} y2={212} stroke="rgba(244,246,242,0.12)" strokeWidth={1.5} />
          <Line x1={120} y1={16} x2={120} y2={212} stroke="rgba(244,246,242,0.05)" strokeDasharray="3 5" strokeWidth={1} />
          {mass.map((m, i) => (
            <Line key={`bm-${i}`} x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke="rgba(244,246,242,0.07)" strokeWidth={m.w} strokeLinecap="round" />
          ))}
          {pose.scenery?.map((sc, i) => (
            <Line key={`sc-${i}`} x1={sc.from.x} y1={sc.from.y} x2={sc.to.x} y2={sc.to.y} stroke={sc.color ?? "#2A312D"} strokeWidth={sc.width} strokeLinecap="round" />
          ))}
          {muscleLayer('secondary')}
          {muscleLayer('primary')}
          {equipment()}
          {pose.motionArrow && (
            <Line x1={pose.motionArrow.from.x} y1={pose.motionArrow.from.y} x2={pose.motionArrow.to.x} y2={pose.motionArrow.to.y} stroke={LIME} strokeWidth={2} strokeDasharray="4 4" strokeOpacity={0.85} markerEnd="url(#arrow)" />
          )}
          <G stroke={INK} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round">
            {seg(pose.neck, pose.hip, 'spine')}
            {seg(pose.shoulderL, pose.shoulderR, 'sh')}
            {seg(pose.shoulderL, pose.elbowL, 'ul')}
            {seg(pose.elbowL, pose.wristL, 'fl')}
            {seg(pose.shoulderR, pose.elbowR, 'ur')}
            {seg(pose.elbowR, pose.wristR, 'fr')}
            {seg(pose.hip, pose.kneeL, 'tl')}
            {seg(pose.kneeL, pose.ankleL, 'sl2')}
            {seg(pose.hip, pose.kneeR, 'tr')}
            {seg(pose.kneeR, pose.ankleR, 'sr2')}
          </G>
          <Circle cx={pose.head.x} cy={pose.head.y} r={10.5} fill="#101311" stroke={INK} strokeWidth={3.5} />
          {[pose.shoulderL, pose.shoulderR, pose.elbowL, pose.elbowR, pose.hip, pose.kneeL, pose.kneeR].map((pt, i) => (
            <Circle key={i} cx={pt.x} cy={pt.y} r={3.4} fill={LIME} />
          ))}
        </Svg>
  );
});

export const StickFigure: React.FC<{
  exercise: Exercise;
  aspect?: 'square' | 'vertical';
  controls?: boolean;
  autoPlay?: boolean;
  externalProgress?: number;
  overlayText?: string;
  captionText?: string;
  maxHeight?: number;
  /** Hide the coarse muscle overlay and legend (used where the anatomical muscle panel is shown instead). */
  hideMuscles?: boolean;
}> = ({ exercise, aspect = 'square', controls = true, autoPlay = true, externalProgress, overlayText, captionText, maxHeight, hideMuscles = false }) => {
  const [playing, setPlaying] = useState(autoPlay);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<'front' | 'side'>('front');
  const [progress, setProgress] = useState(0);
  const hasSideView = !!exercise.sidePoses && exercise.sidePoses.length > 0;
  useEffect(() => setView('front'), [exercise.id]);
  const activePoses = view === 'side' && hasSideView ? exercise.sidePoses! : exercise.poses;
  const progressRef = useRef(0);
  const [runId, setRunId] = useState(0);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => setPlaying(autoPlay), [autoPlay, exercise.id]);
  useEffect(() => {
    if (typeof externalProgress === 'number' || !playing) return;
    // React Native's Animated timing loop drives a 0..1 value; each change updates the figure.
    const cycle = 3600 / speed;
    let stopped = false;
    const id = anim.addListener(({ value }) => {
      progressRef.current = value % 1;
      setProgress(value % 1);
    });
    const run = (from: number) => {
      anim.setValue(from);
      Animated.timing(anim, { toValue: 1, duration: Math.max(50, (1 - from) * cycle), easing: Easing.linear, useNativeDriver: false }).start(
        ({ finished }) => {
          if (finished && !stopped) run(0);
        },
      );
    };
    run(progressRef.current);
    return () => {
      stopped = true;
      anim.stopAnimation();
      anim.removeListener(id);
    };
  }, [playing, speed, externalProgress, anim, runId]);

  const effView: ViewAngle = view === 'side' && hasSideView ? 'side' : 'front';
  const roles = useMemo(() => (hideMuscles ? new Map<MuscleId, MuscleRole>() : muscleRoleMap(resolveMuscles(exercise))), [exercise, hideMuscles]);
  const [selected, setSelected] = useState<MuscleId | null>(null);
  useEffect(() => setSelected(null), [exercise.id]);
  const toggleMuscle = useCallback((id: MuscleId) => setSelected((cur) => (cur === id ? null : id)), []);
  const p = typeof externalProgress === 'number' ? externalProgress : progress;
  const pose: StickPose = interpolatePose(activePoses, p);
  const vertical = aspect === 'vertical';

  return (
    <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: '#101311', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' }}>
        <RNText numberOfLines={1} style={{ color: INK, fontFamily: fonts.bodySemi, fontSize: 12, flex: 1 }}>{pose.label}</RNText>
        <RNText style={{ color: LIME, fontFamily: fonts.mono, fontSize: 11.5 }}>{pose.phase} · {Math.round(p * 100)}%</RNText>
      </View>
      {controls && hasSideView && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 8, backgroundColor: '#151917', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' }}>
          {(['front', 'side'] as const).map((v) => (
            <Pressable key={v} onPress={() => { tap(); setView(v); }} accessibilityRole="button" accessibilityState={{ selected: view === v }}
              style={{ minHeight: 34, paddingHorizontal: 18, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: view === v ? LIME : 'transparent' }}>
              <RNText style={{ color: view === v ? '#0B0D0C' : '#929B94', fontFamily: fonts.bodyBold, fontSize: 12.5 }}>{v === 'front' ? 'Front view' : 'Side view'}</RNText>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ aspectRatio: vertical ? 9 / 16 : 1, width: '100%', maxHeight, alignSelf: 'center' }}>
        <Stage pose={pose} vertical={vertical} frame={Math.floor(p * 60)} view={effView} roles={roles} selected={selected} onSelect={toggleMuscle} />
        {overlayText ? (
          <View style={{ position: 'absolute', top: 14, left: 14, right: 14, alignItems: 'center' }}>
            <RNText style={{ backgroundColor: LIME, color: '#0B0D0C', fontFamily: fonts.displayBold, fontSize: 12, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' }}>{overlayText}</RNText>
          </View>
        ) : null}
        {captionText ? (
          <View style={{ position: 'absolute', bottom: 14, left: 14, right: 14, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
            <RNText style={{ color: INK, fontFamily: fonts.bodySemi, fontSize: 12, textAlign: 'center' }}>{captionText}</RNText>
          </View>
        ) : null}
      </View>
      {controls && roles.size > 0 && (
        <MuscleLegend roles={roles} selected={selected} onSelect={toggleMuscle} onClear={() => setSelected(null)} />
      )}
      {controls && (
        <View style={{ padding: 12, gap: 10, backgroundColor: '#151917', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => { tap(); setPlaying((v) => !v); }} accessibilityRole="button" accessibilityLabel={playing ? 'Pause animation' : 'Play animation'}
                style={{ minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: LIME, paddingHorizontal: 14, borderRadius: 10 }}>
                <Ionicons name={playing ? 'pause' : 'play'} size={14} color="#0B0D0C" />
                <RNText style={{ color: '#0B0D0C', fontFamily: fonts.bodyBold, fontSize: 12.5 }}>{playing ? 'Pause' : 'Play'}</RNText>
              </Pressable>
              <Pressable onPress={() => { tap(); progressRef.current = 0; setProgress(0); setPlaying(true); setRunId((n) => n + 1); }} accessibilityRole="button" accessibilityLabel="Replay animation"
                style={{ minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}>
                <Ionicons name="refresh" size={14} color={INK} />
                <RNText style={{ color: INK, fontFamily: fonts.bodySemi, fontSize: 12.5 }}>Replay</RNText>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {[0.5, 1, 1.5, 2].map((s) => (
                <Pressable key={s} onPress={() => { tap(); setSpeed(s); }} hitSlop={4} style={{ paddingHorizontal: 8, paddingVertical: 12, minWidth: 40, alignItems: 'center', borderRadius: 8, backgroundColor: speed === s ? 'rgba(255,255,255,0.14)' : 'transparent' }}>
                  <RNText style={{ color: speed === s ? LIME : '#929B94', fontFamily: fonts.mono, fontSize: 11.5 }}>{s}x</RNText>
                </Pressable>
              ))}
            </View>
          </View>
          <Scrubber value={p} onChange={(v) => { setPlaying(false); progressRef.current = v; setProgress(v); }} />
        </View>
      )}
    </View>
  );
};

/** Touch-draggable scrub bar. */
const Scrubber: React.FC<{ value: number; onChange: (v: number) => void }> = ({ value, onChange }) => {
  const [w, setW] = useState(1);
  const set = (x: number) => onChange(Math.max(0, Math.min(0.99, x / w)));
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width || 1)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(e) => set(e.nativeEvent.locationX)}
      onResponderMove={(e) => set(e.nativeEvent.locationX)}
      accessibilityRole="adjustable"
      accessibilityLabel="Scrub exercise movement phase"
      style={{ height: 28, justifyContent: 'center' }}
    >
      <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)' }}>
        <View style={{ width: `${value * 100}%`, height: '100%', borderRadius: 3, backgroundColor: LIME }} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: `${value * 100}%`, marginLeft: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: LIME, borderWidth: 3, borderColor: '#151917' }} />
    </View>
  );
};

/** Primary / Secondary chips with muscle names; selecting a name (or a shape) shows an info card. */
const MuscleLegend: React.FC<{ roles: Map<MuscleId, MuscleRole>; selected: MuscleId | null; onSelect: (id: MuscleId) => void; onClear: () => void }> = ({ roles, selected, onSelect, onClear }) => {
  const groups = (['primary', 'secondary'] as const)
    .map((role) => ({ role, ids: [...roles.entries()].filter(([, r]) => r === role).map(([id]) => id) }))
    .filter((g) => g.ids.length > 0);
  const sel = selected ? MUSCLES[selected] : null;
  const selRole = selected ? roles.get(selected) : undefined;
  return (
    <View style={{ padding: 12, gap: 10, backgroundColor: '#151917', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' }}>
      {groups.map(({ role, ids }) => (
        <View key={role} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)' }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: MUSCLE_COLORS[role] }} />
            <RNText style={{ color: INK, fontFamily: fonts.bodyBold, fontSize: 11.5 }}>{role === 'primary' ? 'Primary' : 'Secondary'}</RNText>
          </View>
          {ids.map((id) => {
            const on = selected === id;
            return (
              <Pressable key={id} onPress={() => { tap(); onSelect(id); }} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={4}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: on ? '#FFFFFF' : 'rgba(255,255,255,0.14)', backgroundColor: on ? 'rgba(255,255,255,0.12)' : 'transparent' }}>
                <RNText style={{ color: on ? '#FFFFFF' : '#C8CFC9', fontFamily: fonts.bodySemi, fontSize: 11.5 }}>{MUSCLES[id]?.name ?? id}</RNText>
              </Pressable>
            );
          })}
        </View>
      ))}
      {sel && selRole ? (
        <View style={{ padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#101311', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: MUSCLE_COLORS[selRole] }} />
            <RNText style={{ color: INK, fontFamily: fonts.bodyBold, fontSize: 13, flex: 1 }}>{sel.name}</RNText>
            <Pressable onPress={() => { tap(); onClear(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close muscle info">
              <Ionicons name="close" size={16} color="#929B94" />
            </Pressable>
          </View>
          <RNText style={{ color: MUSCLE_COLORS[selRole], fontFamily: fonts.bodySemi, fontSize: 11.5 }}>{selRole === 'primary' ? 'Primary mover' : 'Secondary mover'}</RNText>
          <RNText style={{ color: '#C8CFC9', fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 }}>{sel.description}</RNText>
        </View>
      ) : null}
    </View>
  );
};

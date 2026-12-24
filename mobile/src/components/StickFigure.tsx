/** Native port of the website's StickFigurePlayer: same poses, same interpolation, rendered with react-native-svg. */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text as RNText, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Marker, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { interpolatePose } from '@shared/utils/fitnessMath';
import type { Exercise, StickPose } from '@shared/types/repwise';
import { fonts } from '@/theme';
import { tap } from './ui';

const LIME = '#B7F36B';
const INK = '#F4F6F2';

const Stage = React.memo(function Stage({ exercise, pose, vertical, frame }: { exercise: Exercise; pose: StickPose; vertical: boolean; frame: number }) {
  const hl = new Set(exercise.highlightZones);
  const gid = `glow-${exercise.id}`;
  const mid = { x: (pose.neck.x + pose.hip.x) / 2, y: (pose.neck.y + pose.hip.y) / 2 };
  const glow = (cx: number, cy: number, r: number, k: string | number) => <Circle key={k} cx={cx} cy={cy} r={r} fill={`url(#${gid})`} />;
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
            <RadialGradient id={gid} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={LIME} stopOpacity={0.32} />
              <Stop offset="100%" stopColor={LIME} stopOpacity={0} />
            </RadialGradient>
            <Marker id="arrow" markerWidth={6} markerHeight={6} refX={4} refY={3} orient="auto">
              <Path d="M0,0 L6,3 L0,6 Z" fill={LIME} />
            </Marker>
          </Defs>
          <Line x1={20} y1={212} x2={220} y2={212} stroke="rgba(244,246,242,0.12)" strokeWidth={1.5} />
          <Line x1={120} y1={16} x2={120} y2={212} stroke="rgba(244,246,242,0.05)" strokeDasharray="3 5" strokeWidth={1} />
          {(hl.has('chest') || hl.has('back')) && glow(mid.x, pose.neck.y + 18, 22, 'c')}
          {hl.has('core') && glow(mid.x, mid.y + 8, 20, 'core')}
          {hl.has('glutes') && glow(pose.hip.x, pose.hip.y, 20, 'g')}
          {(hl.has('quads') || hl.has('hamstrings')) && [glow((pose.hip.x + pose.kneeL.x) / 2, (pose.hip.y + pose.kneeL.y) / 2, 16, 'ql'), glow((pose.hip.x + pose.kneeR.x) / 2, (pose.hip.y + pose.kneeR.y) / 2, 16, 'qr')]}
          {hl.has('shoulders') && [glow(pose.shoulderL.x, pose.shoulderL.y, 14, 'sl'), glow(pose.shoulderR.x, pose.shoulderR.y, 14, 'sr')]}
          {hl.has('arms') && [glow(pose.elbowL.x, pose.elbowL.y, 14, 'al'), glow(pose.elbowR.x, pose.elbowR.y, 14, 'ar')]}
          {hl.has('calves') && [glow((pose.kneeL.x + pose.ankleL.x) / 2, (pose.kneeL.y + pose.ankleL.y) / 2, 14, 'kl'), glow((pose.kneeR.x + pose.ankleR.x) / 2, (pose.kneeR.y + pose.ankleR.y) / 2, 14, 'kr')]}
          {pose.scenery?.map((sc, i) => (
            <Line key={`sc-${i}`} x1={sc.from.x} y1={sc.from.y} x2={sc.to.x} y2={sc.to.y} stroke="#2A312D" strokeWidth={sc.width} strokeLinecap="round" />
          ))}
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
}> = ({ exercise, aspect = 'square', controls = true, autoPlay = true, externalProgress, overlayText, captionText, maxHeight }) => {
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
        <Stage exercise={exercise} pose={pose} vertical={vertical} frame={Math.floor(p * 60)} />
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
                <Pressable key={s} onPress={() => { tap(); setSpeed(s); }} hitSlop={4} style={{ paddingHorizontal: 8, paddingVertical: 8, borderRadius: 8, backgroundColor: speed === s ? 'rgba(255,255,255,0.14)' : 'transparent' }}>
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

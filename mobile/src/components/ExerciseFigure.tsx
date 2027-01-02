/** The demonstration of an exercise: the same 3D figure as on the website (`src/utils/figure`), drawn with react-native-svg. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, PanResponder, Pressable, Text as RNText, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router';
import { FINE_MUSCLE_BY_ID, type FineMuscleId, type MuscleRole } from '@shared/data/anatomy/muscles';
import { SHORT_LABELS } from '@shared/data/anatomy/body';
import { FIGURE_VIEWS, ROLE_COLOURS, figureOf, muscleAt, poseAt, stageOf, turnCamera, viewShowing, type Box, type Camera, type Figure, type FigureView, type Shape } from '@shared/utils/figure/index';
import type { Exercise } from '@shared/types/repwise';
import { fonts } from '@/theme';
import { tap } from './ui';

const LIME = '#B7F36B', INK = '#F4F6F2', MUTED = '#929B94', STAGE = '#101311', BAR = '#151917', LINE = 'rgba(255,255,255,0.08)';
const TICK_MS = 50, TURN_MS = 340;
/** Pictures are worked out once and then reused: 20 for every second at normal speed, and no more than this many in all. */
const MOST = 150;
const ROLES: ReadonlyArray<{ role: MuscleRole; title: string; one: string }> = [
  { role: 'primary', title: 'Primary', one: 'Primary mover' },
  { role: 'secondary', title: 'Secondary', one: 'Secondary mover' },
  { role: 'stabiliser', title: 'Stabilising', one: 'Stabiliser' },
];

let made = 0;
/** The shapes as SVG elements. A new drawing gets a new `id`, so that react-native-svg really redraws it (it kept old frames on iPhones). */
export const FigureSvg = React.memo(function FigureSvg({ shapes, box, size }: { shapes: readonly Shape[]; box: Box; size?: number }) {
  const id = useMemo(() => `f${++made}_`, [shapes]);
  return (
    <Svg key={id} width={size ?? '100%'} height={size ?? '100%'} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}>
      <Defs>
        {shapes.map((s, i) => (s.fill && typeof s.fill === 'object' ? (
          <LinearGradient key={i} id={`${id}${i}`} gradientUnits="userSpaceOnUse" x1={s.fill.x1} y1={s.fill.y1} x2={s.fill.x2} y2={s.fill.y2}>
            {s.fill.stops.map((c, j, all) => <Stop key={j} offset={j / (all.length - 1)} stopColor={c} />)}
          </LinearGradient>
        ) : null))}
      </Defs>
      {shapes.map((s, i) => (
        <Path key={i} d={s.d} fill={!s.fill ? 'none' : typeof s.fill === 'string' ? s.fill : `url(#${id}${i})`} stroke={s.stroke ?? 'none'} strokeWidth={s.stroke ? s.sw ?? 1 : 0} strokeLinecap="round" strokeLinejoin="round" opacity={s.opacity ?? 1} />
      ))}
    </Svg>
  );
});

export interface ExerciseFigureProps {
  exercise: Exercise;
  aspect?: 'square' | 'vertical';
  controls?: boolean;
  autoPlay?: boolean;
  /** 0-1, set from outside (the timeline of the studio). */
  externalProgress?: number;
  overlayText?: string;
  captionText?: string;
  maxHeight?: number;
  /** List the muscles under the figure. Pass false where the anatomical panel does that; the figure itself always lights them. */
  legend?: boolean;
}

export const ExerciseFigure: React.FC<ExerciseFigureProps> = (props) => {
  const figure = figureOf(props.exercise), [speed, setSpeed] = useState(1);
  if (!figure) return <View style={{ borderCurve: 'continuous', borderRadius: 16, backgroundColor: STAGE, padding: 24, minHeight: 160, alignItems: 'center', justifyContent: 'center' }}><RNText style={{ color: MUTED, fontFamily: fonts.body, fontSize: 13, textAlign: 'center' }}>There is no demonstration for this exercise yet.</RNText></View>;
  return <Player key={props.exercise.id} {...props} figure={figure} speed={speed} setSpeed={setSpeed} />;
};

const Player: React.FC<ExerciseFigureProps & { figure: Figure; speed: number; setSpeed: (s: number) => void }> = ({ exercise, figure, aspect = 'square', controls = true, autoPlay = true, externalProgress, overlayText, captionText, maxHeight, legend = true, speed, setSpeed }) => {
  const focused = useIsFocused();
  const [still, setStill] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(autoPlay);
  // Counts repetitions. They differ a little from each other, so short ones are shown three times before they start over and long ones once.
  const [clock, setClock] = useState(autoPlay ? 0 : figure.peak);
  const steps = Math.min(MOST, Math.max(24, Math.round(figure.repMs / TICK_MS))), reps = Math.min(3, Math.max(1, Math.floor(MOST / steps)));
  const [view, setView] = useState<FigureView>('angle');
  const [camera, setCamera] = useState<Camera>(figure.cameras.angle);
  const [turned, setTurned] = useState(false), [turning, setTurning] = useState(false);
  const [selected, setSelected] = useState<FineMuscleId | null>(null);
  const [width, setWidth] = useState(0);
  const turn = useRef<{ from: Camera; to: Camera; at: number } | null>(null);
  const external = typeof externalProgress === 'number', tall = aspect === 'vertical', listed = controls && legend;
  const height = width ? Math.min(tall ? (width * 16) / 9 : width, maxHeight ?? (tall ? Infinity : 300)) : 0;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((v) => { if (!alive) return; setStill(v); if (v && autoPlay) { setPlaying(false); setClock(figure.peak); } });
    return () => { alive = false; };
  }, [autoPlay, figure]);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } setPlaying(autoPlay && !still); }, [autoPlay]); // eslint-disable-line react-hooks/exhaustive-deps

  // It rests on screens that are not in front; the tabs stay mounted behind each other.
  const moving = playing && !external && still !== null;
  useEffect(() => {
    if (!focused || (!moving && !turning)) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now(), dt = Math.min(200, now - last);
      last = now;
      if (moving) setClock((p) => (p + (dt * speed) / figure.repMs) % reps);
      const t = turn.current;
      if (t) {
        t.at = Math.min(1, t.at + dt / TURN_MS);
        setCamera(turnCamera(t.from, t.to, 1 - (1 - t.at) ** 3));
        if (t.at >= 1) { turn.current = null; setTurning(false); }
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [focused, moving, turning, speed, figure, reps]);

  const look = (v: FigureView) => {
    setView(v);
    setTurned(true);
    if (still) { setCamera(figure.cameras[v]); return; }
    turn.current = { from: camera, to: figure.cameras[v], at: 0 };
    setTurning(true);
  };

  // Only a sideways drag turns the figure; everything else scrolls the page.
  const dragged = useRef(0), lastTurn = useRef(0), finger = useRef<{ x: number; y: number } | null>(null);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
    onPanResponderGrant: (_, g) => { dragged.current = g.dx; turn.current = null; setTurning(false); setTurned(true); setView('angle'); },
    onPanResponderMove: (_, g) => {
      const now = Date.now();
      if (now - lastTurn.current < 33) return;
      lastTurn.current = now;
      const d = g.dx - dragged.current;
      dragged.current = g.dx;
      setCamera((c) => ({ ...c, yaw: c.yaw + d * 0.7 }));
    },
    onPanResponderTerminationRequest: () => false,
  }), []);

  // ---- the picture
  const at = external ? externalProgress : clock, share = at % 1, step = Math.round(at * steps) % (steps * reps);
  const ratio = height ? width / height : 1, scene = `${camera.yaw.toFixed(1)}|${camera.pitch.toFixed(1)}|${selected}|${ratio.toFixed(3)}`, frames = useRef<{ scene: string; made: Map<number, ReturnType<typeof stageOf>> }>({ scene: '', made: new Map() });
  if (frames.current.scene !== scene) frames.current = { scene, made: new Map() };
  let picture = frames.current.made.get(step);
  if (!picture && height) frames.current.made.set(step, (picture = stageOf(figure, step / steps, camera, ratio, { tall, selected, merge: true, reps })));
  const now = poseAt(figure.motion, at, reps).body;

  const groups = useMemo(() => ROLES.map((g) => ({ ...g, ids: [...figure.roles].filter(([, r]) => r === g.role).map(([id]) => id) })).filter((g) => g.ids.length > 0), [figure]);
  const choose = (id: FineMuscleId | null) => {
    const next = id && id !== selected ? id : null;
    setSelected(next);
    const better = next && viewShowing(figure, next, camera, at);
    if (better) look(better);
  };
  const role = selected ? figure.roles.get(selected) : undefined;
  const stage = picture ? <FigureSvg shapes={picture.shapes} box={picture.box} /> : null;

  return (
    <View testID="exercise-figure" style={{ borderCurve: 'continuous', borderRadius: 16, overflow: 'hidden', backgroundColor: STAGE, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: LINE }}>
        <RNText numberOfLines={1} style={{ color: INK, fontFamily: fonts.bodySemi, fontSize: 12, flex: 1 }}>{now.label}</RNText>
        <RNText style={{ color: LIME, fontFamily: fonts.mono, fontSize: 11.5 }}>{now.phase} · {Math.round(share * 100)}%</RNText>
      </View>
      {controls ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 4, paddingVertical: 8, backgroundColor: BAR, borderBottomWidth: 1, borderBottomColor: LINE }}>
          {FIGURE_VIEWS.map((v) => (
            <Pressable key={v.id} onPress={() => { tap(); look(v.id); }} accessibilityRole="button" accessibilityLabel={v.name} accessibilityState={{ selected: view === v.id }}
              style={{ minHeight: 44, minWidth: 64, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: view === v.id ? LIME : 'transparent' }}>
              <RNText style={{ color: view === v.id ? '#0B0D0C' : MUTED, fontFamily: fonts.bodyBold, fontSize: 12.5 }}>{v.label}</RNText>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={{ width: '100%', height: height || 240 }} {...(controls ? pan.panHandlers : {})}>
        {listed ? (
          <Pressable accessible accessibilityRole="image" accessibilityLabel={`Animated 3D figure doing ${exercise.name}`} style={{ flex: 1 }}
            onPressIn={(e) => { finger.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }; }}
            onPress={() => { const p = finger.current; if (!picture || !p || !width) return; const k = picture.box.w / width; choose(muscleAt(figure, at, camera, picture.box.x + p.x * k, picture.box.y + p.y * k, 11 * k)); }}>
            <View pointerEvents="none" style={{ flex: 1 }}>{stage}</View>
          </Pressable>
        ) : <View accessible accessibilityRole="image" accessibilityLabel={`Animated 3D figure doing ${exercise.name}`} style={{ flex: 1 }}>{stage}</View>}
        {controls && !tall && !turned ? (
          <View pointerEvents="none" style={{ position: 'absolute', right: 12, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name="swap-horizontal" size={13} color={MUTED} />
            <RNText style={{ color: MUTED, fontFamily: fonts.bodySemi, fontSize: 11 }}>Drag to turn</RNText>
          </View>
        ) : null}
        {overlayText ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: 14, left: 14, right: 14, alignItems: 'center' }}>
            <RNText style={{ backgroundColor: LIME, color: '#0B0D0C', fontFamily: fonts.displayBold, fontSize: 12, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' }}>{overlayText}</RNText>
          </View>
        ) : null}
        {captionText ? (
          <View pointerEvents="none" style={{ position: 'absolute', bottom: 14, left: 14, right: 14, backgroundColor: 'rgba(0,0,0,0.7)', borderCurve: 'continuous', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
            <RNText style={{ color: INK, fontFamily: fonts.bodySemi, fontSize: 12, textAlign: 'center' }}>{captionText}</RNText>
          </View>
        ) : null}
      </View>

      {listed && groups.length > 0 ? (
        <View style={{ padding: 12, gap: 10, backgroundColor: BAR, borderTopWidth: 1, borderTopColor: LINE }}>
          {groups.map((g) => (
            <View key={g.role} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 4 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: ROLE_COLOURS[g.role] }} />
                <RNText style={{ color: INK, fontFamily: fonts.bodyBold, fontSize: 11.5 }}>{g.title}</RNText>
              </View>
              {g.ids.map((id) => {
                const on = selected === id;
                return (
                  <Pressable key={id} onPress={() => { tap(); choose(id); }} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={4}
                    style={{ minHeight: 34, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: on ? '#FFFFFF' : 'rgba(255,255,255,0.14)', backgroundColor: on ? 'rgba(255,255,255,0.12)' : 'transparent' }}>
                    <RNText style={{ color: on ? '#FFFFFF' : '#C8CFC9', fontFamily: fonts.bodySemi, fontSize: 11.5 }}>{SHORT_LABELS[id]}</RNText>
                  </Pressable>
                );
              })}
            </View>
          ))}
          {selected && role ? (
            <View accessibilityLiveRegion="polite" style={{ padding: 12, gap: 4, borderCurve: 'continuous', borderRadius: 12, backgroundColor: STAGE, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: ROLE_COLOURS[role] }} />
                <RNText style={{ color: INK, fontFamily: fonts.bodyBold, fontSize: 13, flex: 1 }}>{FINE_MUSCLE_BY_ID[selected].label}</RNText>
                <Pressable onPress={() => { tap(); setSelected(null); }} hitSlop={14} accessibilityRole="button" accessibilityLabel="Close muscle info"><Ionicons name="close" size={16} color={MUTED} /></Pressable>
              </View>
              <RNText style={{ color: '#C8CFC9', fontFamily: fonts.bodySemi, fontSize: 11.5 }}>{ROLES.find((r) => r.role === role)!.one}</RNText>
              <RNText style={{ color: '#C8CFC9', fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 }}>{FINE_MUSCLE_BY_ID[selected].blurb}</RNText>
            </View>
          ) : null}
        </View>
      ) : null}

      {controls ? (
        <View style={{ padding: 12, gap: 10, backgroundColor: BAR, borderTopWidth: 1, borderTopColor: LINE }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => { tap(); setPlaying((v) => !v); }} accessibilityRole="button" accessibilityLabel={playing ? 'Pause animation' : 'Play animation'}
                style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: LIME, paddingHorizontal: 14, borderCurve: 'continuous', borderRadius: 10 }}>
                <Ionicons name={playing ? 'pause' : 'play'} size={14} color="#0B0D0C" />
                <RNText style={{ color: '#0B0D0C', fontFamily: fonts.bodyBold, fontSize: 12.5 }}>{playing ? 'Pause' : 'Play'}</RNText>
              </Pressable>
              <Pressable onPress={() => { tap(); setClock(0); setPlaying(true); }} accessibilityRole="button" accessibilityLabel="Replay animation"
                style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}>
                <Ionicons name="refresh" size={14} color={INK} />
                <RNText style={{ color: INK, fontFamily: fonts.bodySemi, fontSize: 12.5 }}>Replay</RNText>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {[0.5, 1, 1.5, 2].map((s) => (
                <Pressable key={s} onPress={() => { tap(); setSpeed(s); }} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Speed ${s} times`} accessibilityState={{ selected: speed === s }} style={{ paddingHorizontal: 6, paddingVertical: 14, minWidth: 38, alignItems: 'center', borderRadius: 8, backgroundColor: speed === s ? 'rgba(255,255,255,0.14)' : 'transparent' }}>
                  <RNText style={{ color: speed === s ? LIME : MUTED, fontFamily: fonts.mono, fontSize: 11.5 }}>{s}x</RNText>
                </Pressable>
              ))}
            </View>
          </View>
          <Scrubber value={share} label={now.label} onChange={(v) => { setPlaying(false); setClock(v); }} />
        </View>
      ) : null}
    </View>
  );
};

/** Touch-draggable scrub bar. */
const Scrubber: React.FC<{ value: number; label: string; onChange: (v: number) => void }> = ({ value, label, onChange }) => {
  const [w, setW] = useState(1);
  const to = (v: number) => onChange(Math.max(0, Math.min(0.99, v)));
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width || 1)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => to(e.nativeEvent.locationX / w)}
      onResponderMove={(e) => to(e.nativeEvent.locationX / w)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Scrub exercise movement phase"
      accessibilityValue={{ text: label }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => to(value + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))}
      style={{ height: 32, justifyContent: 'center' }}
    >
      <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)' }}>
        <View style={{ width: `${value * 100}%`, height: '100%', borderRadius: 3, backgroundColor: LIME }} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: `${value * 100}%`, marginLeft: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: LIME, borderWidth: 3, borderColor: BAR }} />
    </View>
  );
};

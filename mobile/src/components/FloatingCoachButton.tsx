import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Pressable, useWindowDimensions, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  clampPoint,
  computeBounds,
  DEFAULT_FAB_RATIO,
  fromRatio,
  isDrag,
  parseStoredRatio,
  snapToSide,
  stepWithKey,
  tabPoint,
  toRatio,
  tuckSide,
  TAB_WIDTH,
  type FabRatio,
  type Point,
} from '@shared/utils/fabPosition';
import { loadPref, savePref } from '@/lib/storage';
import { tap } from '@/components/ui';
import { useTheme } from '@/theme';

const SIZE = 56;
const MARGIN = 10;
/** Height of the bottom tab bar (without the safe-area inset): the button never sits on top of it. */
const TAB_BAR = 56;
const PREF_KEY = 'coach_fab_v1';
const TUCK_KEY = 'coach_fab_tucked';
/** First part of the address, so the coach can start with questions about what was on screen. */
const screenOf = (path: string) => (path === '/' ? 'home' : path.startsWith('/training') || path.startsWith('/progress') ? 'progress' : path.split('/')[1] ?? '');

/** Screens where the button would be in the way or has no purpose (the coach itself, live workouts, camera, GPS). */
function isHiddenOn(path: string): boolean {
  return (
    path === '/coach' ||
    path.startsWith('/workout') ||
    path === '/cardio/session' ||
    path === '/nutrition/photo' ||
    path === '/pro' ||
    path === '/onboarding' ||
    path.startsWith('/(auth)') ||
    path === '/login' ||
    path === '/signup'
  );
}

/**
 * Floating, draggable entry point to the existing AI Coach screen. Tapping navigates to `/coach` (the same route the old
 * buttons used); there is no assistant logic here. Dragging uses React Native's PanResponder with Animated native-driver
 * transforms, so it is smooth and does not scroll the content underneath.
 */
export function FloatingCoachButton() {
  const t = useTheme();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const bounds = useMemo(
    () => computeBounds({ width, height }, SIZE, MARGIN, { top: insets.top + 4, right: insets.right, bottom: insets.bottom + TAB_BAR, left: insets.left }),
    [width, height, insets.top, insets.right, insets.bottom, insets.left],
  );
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  const ratio = useRef<FabRatio>(DEFAULT_FAB_RATIO);
  const xy = useRef(new Animated.ValueXY({ x: -200, y: -200 })).current;
  const pos = useRef<Point>({ x: -200, y: -200 });
  const [ready, setReady] = useState(false);
  const [tucked, setTucked] = useState(false);
  const raw = useRef<Point>({ x: 0, y: 0 });
  const [reduceMotion, setReduceMotion] = useState(false);
  const reduceRef = useRef(false);
  reduceRef.current = reduceMotion;
  const scale = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const hidden = isHiddenOn(path);

  useEffect(() => {
    let alive = true;
    Promise.all([loadPref(PREF_KEY), loadPref(TUCK_KEY)]).then(([saved, away]) => {
      if (!alive) return;
      setTucked(away === '1');
      const stored = parseStoredRatio(saved);
      if (stored) ratio.current = stored;
      setReady(true);
    });
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduceMotion(v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  const place = useCallback(
    (p: Point, animate: boolean) => {
      pos.current = p;
      if (animate && !reduceRef.current) {
        Animated.spring(xy, { toValue: p, useNativeDriver: true, speed: 22, bounciness: 5 }).start();
      } else {
        xy.setValue(p);
      }
    },
    [xy],
  );

  // Rotation, split-screen and safe-area changes: re-place from the saved ratio (never overwrites the saved choice).
  useEffect(() => {
    if (!ready) return;
    place(fromRatio(ratio.current, bounds), false);
  }, [ready, bounds, place]);

  // A soft attention pulse, off when the person prefers reduced motion.
  useEffect(() => {
    if (reduceMotion || hidden) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 3600, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, hidden, pulse]);

  const commit = useCallback(
    (p: Point, snap: boolean) => {
      const b = boundsRef.current;
      const final = snap ? snapToSide(p, b) : clampPoint(p, b);
      ratio.current = toRatio(final, b);
      place(final, true);
      void savePref(PREF_KEY, JSON.stringify(ratio.current));
    },
    [place],
  );

  const open = useCallback(() => {
    tap();
    router.push({ pathname: '/coach', params: { from: screenOf(path) } });
  }, [router, path]);
  const tuck = useCallback((v: boolean) => {
    tap();
    setTucked(v);
    void savePref(TUCK_KEY, v ? '1' : null);
  }, []);
  const openRef = useRef(open);
  openRef.current = open;

  const gesture = useRef({ origin: { x: 0, y: 0 } as Point, moved: false });
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // Nothing underneath (scroll views, sheets) may steal the gesture mid-drag.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          gesture.current = { origin: { ...pos.current }, moved: false };
          xy.stopAnimation();
          Animated.spring(scale, { toValue: 0.94, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
        },
        onPanResponderMove: (_e, g) => {
          const s = gesture.current;
          if (!s.moved) {
            if (!isDrag(g.dx, g.dy, 8)) return;
            s.moved = true;
            Animated.spring(scale, { toValue: 1.08, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
          }
          raw.current = { x: s.origin.x + g.dx, y: s.origin.y + g.dy };
          const p = clampPoint(raw.current, boundsRef.current);
          pos.current = p;
          xy.setValue(p);
        },
        onPanResponderRelease: () => {
          Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 4 }).start();
          if (gesture.current.moved) {
            commit(pos.current, true);
            if (tuckSide(raw.current, boundsRef.current)) tuck(true);
          } else openRef.current(); // a tap, not a drag
        },
        onPanResponderTerminate: () => {
          Animated.spring(scale, { toValue: 1, useNativeDriver: true }).start();
          if (gesture.current.moved) commit(pos.current, true);
        },
      }),
    [xy, scale, commit, tuck],
  );

  if (hidden || !ready) return null;

  if (tucked) {
    const p = tabPoint(fromRatio(ratio.current, bounds), bounds, SIZE, MARGIN);
    const left = p.x <= bounds.minX;
    return (
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40, elevation: 40 }}>
        <Pressable
          onPress={() => tuck(false)}
          hitSlop={{ left: 12, right: 12, top: 4, bottom: 4 }}
          accessibilityRole="button"
          accessibilityLabel="Show the AI Coach button"
          style={{
            position: 'absolute', left: p.x, top: p.y, width: TAB_WIDTH, height: SIZE, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent,
            ...(left ? { borderTopRightRadius: 12, borderBottomRightRadius: 12 } : { borderTopLeftRadius: 12, borderBottomLeftRadius: 12 }),
          }}
        >
          <Ionicons name={left ? 'chevron-forward' : 'chevron-back'} size={16} color={t.onAccent} />
        </Pressable>
      </View>
    );
  }

  const nudge = (dx: number, dy: number) => {
    const key = dx < 0 ? 'ArrowLeft' : dx > 0 ? 'ArrowRight' : dy < 0 ? 'ArrowUp' : 'ArrowDown';
    const next = stepWithKey(pos.current, key, 56);
    if (next) commit(next, false);
  };

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40, elevation: 40 }}>
      <Animated.View
        {...responder.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel="Open AI Coach"
        accessibilityHint="Double tap to open. Drag to move it, or push it past the edge to tuck it away."
        accessibilityActions={[
          { name: 'activate', label: 'Open AI Coach' },
          { name: 'moveLeft', label: 'Move button left' },
          { name: 'moveRight', label: 'Move button right' },
          { name: 'moveUp', label: 'Move button up' },
          { name: 'moveDown', label: 'Move button down' },
          { name: 'tuck', label: 'Tuck button away' },
        ]}
        onAccessibilityAction={(e) => {
          const a = e.nativeEvent.actionName;
          if (a === 'activate') open();
          else if (a === 'moveLeft') nudge(-1, 0);
          else if (a === 'moveRight') nudge(1, 0);
          else if (a === 'moveUp') nudge(0, -1);
          else if (a === 'moveDown') nudge(0, 1);
          else if (a === 'tuck') tuck(true);
        }}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: SIZE,
          height: SIZE,
          transform: [{ translateX: xy.x }, { translateY: xy.y }, { scale }],
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: SIZE,
            height: SIZE,
            borderRadius: SIZE / 2,
            backgroundColor: t.accent,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
          }}
        />
        <View
          style={{
            width: SIZE,
            height: SIZE,
            borderRadius: SIZE / 2,
            backgroundColor: t.accent,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: t.accent,
            shadowOpacity: 0.55,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 4 },
            elevation: 8,
            borderWidth: 1,
            borderColor: 'rgba(11,13,12,0.15)',
          }}
        >
          <Ionicons name="sparkles" size={24} color={t.onAccent} />
        </View>
      </Animated.View>
    </View>
  );
}

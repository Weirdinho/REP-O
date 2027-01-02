/**
 * The one bottom sheet of the phone app (ui.tsx `Sheet` and `ConfirmSheet` are built on it). Pull it down by the handle, the title, or the content
 * once that is at its top. The rules for when a pull closes the sheet are shared with the web app (utils/sheetGesture).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COAST_MS, exitMs, sheetOffset, shouldDismiss } from '@shared/utils/sheetGesture';
import { radius, useTheme } from '@/theme';

const PAD = 20;

interface Props { visible: boolean; onClose: () => void; header?: React.ReactNode; /** Stays visible under the scrolling content. */ footer?: React.ReactNode; children: React.ReactNode }

/** Keeps showing what was there while it fades out, because the screen usually clears its data in the same moment it closes the sheet. */
export const BottomSheet: React.FC<Props> = (props) => {
  const last = useRef<Props | null>(null), opened = useRef(0), was = useRef(false);
  if (props.visible) { last.current = props; if (!was.current) opened.current += 1; }
  was.current = props.visible;
  return last.current ? <Open key={opened.current} {...last.current} visible={props.visible} /> : null;
};

const Open: React.FC<Props> = ({ visible, onClose, header, footer, children }) => {
  const t = useTheme(), insets = useSafeAreaInsets(), screen = useWindowDimensions();
  const [drag, setDrag] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const y = useRef(new Animated.Value(screen.height)).current;
  const still = useRef(false), height = useRef(400), gripHeight = useRef(40), scrollY = useRef(0), lastScroll = useRef(0), mine = useRef(false), alive = useRef(true), closing = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  const open = useRef(visible);
  open.current = visible;

  useEffect(() => {
    alive.current = true;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((v) => {
      still.current = v;
      if (v) y.setValue(0); else Animated.timing(y, { toValue: 0, duration: 320, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start();
    });
    const ios = Platform.OS === 'ios';
    const subs = [Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboard(true)), Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(false))];
    return () => { alive.current = false; subs.forEach((s) => s.remove()); };
  }, [y]);

  const settle = () => { if (still.current) y.setValue(0); else Animated.spring(y, { toValue: 0, stiffness: 320, damping: 30, mass: 1, useNativeDriver: true }).start(); };
  /** Slides away first, then tells the screen. If the screen keeps the sheet open (it is saving, say), the sheet comes back. */
  const leave = (velocity = 0, from = 0) => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    Animated.timing(y, { toValue: height.current + 40, duration: still.current ? 0 : exitMs(height.current - from, velocity), easing: velocity > 0.2 ? Easing.linear : Easing.in(Easing.ease), useNativeDriver: true }).start(() => {
      close.current();
      setTimeout(() => { closing.current = false; if (alive.current && open.current) settle(); }, 80);
    });
  };
  const act = useRef({ settle, leave });
  act.current = { settle, leave };

  const { pan, list } = useMemo(() => {
    const native = Gesture.Native();
    let zero = 0, touchY = 0, onGrip = false;
    return {
      list: native,
      // Runs together with the list: at the top a pull moves the sheet, anywhere else it scrolls and the sheet stays put.
      pan: Gesture.Pan().runOnJS(true).maxPointers(1).activeOffsetY([-8, 8]).failOffsetX([-14, 14]).simultaneousWithExternalGesture(native)
        .onBegin((e) => { touchY = e.absoluteY; onGrip = e.y <= gripHeight.current; })
        .onStart((e) => {
          // Compared with where the finger landed: the translation can start again from zero here.
          mine.current = !closing.current && (onGrip || (e.absoluteY > touchY && scrollY.current <= 0 && Date.now() - lastScroll.current > COAST_MS));
          zero = e.translationY;
          if (mine.current) { setDrag(true); y.stopAnimation(); }
        })
        .onUpdate((e) => { if (mine.current) y.setValue(sheetOffset(e.translationY - zero)); })
        .onFinalize((e, ok) => {
          if (!mine.current) return;
          mine.current = false; setDrag(false);
          const moved = e.translationY - zero, v = e.velocityY / 1000;
          if (ok && shouldDismiss(moved, height.current, v)) act.current.leave(v, moved); else act.current.settle();
        }),
    };
  }, [y]);

  return (
    // The whole window, behind both system bars: the bottom inset is then paid exactly once, by the sheet below.
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => leave()} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: t.overlay, opacity: y.interpolate({ inputRange: [0, Math.max(1, height.current)], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
          <Pressable style={{ flex: 1 }} onPress={() => leave()} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={{ flex: 1, justifyContent: 'flex-end', paddingTop: insets.top + 12 }}>
          <GestureDetector gesture={pan}>
            <Animated.View
              testID="bottom-sheet"
              onLayout={(e) => { height.current = e.nativeEvent.layout.height; }}
              onAccessibilityEscape={() => leave()}
              style={{ transform: [{ translateY: y }], flexShrink: 1, width: '100%', maxWidth: 640, alignSelf: 'center', backgroundColor: t.surface, borderCurve: 'continuous', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderColor: t.border, borderWidth: 1, borderBottomWidth: 0 }}
            >
              <View onLayout={(e) => { gripHeight.current = e.nativeEvent.layout.height; }} style={{ paddingHorizontal: PAD, paddingBottom: header ? 12 : 4 }}>
                <View style={{ height: 24, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.muted, opacity: 0.5 }} /></View>
                {header}
              </View>
              <GestureDetector gesture={list}>
                <ScrollView
                  style={{ flexGrow: 0, flexShrink: 1 }}
                  scrollEnabled={!drag}
                  bounces={false}
                  overScrollMode="never"
                  scrollEventThrottle={16}
                  onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; lastScroll.current = Date.now(); }}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{ gap: 14, paddingHorizontal: PAD, paddingTop: 2, paddingBottom: keyboard || footer ? 16 : Math.max(PAD, insets.bottom) }}
                >
                  {children}
                </ScrollView>
              </GestureDetector>
              {footer ? <View style={{ paddingHorizontal: PAD, paddingTop: 12, paddingBottom: keyboard ? 12 : Math.max(PAD, insets.bottom), borderTopWidth: 1, borderTopColor: t.border }}>{footer}</View> : null}
              {/* The sheet's colour runs on below the screen edge, so the spring back never shows a strip. */}
              <View pointerEvents="none" style={{ position: 'absolute', top: '100%', left: -1, right: -1, height: 400, backgroundColor: t.surface }} />
            </Animated.View>
          </GestureDetector>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
};

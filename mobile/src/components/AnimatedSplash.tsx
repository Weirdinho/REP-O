import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

const BG = '#0B0D0C';
const FIG = 200; // matches the native splash image width so the hand-over is seamless on iOS
const SCALE = Platform.OS === 'android' ? 0.6 : 1; // Android's native splash image is padded

/** The REPWISE figure (same artwork as assets/splash-icon.png). */
const Figure = ({ size }: { size: number }) => (
  <Svg width={size} height={size} viewBox="0 0 1024 1024" fill="none">
    <Circle cx={512} cy={228} r={81} fill="#F4F6F2" />
    <Path d="M512 330V610" stroke="#F4F6F2" strokeWidth={80} strokeLinecap="round" />
    <Path d="M512 610L346 854M512 610L676 854" stroke="#F4F6F2" strokeWidth={80} strokeLinecap="round" />
    <Path d="M236 412L512 366L788 412" stroke="#B7F36B" strokeWidth={80} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/**
 * Branded launch overlay. The native splash (same figure on the same background) is hidden as soon as this
 * has laid out; the figure then lifts and the wordmark + tagline reveal while the app finishes booting.
 * It fades out the moment `visible` becomes false — there is no minimum display time.
 */
export function AnimatedSplash({ visible, onLayout }: { visible: boolean; onLayout?: () => void }) {
  const lift = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;
  const tag = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [mounted, setMounted] = React.useState(true);

  useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    Animated.parallel([
      Animated.timing(lift, { toValue: 1, duration: 650, easing: ease, useNativeDriver: true }),
      Animated.timing(word, { toValue: 1, duration: 500, delay: 250, easing: ease, useNativeDriver: true }),
      Animated.timing(tag, { toValue: 1, duration: 500, delay: 450, easing: ease, useNativeDriver: true }),
    ]).start();
  }, [lift, word, tag]);

  useEffect(() => {
    if (visible) return;
    Animated.timing(fade, { toValue: 0, duration: 280, useNativeDriver: true }).start(() => setMounted(false));
  }, [visible, fade]);

  if (!mounted) return null;
  const size = FIG * SCALE;
  const rise = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -34] });
  const shrink = lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.78] });
  const rise2 = (v: Animated.Value) => v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, { backgroundColor: BG, opacity: fade, alignItems: 'center', justifyContent: 'center' }]}
      onLayout={onLayout}
      accessibilityLabel="REPWISE"
    >
      <Animated.View style={{ transform: [{ translateY: rise }, { scale: shrink }] }}>
        <Figure size={size} />
      </Animated.View>
      <View style={styles.textWrap} pointerEvents="none">
        <Animated.Text style={[styles.word, { opacity: word, transform: [{ translateY: rise2(word) }] }]}>REPWISE</Animated.Text>
        <Animated.View style={[styles.rule, { opacity: tag, transform: [{ scaleX: tag }] }]} />
        <Animated.Text style={[styles.tag, { opacity: tag, transform: [{ translateY: rise2(tag) }] }]}>EVERY REP, WISER</Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  textWrap: { position: 'absolute', top: '50%', marginTop: 40, alignItems: 'center' },
  word: { color: '#F4F6F2', fontSize: 30, letterSpacing: 6, fontFamily: 'Archivo_800ExtraBold', paddingLeft: 6 },
  rule: { width: 28, height: 2, borderRadius: 1, backgroundColor: '#B7F36B', marginTop: 14, marginBottom: 12 },
  tag: { color: 'rgba(244,246,242,0.6)', fontSize: 11, letterSpacing: 3.2, fontFamily: 'JetBrainsMono_500Medium', paddingLeft: 3 },
});

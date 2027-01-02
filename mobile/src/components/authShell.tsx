/** Shared chrome and small helpers for the sign-in / sign-up / forgot-password screens. */
import React, { useId } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/lib/api';
import { BrandMark, Icon, Text, tap } from '@/components/ui';

export const AUTH_PHOTOS = {
  rack: require('../../assets/welcome/rack-auth.jpg'),
  dumbbells: require('../../assets/welcome/dumbbells-auth.jpg'),
} as const;
const INK = '#0B0D0C';

/** Remembers what was typed as the email while moving between Sign in, Create account and Forgot password (memory only). */
export const authDraft = { email: '' };

/** Which field a server error belongs to, so its message can sit next to that field. Same mapping as the website. */
export function errorField(err: unknown, signup = false): 'email' | 'password' | null {
  if (!(err instanceof ApiError)) return null;
  const field = err.data?.field;
  if (field === 'email' || field === 'password') return field;
  return signup && err.status === 409 ? 'email' : null;
}

export function buzzError(): void {
  if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
}

/** A gym photo that fades into the screen background. */
export const PhotoBackdrop: React.FC<{ photo: keyof typeof AUTH_PHOTOS; height: number; dim?: number }> = ({ photo, height, dim = 0 }) => {
  const id = `fade${useId().replace(/\W/g, '')}`;
  return (
  <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, left: 0, right: 0, height, overflow: 'hidden' }}>
    <Image source={AUTH_PHOTOS[photo]} style={{ width: '100%', height: '100%' }} resizeMode="cover" fadeDuration={200} />
    {dim > 0 ? <View style={[StyleSheet.absoluteFill, { backgroundColor: INK, opacity: dim }]} /> : null}
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={INK} stopOpacity="0.55" />
          <Stop offset="0.3" stopColor={INK} stopOpacity="0.1" />
          <Stop offset="0.72" stopColor={INK} stopOpacity="0.75" />
          <Stop offset="1" stopColor={INK} stopOpacity="1" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  </View>
  );
};

export const LinkText: React.FC<{ title: string; onPress: () => void; disabled?: boolean }> = ({ title, onPress, disabled }) => (
  <Pressable onPress={() => { tap(); onPress(); }} disabled={disabled} accessibilityRole="button" hitSlop={4} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: disabled ? 0.5 : pressed ? 0.6 : 1 })}>
    <Text v="bodyStrong" tone="accent">{title}</Text>
  </Pressable>
);

export const AUTH_BUTTON = { minHeight: 56, borderCurve: 'continuous', borderRadius: 16 } as const;

export const AuthShell: React.FC<{
  title: string;
  subtitle: string;
  photo?: keyof typeof AUTH_PHOTOS;
  /** Long forms give the photo less room so the fields stay on screen. */
  compact?: boolean;
  error?: string | null;
  info?: string | null;
  children: React.ReactNode;
  /** Sits at the bottom of the screen, e.g. the link to the other form. */
  footer?: React.ReactNode;
  /** null: this is the first screen, so there is nothing to go back to and no Back button. */
  onBack?: (() => void) | null;
}> = ({ title, subtitle, photo = 'rack', compact, error, info, children, footer, onBack }) => {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const back = onBack === undefined ? () => (router.canGoBack() ? router.back() : router.replace('/login')) : onBack;
  return (
    // Android draws edge to edge, so the window does not shrink for the keyboard: "padding" makes the room. iOS scrolls the
    // focused field into view by itself through automaticallyAdjustKeyboardInsets.
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: INK }} behavior="padding" enabled={Platform.OS === 'android'}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12) }}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        showsVerticalScrollIndicator={false}
      >
        <PhotoBackdrop photo={photo} height={height * (compact ? 0.36 : 0.52)} dim={compact ? 0.4 : 0} />
        <View style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
            {back ? <Pressable
              onPress={() => { tap(); back(); }}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={({ pressed }) => ({ width: 44, height: 44, marginLeft: -4, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(11,13,12,0.55)' })}
            >
              <Icon name={Platform.OS === 'ios' ? 'chevron-back' : 'arrow-back'} size={22} color="#F4F6F2" />
            </Pressable> : null}
            <BrandMark size={26} />
          </View>

          <View style={{ marginTop: compact ? Math.min(height * 0.06, 52) : Math.min(height * 0.21, 210), gap: 8, marginBottom: 22 }}>
            <Text v="display" accessibilityRole="header" style={{ fontSize: 40, lineHeight: 43, letterSpacing: -1 }}>{title}</Text>
            <Text tone="soft">{subtitle}</Text>
          </View>

          <View style={{ gap: 14 }}>
            {error ? (
              <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ flexDirection: 'row', gap: 10, borderCurve: 'continuous', borderRadius: 16, backgroundColor: '#3A1716', paddingHorizontal: 16, paddingVertical: 12 }}>
                <Icon name="alert-circle-outline" size={19} color="#FFD0CC" />
                <Text v="small" style={{ flex: 1, color: '#FFD0CC' }}>{error}</Text>
              </View>
            ) : null}
            {info ? (
              <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 10, borderCurve: 'continuous', borderRadius: 16, backgroundColor: '#1D2915', paddingHorizontal: 16, paddingVertical: 12 }}>
                <Icon name="checkmark-circle-outline" size={19} color="#DDF8B6" />
                <Text v="small" style={{ flex: 1, color: '#DDF8B6' }}>{info}</Text>
              </View>
            ) : null}
            {children}
          </View>

          {footer ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 6, marginTop: 'auto', paddingTop: 16 }}>{footer}</View> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

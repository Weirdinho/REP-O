import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import { Archivo_700Bold, Archivo_800ExtraBold } from '@expo-google-fonts/archivo';
import { Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from '@expo-google-fonts/manrope';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { CelebrationHost } from '@/components/community/CelebrationHost';
import { AppProvider, useApp } from '@/state/AppContext';
import { BrandMark, Button, Text, ToastHost } from '@/components/ui';
import { AnimatedSplash } from '@/components/AnimatedSplash';
import { SyncRunnerHost } from '@/components/SyncStatus';
import { configurePushHandling, listenForPushTaps } from '@/lib/push';
import { FloatingCoachButton } from '@/components/FloatingCoachButton';
import { isLaunchDestination } from '@/lib/launch';
import { darkPalette, lightPalette } from '@/theme';
import { initMonitoring, withMonitoring } from '@/lib/monitoring';

initMonitoring();
void SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate() {
  const { boot, user, theme, toasts, retryBoot } = useApp();
  // Signed-out screens are always dark (status bar and background included).
  const palette = theme === 'light' && !!user ? lightPalette : darkPalette;
  const [fontsLoaded, fontError] = useFonts({
    Archivo_700Bold,
    Archivo_800ExtraBold,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    JetBrainsMono_500Medium,
  });
  const ready = (fontsLoaded || !!fontError) && boot !== 'loading';

  // The native splash is handed over to the animated overlay (same artwork) once it has laid out and fonts are in,
  // and the overlay leaves the moment the app is ready — no artificial delay.
  const hideNative = () => void SplashScreen.hideAsync().catch(() => {});
  // The splash is the first screen of the app and hands over once: it stays up until the navigator is standing on the screen this
  // person belongs on, so no in-between route or slide is ever visible. The timer is only a safety net; a splash must never get stuck.
  const path = usePathname();
  const arrived = ready && (boot === 'offline' || isLaunchDestination(path, user ? (user.profile.onboardingCompleted ? 'member' : 'new') : 'guest'));
  const [launched, setLaunched] = useState(false);
  useEffect(() => {
    if (launched || !ready) return;
    if (arrived) return setLaunched(true);
    const id = setTimeout(() => setLaunched(true), 1500);
    return () => clearTimeout(id);
  }, [launched, ready, arrived]);
  const splash = <AnimatedSplash visible={!launched} onLayout={fontsLoaded || fontError ? hideNative : undefined} />;
  useEffect(() => {
    if (fontsLoaded || fontError) hideNative();
  }, [fontsLoaded, fontError]);

  const readyForPushTaps = !!user && !!user.profile.onboardingCompleted;
  useEffect(() => {
    configurePushHandling();
    if (!readyForPushTaps) return;
    return listenForPushTaps();
  }, [readyForPushTaps]);

  const wrap = (content: React.ReactNode) => (
    <View style={{ flex: 1, backgroundColor: ready ? palette.bg : '#0B0D0C' }}>
      {content}
      {splash}
    </View>
  );

  if (!ready) return wrap(null);

  if (boot === 'offline') {
    return wrap(
      <View style={{ flex: 1, backgroundColor: palette.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 }}>
        <BrandMark size={40} />
        <Text v="title" style={{ textAlign: 'center' }}>Can’t reach REPWISE</Text>
        <Text tone="muted" style={{ textAlign: 'center' }}>
          Check your internet connection and try again. Your data is safe on the server.
        </Text>
        <Button title="Try again" icon="refresh" onPress={retryBoot} />
      </View>,
    );
  }

  const onboarded = !!user?.profile.onboardingCompleted;

  return wrap(
    <>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bg }, animation: launched ? 'slide_from_right' : 'none' }}>
        <Stack.Screen name="legal/[slug]" />
        <Stack.Protected guard={!user}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={!!user && !onboarded}>
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!!user && onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="workout/[planId]" options={{ gestureEnabled: false, animation: 'slide_from_bottom' }} />
          <Stack.Screen name="plan/edit" options={{ presentation: 'modal' }} />
          <Stack.Screen name="plan/ai" options={{ presentation: 'modal' }} />
          <Stack.Screen name="exercise/[id]" />
          <Stack.Screen name="video/[id]" />
          <Stack.Screen name="progress" />
          <Stack.Screen name="progress/muscle-map" />
          <Stack.Screen name="progress/strength" />
          <Stack.Screen name="training/recommendations" />
          <Stack.Screen name="training/readiness" />
          <Stack.Screen name="training/recovery" />
          <Stack.Screen name="nutrition/plan" />
          <Stack.Screen name="training/weekly-review" />
          <Stack.Screen name="coach" />
          <Stack.Screen name="subscription" />
          <Stack.Screen name="pro" options={{ presentation: 'modal' }} />
          <Stack.Screen name="account" />
          <Stack.Screen name="privacy-data" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="notification-settings" />
          <Stack.Screen name="community/index" />
          <Stack.Screen name="community/challenge/[id]" />
          <Stack.Screen name="community/create" />
          <Stack.Screen name="community/leaderboard-settings" />
          <Stack.Screen name="nutrition/add" />
          <Stack.Screen name="nutrition/goals" />
          <Stack.Screen name="preferences" />
          <Stack.Screen name="security" />
          <Stack.Screen name="nutrition/trends" />
          <Stack.Screen name="learn/index" />
          <Stack.Screen name="learn/[id]" />
          <Stack.Screen name="admin" />
        </Stack.Protected>
      </Stack>
      <SyncRunnerHost />
      {!!user && onboarded && <FloatingCoachButton />}
      {!!user && onboarded && <CelebrationHost userId={user.id} />}
      <ToastHost toasts={toasts} />
    </>,
  );
}

function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider>
          <Gate />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default withMonitoring(RootLayout);

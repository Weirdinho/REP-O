import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFonts } from 'expo-font';
import { Archivo_700Bold, Archivo_800ExtraBold } from '@expo-google-fonts/archivo';
import { Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from '@expo-google-fonts/manrope';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { AppProvider, useApp } from '@/state/AppContext';
import { BrandMark, Button, Text, ToastHost } from '@/components/ui';
import { darkPalette, lightPalette } from '@/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate() {
  const { boot, user, theme, toasts, retryBoot } = useApp();
  const palette = theme === 'light' ? lightPalette : darkPalette;
  const [fontsLoaded, fontError] = useFonts({
    Archivo_700Bold,
    Archivo_800ExtraBold,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    JetBrainsMono_500Medium,
  });
  const ready = (fontsLoaded || !!fontError) && boot !== 'loading';

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: palette.bg }} />;

  if (boot === 'offline') {
    return (
      <View style={{ flex: 1, backgroundColor: palette.bg, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 }}>
        <BrandMark size={40} />
        <Text v="title" style={{ textAlign: 'center' }}>Can’t reach REPWISE</Text>
        <Text tone="muted" style={{ textAlign: 'center' }}>
          Check your internet connection and try again. Your data is safe on the server.
        </Text>
        <Button title="Try again" icon="refresh" onPress={retryBoot} />
      </View>
    );
  }

  const onboarded = !!user?.profile.onboardingCompleted;
  return (
    <>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bg }, animation: 'slide_from_right' }}>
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
          <Stack.Screen name="coach" />
          <Stack.Screen name="subscription" />
          <Stack.Screen name="account" />
          <Stack.Screen name="nutrition/add" />
          <Stack.Screen name="nutrition/goals" />
          <Stack.Screen name="nutrition/trends" />
          <Stack.Screen name="learn/index" />
          <Stack.Screen name="learn/[id]" />
          <Stack.Screen name="admin" />
        </Stack.Protected>
      </Stack>
      <ToastHost toasts={toasts} />
    </>
  );
}

export default function RootLayout() {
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

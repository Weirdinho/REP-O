import React, { useSyncExternalStore } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme';
import { consentLoaded, getConsent, isTelemetryConfigured, setConsent, subscribeTelemetry } from '@/lib/telemetry';

/** One-time choice about usage analytics and crash reports. Shown only when the operator configured them. */
export function ConsentSheet() {
  const key = useSyncExternalStore(subscribeTelemetry, () => `${consentLoaded()}|${getConsent()}|${isTelemetryConfigured()}`);
  const [loaded, choice, configured] = key.split('|');
  const palette = useTheme();
  if (loaded !== 'true' || choice !== 'null' || configured !== 'true') return null;
  return (
    <Modal transparent animationType="slide" visible onRequestClose={() => setConsent(false)}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <View style={{ backgroundColor: palette.surface, padding: 20, paddingBottom: 32, gap: 12, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
          <Text v="title">Help improve REPWISE?</Text>
          <Text tone="muted">
            We can record which features are used and send crash reports. Never your workout notes, food entries, measurements,
            messages or payment details. You can change this any time in Profile, Privacy and data.
          </Text>
          <Pressable accessibilityRole="link" onPress={() => router.push('/legal/privacy')} hitSlop={8}>
            <Text tone="muted" style={{ textDecorationLine: 'underline' }}>Read the Privacy Policy</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button title="No thanks" variant="secondary" onPress={() => setConsent(false)} /></View>
            <View style={{ flex: 1 }}><Button title="Allow" onPress={() => setConsent(true)} /></View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

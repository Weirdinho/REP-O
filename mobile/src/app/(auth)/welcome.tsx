import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/AppContext';
import { BrandMark, Button, Text } from '@/components/ui';
import { AUTH_BUTTON, LinkText, PhotoBackdrop } from '@/components/authShell';

/**
 * The app's front door when nobody is signed in: one screen, no scrolling. Same photo and layout as the sign-in screen so the
 * two read as one place. Pricing and the product tour live on the public website and inside the app.
 */
export default function Welcome() {
  const { exercises, pricing } = useApp();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <View style={{ flex: 1, backgroundColor: '#0B0D0C' }}>
      <PhotoBackdrop photo="rack" height={height * 0.76} />
      <View style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 24, paddingTop: insets.top + 8, paddingBottom: Math.max(insets.bottom, 12) }}>
        <View style={{ minHeight: 44, justifyContent: 'center' }}><BrandMark /></View>
        <View style={{ marginTop: 'auto', gap: 12 }}>
          <Text v="display" accessibilityRole="header" style={{ fontSize: 54, lineHeight: 54, letterSpacing: -1.6 }}>Train with intent.</Text>
          <Text tone="soft" style={{ fontSize: 17, lineHeight: 26 }}>
            {exercises.length > 0 ? `${exercises.length} animated exercise guides` : 'Animated exercise guides'}, fast set logging, and an AI coach that works from your own training.
          </Text>
        </View>
        <View style={{ gap: 12, marginTop: 26 }}>
          <Button title="Create free account" onPress={() => router.push('/signup')} style={AUTH_BUTTON} />
          <Button title="I already have an account" variant="secondary" onPress={() => router.push('/login')} style={{ ...AUTH_BUTTON, backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 0 }} />
        </View>
        {pricing.trialDays > 0 ? (
          <View style={{ alignItems: 'center', marginTop: 6 }}>
            <LinkText title={`Start with a ${pricing.trialDays}-day Pro trial`} onPress={() => router.push('/signup?trial=1')} />
          </View>
        ) : null}
        <Text v="caption" tone="muted" style={{ textAlign: 'center', paddingVertical: 8 }}>
          <Text v="caption" tone="muted" accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'terms' } })}>Terms</Text>
          {'     '}
          <Text v="caption" tone="muted" accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'privacy' } })}>Privacy</Text>
        </Text>
      </View>
    </View>
  );
}

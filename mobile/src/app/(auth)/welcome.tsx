import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/AppContext';
import { BrandMark, Button, Icon, Row, Text, type IconName } from '@/components/ui';

/**
 * The app's front door when nobody is signed in: one immersive screen (no scrolling, no website chrome).
 * Pricing and the long product tour live on the public website and inside the app.
 */
export default function Welcome() {
  const { exercises, pricing } = useApp();
  const insets = useSafeAreaInsets();
  const chips: Array<[IconName, string]> = [
    ['barbell-outline', exercises.length > 0 ? `${exercises.length} exercises` : 'Exercise library'],
    ['stats-chart-outline', 'Progress & PRs'],
    ['sparkles-outline', 'AI coach'],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: '#0B0D0C' }}>
      <Image
        source={require('../../../assets/welcome/hero.jpg')}
        accessibilityLabel="Minimalist strength training studio with barbell rack"
        style={[StyleSheet.absoluteFill, { opacity: 0.85 }]}
        resizeMode="cover"
      />
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0B0D0C" stopOpacity="0.55" />
            <Stop offset="0.35" stopColor="#0B0D0C" stopOpacity="0.05" />
            <Stop offset="0.62" stopColor="#0B0D0C" stopOpacity="0.88" />
            <Stop offset="1" stopColor="#0B0D0C" stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#fade)" />
      </Svg>

      <View style={{ flex: 1, paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) + 8, paddingHorizontal: 20 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <BrandMark />
          <Button title="Sign in" variant="ghost" small onPress={() => router.push('/login')} />
        </Row>

        <View style={{ flex: 1 }} />

        <View style={{ gap: 14 }}>
          <Text v="caption" style={{ color: '#B7F36B', letterSpacing: 1.6 }}>STRENGTH TRAINING, DONE PROPERLY</Text>
          <Text v="display" accessibilityRole="header" style={{ fontSize: 44, lineHeight: 46, color: '#F4F6F2' }}>Train with intent.</Text>
          <Text style={{ color: '#C8CFC9' }}>
            Animated form guides, fast set logging and an AI coach that works from your own training.
          </Text>
          <Row style={{ flexWrap: 'wrap', gap: 8 }}>
            {chips.map(([icon, label]) => (
              <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(255,255,255,0.06)' }}>
                <Icon name={icon} size={14} color="#B7F36B" />
                <Text v="caption" style={{ color: '#E6EAE6' }}>{label}</Text>
              </View>
            ))}
          </Row>
        </View>

        <View style={{ gap: 10, marginTop: 22 }}>
          <Button title="Create free account" icon="arrow-forward" onPress={() => router.push('/signup')} />
          <Button title="I already have an account" variant="secondary" onPress={() => router.push('/login')} />
          {pricing.trialDays > 0 ? (
            <Pressable accessibilityRole="link" onPress={() => router.push('/signup?trial=1')} hitSlop={8} style={{ alignItems: 'center', minHeight: 36, justifyContent: 'center' }}>
              <Text v="small" style={{ color: '#B7F36B' }}>Or start a {pricing.trialDays}-day Pro trial</Text>
            </Pressable>
          ) : null}
          <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>
            <Text v="caption" tone="muted" accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'terms' } })}>Terms</Text>
            {'  ·  '}
            <Text v="caption" tone="muted" accessibilityRole="link" onPress={() => router.push({ pathname: '/legal/[slug]', params: { slug: 'privacy' } })}>Privacy</Text>
          </Text>
        </View>
      </View>
    </View>
  );
}

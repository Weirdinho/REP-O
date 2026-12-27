import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { BrandMark, Button, Card, Chip, ChipRow, Icon, Row, Screen, Segmented, Text, type IconName } from '@/components/ui';
import { StickFigure } from '@/components/StickFigure';
import { calculateSubscriptionDisplay } from '@shared/utils/fitnessMath';

const DEMOS = [
  { id: 'barbell-back-squat', label: 'Back Squat' },
  { id: 'barbell-bench-press', label: 'Bench Press' },
  { id: 'pull-up', label: 'Strict Pull-Up' },
  { id: 'romanian-deadlift', label: 'Romanian Deadlift' },
  { id: 'kettlebell-swing', label: 'Kettlebell Swing' },
];

const FREE = ['Core stick-figure exercise library', 'Up to 3 saved workout plans', 'Live workout logging & rest timer', 'Body weight & basic progress history', 'Basic food, calorie, macro and water tracking'];
const PRO = ['Unlimited AI & custom workout plans', 'Full exercise database & Pro movement breakdowns', 'REPWISE AI personal fitness coach', 'Advanced volume, 1RM & measurement analytics', 'Barcode scanning, saved meals, copy day & pantry matching'];

const Bullets: React.FC<{ items: string[] }> = ({ items }) => (
  <View style={{ gap: 8 }}>
    {items.map((i) => (
      <Row key={i} style={{ alignItems: 'flex-start' }}>
        <Icon name="checkmark" size={16} color="#B7F36B" />
        <Text v="small" tone="soft" style={{ flex: 1 }}>{i}</Text>
      </Row>
    ))}
  </View>
);

const Feature: React.FC<{ icon: IconName; title: string; body: string }> = ({ icon, title, body }) => (
  <Card style={{ gap: 8 }}>
    <Icon name={icon} size={22} color="#B7F36B" />
    <Text v="heading">{title}</Text>
    <Text v="small" tone="muted">{body}</Text>
  </Card>
);

export default function Welcome() {
  const { exercises, featuredPlan, pricing } = useApp();
  const t = useTheme();
  const [demoId, setDemoId] = useState(DEMOS[0].id);
  const [interval, setInterval] = useState<'monthly' | 'yearly'>('yearly');
  const [currency, setCurrency] = useState<'USD' | 'NGN'>('USD');
  const muscleGroups = new Set(exercises.map((e) => e.muscleGroup)).size;
  const demo = exercises.find((e) => e.id === demoId) ?? exercises[0];
  const price = calculateSubscriptionDisplay(pricing, currency, interval);

  return (
    <Screen edges={['top', 'bottom']} contentStyle={{ gap: 28 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <BrandMark />
        <Button title="Sign in" variant="ghost" small onPress={() => router.push('/login')} />
      </Row>

      <View style={{ gap: 14 }}>
        <Text v="caption" tone="muted">Visual Exercise Education · Adaptive Programming · Personal Tracking</Text>
        <Text v="display" style={{ fontSize: 36, lineHeight: 40 }} accessibilityRole="header">Understand every rep before you lift.</Text>
        <Text tone="muted">
          REPWISE pairs minimalist stick-figure biomechanics with personalized workout planning, live session logging, and AI coaching—built for gym floors and living rooms alike.
        </Text>
        <Button title="Create Free Account" onPress={() => router.push('/signup')} />
        <Row style={{ borderTopWidth: 1, borderTopColor: t.border, paddingTop: 16 }}>
          {[
            [String(muscleGroups || 12), 'Muscle Groups'],
            [String(exercises.length || 22), 'Animated Drills'],
            ['9:16', 'AI Video Studio'],
          ].map(([v, l]) => (
            <View key={l} style={{ flex: 1 }}>
              <Text v="title" style={{ fontFamily: 'JetBrainsMono_500Medium' }}>{v}</Text>
              <Text v="caption" tone="muted">{l}</Text>
            </View>
          ))}
        </Row>
      </View>

      <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: '#151917', minHeight: 260, justifyContent: 'flex-end' }}>
        <Image source={require('../../../assets/welcome/hero.jpg')} accessibilityLabel="Minimalist strength training studio with barbell rack" style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.8 }} resizeMode="cover" />
        <View style={{ padding: 16, gap: 10, backgroundColor: 'rgba(11,13,12,0.65)' }}>
          <Text v="caption" style={{ color: '#B7F36B' }}>Featured Blueprint{featuredPlan ? ` · ${featuredPlan.title}` : ''}</Text>
          <Text v="heading" style={{ color: '#F4F6F2' }}>
            {featuredPlan ? `${featuredPlan.durationMin} min · ${featuredPlan.exercises.length} Compound & Accessory Lifts` : 'Structured strength & hypertrophy sessions'}
          </Text>
          <Button title="Open App" small onPress={() => router.push('/signup')} style={{ alignSelf: 'flex-start' }} />
        </View>
      </View>

      <View style={{ gap: 12 }}>
        <Text v="caption" tone="muted">01. Visual Form Education</Text>
        <Text v="title">Minimalist stick figures built for instant spatial clarity.</Text>
        <Text v="small" tone="muted">
          Instead of noisy gym clips where camera angles hide spinal alignment, REPWISE isolates joint positions, bar paths, and active muscle zones in real time. Scrub any phase or slow down to 0.5x speed.
        </Text>
        <ChipRow>
          {DEMOS.map((d) => <Chip key={d.id} label={d.label} selected={demoId === d.id} onPress={() => setDemoId(d.id)} />)}
        </ChipRow>
        {demo ? <StickFigure exercise={demo} /> : null}
      </View>

      <View style={{ gap: 12 }}>
        <Text v="caption" tone="muted">02. One Connected Ecosystem</Text>
        <Text v="title">From short-form discovery to logged personal records.</Text>
        <Card style={{ gap: 10 }}>
          <Icon name="barbell-outline" size={22} color="#B7F36B" />
          <Text v="heading">Adaptive AI Planner & Active Workout</Text>
          <Text v="small" tone="muted">
            Generate Push/Pull/Legs, Upper/Lower, or Home Bodyweight splits tuned to your equipment and schedule—then execute sets with rest timers and automatic 1RM PR detection.
          </Text>
          <Image source={require('../../../assets/welcome/hypertrophy.jpg')} accessibilityLabel="Matte black dumbbells on slate bench" style={{ height: 160, width: '100%', borderRadius: 12 }} resizeMode="cover" />
        </Card>
        <Feature icon="sparkles-outline" title="AI Content Studio" body="Internal 9:16 short-form video creator turning exercise topics into scripts, stick-figure scenes, timed captions, and Explore feed tutorials." />
      </View>

      <View style={{ gap: 12 }}>
        <Text v="caption" tone="muted">03. Transparent Plans</Text>
        <Text v="title">Start free, upgrade when you want deeper guidance.</Text>
        <Segmented options={[{ value: 'USD', label: 'USD (Stripe)' }, { value: 'NGN', label: 'NGN (Paystack)' }]} value={currency} onChange={(v) => setCurrency(v as 'USD' | 'NGN')} />
        <Segmented options={[{ value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: `Yearly (-${price.savingsPct}%)` }]} value={interval} onChange={(v) => setInterval(v as 'monthly' | 'yearly')} />
        <Card style={{ gap: 14, padding: 20 }}>
          <View>
            <Text v="title">REPWISE Free</Text>
            <Text v="small" tone="muted">For athletes building a consistent baseline</Text>
          </View>
          <Text v="display" style={{ fontFamily: 'JetBrainsMono_500Medium' }}>$0</Text>
          <Bullets items={FREE} />
          <Button title="Get Started Free" variant="secondary" onPress={() => router.push('/signup')} />
        </Card>
        <Card style={{ gap: 14, padding: 20, backgroundColor: '#151917', borderColor: 'rgba(183,243,107,0.5)' }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text v="title" style={{ color: '#F4F6F2' }}>REPWISE Pro</Text>
              <Text v="small" style={{ color: '#929B94' }}>For dedicated lifters & guided progression</Text>
            </View>
            {pricing.trialDays > 0 ? <Text v="caption" style={{ color: '#B7F36B' }}>{pricing.trialDays}-day trial</Text> : null}
          </Row>
          <Row style={{ alignItems: 'baseline' }}>
            <Text v="display" style={{ fontFamily: 'JetBrainsMono_500Medium', color: '#F4F6F2' }}>{price.formatted}</Text>
            <Text v="caption" style={{ color: '#929B94' }}>/ {interval === 'yearly' ? 'year' : 'month'}</Text>
          </Row>
          <Bullets items={PRO} />
          <Button title="Start REPWISE Pro" onPress={() => router.push('/signup?trial=1')} />
        </Card>
      </View>

      <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>© 2026 REPWISE Fitness Technologies</Text>
    </Screen>
  );
}

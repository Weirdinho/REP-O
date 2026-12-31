import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Header, Screen, Text } from '@/components/ui';
import { AccessMark, PlanComparison, PlanPair, useProExercises } from '@/components/plans/PlanComparison';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { findPlanFeature, isDifferent } from '@shared/data/planFeatures';

/** Explains one Pro feature over the screen the person was using. Opened with `openPro('feature_id')` from a tap, never by itself. */
export default function ProFeatureScreen() {
  const t = useTheme();
  const { user, planLimits } = useApp();
  const { feature: id } = useLocalSearchParams<{ feature?: string }>();
  const found = findPlanFeature(String(id ?? ''), planLimits, useProExercises());
  const [all, setAll] = useState(!found);
  const isPro = user?.planTier === 'pro', related = found ? found.category.features.filter((f) => f.id !== found.feature.id && isDifferent(f)) : [];
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <Screen
      footer={isPro ? null : (
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.surface }}>
          <Button title="See plans and prices" icon="arrow-forward" onPress={() => router.replace('/subscription')} />
        </View>
      )}
    >
      <Header title={found?.feature.name ?? 'Free and Pro'} onBack={back} />
      {found ? (
        <>
          {found.feature.why ? <Text style={{ fontSize: 16, lineHeight: 24 }}>{found.feature.why}</Text> : null}
          <PlanPair feature={found.feature} />
          {isPro ? <Text v="bodyStrong">You have REPWISE Pro, so this is included.</Text> : null}
          {!all && related.length ? (
            <View style={{ gap: 12, marginTop: 6 }}>
              <Text v="heading">Also different in {found.category.id === 'coach' ? found.category.name : found.category.name.toLowerCase()}</Text>
              {related.map((f) => <View key={f.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}><AccessMark access={f.pro.access} /><Text v="small" tone="muted" style={{ flex: 1 }}><Text v="small" style={{ fontFamily: fonts.bodyBold }}>{f.name}. </Text>{f.pro.text}</Text></View>)}
            </View>
          ) : null}
          <Button title={all ? 'Hide the full comparison' : 'Compare everything in Free and Pro'} variant="secondary" onPress={() => setAll((v) => !v)} />
        </>
      ) : null}
      {all ? <PlanComparison openCategory={found?.category.id} /> : null}
    </Screen>
  );
}

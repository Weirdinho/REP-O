import React, { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { Card, Header, Screen, Text } from '@/components/ui';
import { LEGAL_DOCS, LEGAL_LAST_UPDATED, LEGAL_REVIEW_NOTICE } from '@shared/data/legal';

/** Privacy Policy and Terms of Service. Reachable signed out (from sign-up) and from Profile. */
export default function LegalScreen() {
  const { user } = useApp();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const doc = slug === 'terms' ? LEGAL_DOCS.terms : LEGAL_DOCS.privacy;
  const other = doc.slug === 'privacy' ? LEGAL_DOCS.terms : LEGAL_DOCS.privacy;
  const [contact, setContact] = useState<string | null>(null);

  useEffect(() => {
    api<{ email: string }>('/api/account/contact').then((r) => setContact(r.email)).catch(() => setContact(''));
  }, []);

  return (
    <Screen>
      <Header title={doc.title} subtitle={`Last updated ${LEGAL_LAST_UPDATED}`} onBack={() => (router.canGoBack() ? router.back() : router.replace(user ? '/' : '/login'))} />
      <Card alt>
        <Text v="caption" tone="muted">{LEGAL_REVIEW_NOTICE}</Text>
      </Card>
      <Text>{doc.intro}</Text>
      {doc.sections.map((s, i) => (
        <View key={s.id} style={{ gap: 8 }} accessibilityRole="summary">
          <Text v="heading" accessibilityRole="header">{i + 1}. {s.title}</Text>
          {s.body?.map((p) => <Text key={p} tone="soft">{p}</Text>)}
          {s.bullets?.map((b) => (
            <View key={b} style={{ flexDirection: 'row', gap: 8 }}>
              <Text tone="muted">•</Text>
              <Text tone="soft" style={{ flex: 1 }}>{b}</Text>
            </View>
          ))}
        </View>
      ))}
      <Card>
        <Text v="bodyStrong">Contact</Text>
        {contact === null ? (
          <Text tone="muted">…</Text>
        ) : contact ? (
          <Text tone="accent" onPress={() => void Linking.openURL(`mailto:${contact}`)} accessibilityRole="link">{contact}</Text>
        ) : (
          <Text tone="muted">The operator’s contact address will be listed here before launch.</Text>
        )}
        <Text tone="accent" onPress={() => router.replace({ pathname: '/legal/[slug]', params: { slug: other.slug } })} accessibilityRole="link">
          Read the {other.title}
        </Text>
      </Card>
    </Screen>
  );
}

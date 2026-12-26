import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Badge, Card, EmptyState, Header, Icon, Row, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme';
import { GENERAL_DISCLAIMER, getTopic } from '@shared/data/supplementEducation';

const Bullets: React.FC<{ items: string[] }> = ({ items }) => (
  <View style={{ gap: 8 }}>
    {items.map((s, i) => (
      <Row key={i} style={{ alignItems: 'flex-start', gap: 8 }}>
        <Text v="small" tone="muted">•</Text>
        <Text v="small" tone="soft" style={{ flex: 1 }}>{s}</Text>
      </Row>
    ))}
  </View>
);

const Collapsible: React.FC<{ title: string; defaultOpen?: boolean; children: React.ReactNode }> = ({ title, defaultOpen = true, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const t = useTheme();
  return (
    <Card>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 }}>
        <Text v="heading" style={{ flex: 1 }}>{title}</Text>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
      </Pressable>
      {open ? children : null}
    </Card>
  );
};

export default function LearnDetail() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const topic = getTopic(id);

  if (!topic) {
    return (
      <Screen>
        <Header title="Learn" onBack={() => router.back()} />
        <EmptyState title="Topic not found" body="Go back and pick a topic from the list." />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title={topic.title} onBack={() => router.back()} />
      <Badge label={topic.category} tone={topic.category === 'Evidence-supported' ? 'accent' : topic.category === 'Use with care' ? 'muted' : 'danger'} />
      <Card alt>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="information-circle-outline" size={18} color={t.muted} />
          <Text v="small" tone="muted" style={{ flex: 1 }}>{GENERAL_DISCLAIMER}</Text>
        </Row>
      </Card>
      {topic.warning ? (
        <Card style={{ borderColor: t.danger, borderWidth: 2 }}>
          <Row>
            <Icon name="warning" size={20} color={t.danger} />
            <Text v="heading" tone="danger">Strong warning</Text>
          </Row>
          <Text v="small">{topic.warning}</Text>
        </Card>
      ) : null}
      <Collapsible title="Summary"><Text v="small" tone="soft">{topic.summary}</Text></Collapsible>
      <Collapsible title="What it is"><Text v="small" tone="soft">{topic.whatItIs}</Text></Collapsible>
      <Collapsible title="Established facts"><Bullets items={topic.facts} /></Collapsible>
      <Collapsible title="Myths vs reality">
        <View style={{ gap: 14 }}>
          {topic.myths.map((m, i) => (
            <View key={i} style={{ gap: 4 }}>
              <Text v="small"><Text v="caption" tone="danger">MYTH  </Text>{m.myth}</Text>
              <Text v="small" tone="soft"><Text v="caption" tone="accent">REALITY  </Text>{m.reality}</Text>
            </View>
          ))}
        </View>
      </Collapsible>
      <Collapsible title="Benefits" defaultOpen={false}><Bullets items={topic.benefits} /></Collapsible>
      <Collapsible title="Short-term risks" defaultOpen={false}><Bullets items={topic.shortTermRisks} /></Collapsible>
      <Collapsible title="Long-term risks" defaultOpen={false}><Bullets items={topic.longTermRisks} /></Collapsible>
      <Collapsible title="Safer use & alternatives" defaultOpen={false}><Bullets items={topic.safeUse} /></Collapsible>
      <Collapsible title="When to see a doctor" defaultOpen={false}><Bullets items={topic.seekMedicalAdvice} /></Collapsible>
      <Collapsible title="References" defaultOpen={false}>
        <View style={{ gap: 12 }}>
          {topic.references.map((r, i) => (
            <View key={i} style={{ gap: 2 }}>
              <Text v="bodyStrong">{r.title}</Text>
              <Text v="small" tone="muted">{r.source} · {r.year}</Text>
              {r.url ? (
                <Pressable onPress={() => { void Linking.openURL(r.url as string); }} accessibilityRole="link" hitSlop={6}>
                  <Text v="caption" tone="accent">Open source ↗</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      </Collapsible>
      <Text v="small" tone="muted">Last reviewed: {topic.lastReviewed}</Text>
    </Screen>
  );
}

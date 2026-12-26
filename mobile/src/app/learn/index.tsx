import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Badge, Card, Header, Icon, Row, Screen, SectionHeader, Text } from '@/components/ui';
import { useTheme } from '@/theme';
import { GENERAL_DISCLAIMER, HOW_TO_READ, SUPPLEMENT_CATEGORIES, SUPPLEMENT_TOPICS } from '@shared/data/supplementEducation';

export default function LearnIndex() {
  const t = useTheme();
  return (
    <Screen>
      <Header title="Supplements & drugs" subtitle="Evidence-based education" onBack={() => router.back()} />
      <Card alt>
        <Row style={{ alignItems: 'flex-start' }}>
          <Icon name="information-circle-outline" size={18} color={t.muted} />
          <Text v="small" tone="muted" style={{ flex: 1 }}>{GENERAL_DISCLAIMER}</Text>
        </Row>
      </Card>
      <Text v="small" tone="soft">{HOW_TO_READ.intro}</Text>
      {SUPPLEMENT_CATEGORIES.map((cat) => {
        const topics = SUPPLEMENT_TOPICS.filter((x) => x.category === cat);
        if (!topics.length) return null;
        return (
          <View key={cat} style={{ gap: 10 }}>
            <SectionHeader title={cat} />
            {topics.map((topic) => (
              <Card key={topic.id} onPress={() => router.push(`/learn/${topic.id}` as never)}>
                <Badge label={topic.category} tone={cat === 'Evidence-supported' ? 'accent' : cat === 'Use with care' ? 'muted' : 'danger'} />
                <Text v="heading">{topic.title}</Text>
                <Text v="small" tone="muted">{topic.summary}</Text>
              </Card>
            ))}
          </View>
        );
      })}
    </Screen>
  );
}

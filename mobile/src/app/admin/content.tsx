import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAdmin } from '@/components/admin/AdminContext';
import { ActivityBarChart } from '@/components/Charts';
import { Button, Card, EmptyState, Screen, Text } from '@/components/ui';

export default function AdminContent() {
  const { overview, reload } = useAdmin();
  const router = useRouter();
  if (!overview) return null;
  return (
    <Screen onRefresh={reload} edges={[]}>
      <Text v="title">Published Explore Content</Text>
      <Button title="Create New Video" icon="add" onPress={() => router.replace('/admin/studio')} />
      {overview.videos.length > 0 && (
        <Card style={{ gap: 10 }}>
          <Text v="small" tone="muted">Views by published educational reel</Text>
          <ActivityBarChart
            data={overview.videos.slice(0, 7).map((v) => ({ label: v.title.split(' ')[0].slice(0, 6), value: v.views, highlight: true }))}
          />
        </Card>
      )}
      {overview.videos.length === 0 && <EmptyState icon="film-outline" title="No videos published yet" />}
      {overview.videos.map((v) => (
        <Card key={v.id} style={{ gap: 4 }}>
          <Text v="bodyStrong">{v.title}</Text>
          <Text v="small" tone="muted">{v.category} · {v.creator} · {v.durationSec}s</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text v="mono">{v.views.toLocaleString()} views · {v.completionRate}%</Text>
            <Text v="mono" tone="accent">{v.appConversions} conv.</Text>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

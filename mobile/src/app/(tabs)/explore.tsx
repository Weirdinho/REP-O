import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme, radius } from '@/theme';
import { StickFigure } from '@/components/StickFigure';
import { Card, Chip, ChipRow, EmptyState, Field, Icon, Screen, Text } from '@/components/ui';
import type { ContentCategory } from '@shared/types/repwise';

const CATEGORIES: Array<'All' | ContentCategory> = [
  'All',
  'Exercise tutorials',
  'Gym mistakes',
  'Muscle-building tips',
  'Home workouts',
  'Beginner guides',
  'Training techniques',
  'Workout challenges',
];

export default function ExploreScreen() {
  const t = useTheme();
  const { videos, favoriteVideoIds, setFavoriteVideoIds, exercises, notify, refreshUserData } = useApp();
  const [category, setCategory] = useState<'All' | ContentCategory>('All');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos.filter(
      (v) =>
        (category === 'All' || v.category === category) &&
        (!q || `${v.title} ${v.description} ${v.targetMuscles.join(' ')}`.toLowerCase().includes(q)),
    );
  }, [videos, category, query]);

  const toggleFavorite = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await api<{ favoriteIds: string[] }>(`/api/content/${id}/favorite`, { method: 'POST' });
      setFavoriteVideoIds(res.favoriteIds);
      notify(res.favoriteIds.includes(id) ? 'Saved to your favorite reels.' : 'Removed from favorites.', 'info');
    } catch (err) {
      const signedOut = (err as { status?: number }).status === 401;
      notify(signedOut ? 'Sign in to save favorites.' : 'Could not update your favorites.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Screen onRefresh={refreshUserData}>
      <View>
        <Text v="caption" tone="muted">Short-Form Visual Education · 9:16 Stick-Figure Reels</Text>
        <Text v="display">Explore</Text>
      </View>
      <Field value={query} onChangeText={setQuery} placeholder="Search reels, muscles…" autoCapitalize="none" returnKeyType="search" />
      <ChipRow wrap>
        {CATEGORIES.map((c) => (
          <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </ChipRow>

      {filtered.length === 0 ? (
        <EmptyState
          icon="film-outline"
          title={videos.length === 0 ? 'No videos yet' : 'No videos found'}
          body={query ? 'Try a different search or category.' : 'No videos in this category yet.'}
        />
      ) : (
        filtered.map((video) => {
          const ex = exercises.find((e) => video.relatedExerciseIds.includes(e.id)) || exercises[0];
          const isFav = favoriteVideoIds.includes(video.id);
          return (
            <Card key={video.id} style={{ padding: 0, overflow: 'hidden' }}>
              <Pressable onPress={() => router.push(`/video/${video.id}`)} accessibilityRole="button" accessibilityLabel={`Play ${video.title}`}>
                <View style={{ backgroundColor: '#0B0D0C', alignItems: 'center' }}>
                  {ex ? <StickFigure exercise={ex} aspect="vertical" controls={false} autoPlay={false} overlayText={video.scenes[0]?.onScreenText} maxHeight={360} /> : null}
                </View>
                <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 4, backgroundColor: 'rgba(0,0,0,0.62)' }}>
                  <Text v="caption" style={{ color: '#B7F36B' }}>{video.category} · {video.durationSec}s</Text>
                  <Text v="heading" style={{ color: '#F4F6F2' }}>{video.title}</Text>
                  <Text v="small" numberOfLines={2} style={{ color: '#C8CFC9' }}>{video.description}</Text>
                </View>
              </Pressable>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: t.border }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="eye-outline" size={16} color={t.muted} />
                  <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{video.views.toLocaleString()}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Pressable
                    onPress={() => toggleFavorite(video.id)}
                    accessibilityRole="button"
                    accessibilityLabel={isFav ? 'Remove from favorites' : 'Save to favorites'}
                    hitSlop={8}
                    style={{ padding: 8 }}
                  >
                    <Icon name={isFav ? 'bookmark' : 'bookmark-outline'} size={20} color={isFav ? t.accent : t.muted} />
                  </Pressable>
                  <Pressable
                    onPress={() => router.push(`/video/${video.id}`)}
                    accessibilityRole="button"
                    style={{ backgroundColor: t.accent, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 8 }}
                  >
                    <Text v="caption" tone="onAccent">Watch</Text>
                  </Pressable>
                </View>
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

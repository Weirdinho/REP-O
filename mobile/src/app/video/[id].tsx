import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { ExerciseFigure } from '@/components/ExerciseFigure';
import { Button, Card, EmptyState, Icon, ListRow, Screen, SectionHeader, Text } from '@/components/ui';
import type { ContentVideo } from '@shared/types/repwise';

export default function VideoScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { videos, setVideos, favoriteVideoIds, setFavoriteVideoIds, exercises, notify } = useApp();
  const [sceneIdx, setSceneIdx] = useState(0);
  const video = videos.find((v) => v.id === id);

  const record = async (videoId: string, event: 'view' | 'complete' | 'click') => {
    try {
      const res = await api<{ video: ContentVideo }>(`/api/content/${videoId}/${event}`, { method: 'POST' });
      setVideos((prev) => prev.map((v) => (v.id === videoId ? res.video : v)));
    } catch {
      // engagement counters never interrupt playback
    }
  };

  // One view per opening.
  const viewed = useRef<string | null>(null);
  const completed = useRef<string | null>(null);
  useEffect(() => {
    if (!video || viewed.current === video.id) return;
    viewed.current = video.id;
    completed.current = null;
    void record(video.id, 'view');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id]);

  // Reaching the final scene counts as watching to the end.
  useEffect(() => {
    if (!video || sceneIdx !== video.scenes.length - 1) return;
    if (completed.current === video.id || viewed.current !== video.id) return;
    completed.current = video.id;
    void record(video.id, 'complete');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id, sceneIdx]);

  // Auto-advance scenes.
  useEffect(() => {
    if (!video || video.scenes.length <= 1) return;
    const scene = video.scenes[sceneIdx] ?? video.scenes[0];
    const ms = Math.max(3000, (scene?.durationSec ?? 7) * 1000);
    const timer = setTimeout(() => setSceneIdx((i) => (i + 1) % video.scenes.length), ms);
    return () => clearTimeout(timer);
  }, [video, sceneIdx]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/explore'));

  if (!video) {
    return (
      <Screen>
        <Pressable onPress={back} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text v="bodyStrong">← Back to Explore</Text>
        </Pressable>
        <EmptyState icon="film-outline" title="Video not found" body="This reel may have been removed." action={{ label: 'Back to Explore', onPress: back }} />
      </Screen>
    );
  }

  const scene = video.scenes[sceneIdx] ?? video.scenes[0];
  const ex =
    exercises.find((e) => e.id === scene?.exerciseId) ||
    exercises.find((e) => video.relatedExerciseIds.includes(e.id)) ||
    exercises[0];
  const isFav = favoriteVideoIds.includes(video.id);
  const related = exercises.filter((e) => video.relatedExerciseIds.includes(e.id));

  const toggleFavorite = async () => {
    try {
      const res = await api<{ favoriteIds: string[] }>(`/api/content/${video.id}/favorite`, { method: 'POST' });
      setFavoriteVideoIds(res.favoriteIds);
      notify(res.favoriteIds.includes(video.id) ? 'Saved to your favorite reels.' : 'Removed from favorites.', 'info');
    } catch (err) {
      const signedOut = (err as { status?: number }).status === 401;
      notify(signedOut ? 'Sign in to save favorites.' : 'Could not update your favorites.', 'error');
    }
  };

  const share = async () => {
    const link = `${API_URL}/?reel=${video.id}`;
    try {
      await Share.share({ message: `${video.title} — Watch the movement breakdown on REPWISE\n${link}`, url: link });
    } catch {
      notify('Could not open the share sheet.', 'error');
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Pressable onPress={back} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
          <Icon name="arrow-back" size={18} color={t.text} />
          <Text v="caption">Back to Explore</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button small variant={isFav ? 'primary' : 'secondary'} icon={isFav ? 'bookmark' : 'bookmark-outline'} title={isFav ? 'Saved' : 'Save'} onPress={toggleFavorite} />
          <Button small variant="secondary" icon="share-outline" title="Share" onPress={share} />
        </View>
      </View>

      <View style={{ gap: 10, alignItems: 'center' }}>
        <View style={{ width: '100%', maxWidth: 340 }}>
          {ex ? (
            <ExerciseFigure
              key={`${sceneIdx}-${ex.id}`}
              exercise={ex}
              aspect="vertical"
              maxHeight={520}
              overlayText={scene?.onScreenText}
              captionText={scene?.narration}
            />
          ) : null}
        </View>
        {video.scenes.length > 1 && (
          <View style={{ flexDirection: 'row', gap: 6, width: '100%', maxWidth: 340 }}>
            {video.scenes.map((sc, i) => (
              <Pressable
                key={sc.sceneNumber}
                onPress={() => setSceneIdx(i)}
                accessibilityRole="button"
                accessibilityLabel={`Jump to scene ${sc.sceneNumber}`}
                hitSlop={{ top: 10, bottom: 10 }}
                style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: i === sceneIdx ? t.accent : t.border }}
              />
            ))}
          </View>
        )}
      </View>

      <View style={{ gap: 6 }}>
        <Text v="caption" tone="muted">{video.category} · {video.creator} · {video.durationSec}s</Text>
        <Text v="title">{video.title}</Text>
        <Text tone="soft">{video.description}</Text>
        <Text v="mono" tone="muted" style={{ fontSize: 12 }}>
          Target muscles: {video.targetMuscles.join(', ')} · {video.views.toLocaleString()} views
        </Text>
      </View>

      <Card>
        <Text v="heading">Scene Timeline</Text>
        {video.scenes.map((sc, idx) => (
          <Pressable
            key={sc.sceneNumber}
            onPress={() => setSceneIdx(idx)}
            accessibilityRole="button"
            style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, opacity: idx === sceneIdx ? 1 : 0.65, borderTopWidth: idx ? 1 : 0, borderTopColor: t.border }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text v="caption" tone="accent">Scene {sc.sceneNumber} · {sc.onScreenText}</Text>
              <Text v="small" tone="soft">{sc.narration}</Text>
            </View>
            <Text v="mono" tone="muted" style={{ fontSize: 11 }}>{sc.durationSec}s</Text>
          </Pressable>
        ))}
      </Card>

      {related.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionHeader title="Practice Inside REPWISE" />
          {related.map((rel) => (
            <Card key={rel.id}>
              <ListRow
                title={rel.name}
                subtitle={rel.muscleGroup}
                onPress={() => {
                  void record(video.id, 'click');
                  router.push(`/exercise/${rel.id}`);
                }}
              />
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

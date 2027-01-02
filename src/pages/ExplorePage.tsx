import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Bookmark, ChevronRight, Eye, Share2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AreaHeader } from '../components/AreaTabs';
import { ExerciseFigure } from '../components/figure/ExerciseFigure';
import { apiRequest } from '../utils/api';
import type { ContentCategory, ContentVideo } from '../types/repwise';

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

export const ExplorePage: React.FC = () => {
  const {
    user,
    videos,
    setVideos,
    favoriteVideoIds,
    setFavoriteVideoIds,
    exercises,
    selectedVideoId,
    openVideoDetail,
    closeDetail,
    openExerciseDetail,
    notify,
  } = useApp();

  const [category, setCategory] = useState<'All' | ContentCategory>('All');
  const activeVideoId = selectedVideoId;
  const [sceneIdx, setSceneIdx] = useState(0);
  useEffect(() => setSceneIdx(0), [selectedVideoId]);

  const filtered = useMemo(() => {
    if (category === 'All') return videos;
    return videos.filter((v) => v.category === category);
  }, [videos, category]);

  const activeVideo: ContentVideo | undefined = videos.find((v) => v.id === activeVideoId);

  const recordEngagement = async (videoId: string, event: 'view' | 'complete' | 'click') => {
    try {
      const res = await apiRequest<{ video: ContentVideo }>(`/api/content/${videoId}/${event}`, { method: 'POST' });
      setVideos((prev) => prev.map((item) => (item.id === videoId ? res.video : item)));
    } catch {
      // engagement counters never interrupt playback
    }
  };

  // One view per opening, whether it came from a card or a shared link.
  const viewedId = useRef<string | null>(null);
  const completedId = useRef<string | null>(null);
  useEffect(() => {
    if (!activeVideoId) {
      viewedId.current = null;
      completedId.current = null;
    } else if (viewedId.current !== activeVideoId) {
      viewedId.current = activeVideoId;
      completedId.current = null;
      recordEngagement(activeVideoId, 'view');
    }
  }, [activeVideoId]);

  // Reaching the final scene counts as watching to the end.
  useEffect(() => {
    if (!activeVideo || sceneIdx !== activeVideo.scenes.length - 1) return;
    if (completedId.current === activeVideo.id || viewedId.current !== activeVideo.id) return;
    completedId.current = activeVideo.id;
    recordEngagement(activeVideo.id, 'complete');
  }, [activeVideo, sceneIdx]);

  // Auto-advance scenes during vertical playback
  useEffect(() => {
    if (!activeVideo || activeVideo.scenes.length <= 1) return;
    const currentScene = activeVideo.scenes[sceneIdx] ?? activeVideo.scenes[0];
    const ms = Math.max(3000, (currentScene?.durationSec ?? 7) * 1000);
    const id = setTimeout(() => {
      setSceneIdx((idx) => (idx + 1) % activeVideo.scenes.length);
    }, ms);
    return () => clearTimeout(id);
  }, [activeVideo, sceneIdx]);

  const handleOpenVideo = (v: ContentVideo) => {
    setSceneIdx(0);
    openVideoDetail(v.id);
  };

  const handleToggleFavorite = async (videoId: string) => {
    const before = favoriteVideoIds, on = !before.includes(videoId);
    setFavoriteVideoIds(on ? [...before, videoId] : before.filter((x) => x !== videoId)); // at once; put back below if it could not be saved
    try {
      const res = await apiRequest<{ favoriteIds: string[] }>(`/api/content/${videoId}/favorite`, {
        method: 'POST',
      });
      setFavoriteVideoIds(res.favoriteIds);
      notify(
        res.favoriteIds.includes(videoId) ? 'Saved to your favorite reels.' : 'Removed from favorites.',
        'info'
      );
    } catch (err) {
      setFavoriteVideoIds(before);
      const signedOut = (err as { status?: number }).status === 401;
      notify(signedOut ? 'Sign in to save favorites.' : 'Could not update your favorites.', 'error');
    }
  };

  const handleShare = async (v: ContentVideo) => {
    const shareText = `${v.title} — Watch the movement breakdown on REPWISE`;
    const link = `${window.location.origin}/?reel=${v.id}`;
    try {
      await navigator.clipboard.writeText(link);
      notify(`Link copied: ${shareText}`, 'success');
    } catch {
      window.prompt('Copy this link to share the breakdown:', link);
    }
  };

  if (activeVideo) {
    const currentScene = activeVideo.scenes[sceneIdx] ?? activeVideo.scenes[0];
    const ex =
      exercises.find((e) => e.id === currentScene?.exerciseId) ||
      exercises.find((e) => activeVideo.relatedExerciseIds.includes(e.id)) ||
      exercises[0];
    const isFav = favoriteVideoIds.includes(activeVideo.id);
    const relatedExercises = exercises.filter((e) => activeVideo.relatedExerciseIds.includes(e.id));

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={closeDetail}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>All videos</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleToggleFavorite(activeVideo.id)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition ${
                isFav
                  ? 'border-[#B7F36B] bg-[#B7F36B]/15 text-[#111412] dark:text-[#B7F36B]'
                  : 'border-black/12 dark:border-white/12'
              }`}
            >
              <Bookmark className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
              <span>{isFav ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleShare(activeVideo)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold"
            >
              <Share2 className="h-4 w-4" />
              <span>Share</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* 9:16 reel stage */}
          <div className="lg:col-span-5 mx-auto w-full max-w-[340px] space-y-3">
            {ex && (
              <ExerciseFigure
                exercise={ex}
                aspect="vertical"
                overlayText={currentScene?.onScreenText}
                captionText={currentScene?.narration}
              />
            )}
            {activeVideo.scenes.length > 1 && (
              <div className="flex items-center gap-1.5">
                {activeVideo.scenes.map((sc, i) => (
                  <button
                    key={sc.sceneNumber}
                    type="button"
                    onClick={() => setSceneIdx(i)}
                    aria-label={`Jump to scene ${sc.sceneNumber}`}
                    className={`flex-1 h-2 rounded-full transition ${
                      i === sceneIdx ? 'bg-[#B7F36B]' : 'bg-black/15 dark:bg-white/15'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Details & Related Exercises CTA */}
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
                {activeVideo.category} · {activeVideo.creator} · {activeVideo.durationSec}s
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold">{activeVideo.title}</h1>
              <p className="text-sm leading-relaxed text-[#5A635C] dark:text-[#C8CFC9]">
                {activeVideo.description}
              </p>
              <p className="font-mono-tabular text-xs text-[#5A635C] dark:text-[#929B94]">
                Target muscles: {activeVideo.targetMuscles.join(', ')} · {activeVideo.views.toLocaleString()} views
              </p>
            </div>

            {/* Scene Breakdown */}
            <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 space-y-3">
              <h2 className="font-display text-base font-bold">Scene Timeline</h2>
              <div className="divide-y divide-black/8 dark:divide-white/8">
                {activeVideo.scenes.map((sc, idx) => (
                  <button
                    key={sc.sceneNumber}
                    type="button"
                    onClick={() => setSceneIdx(idx)}
                    className={`w-full py-3 text-left flex items-start justify-between gap-3 transition ${
                      idx === sceneIdx ? 'opacity-100' : 'opacity-65 hover:opacity-100'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-[#111412] dark:text-[#B7F36B]">
                        Scene {sc.sceneNumber} · {sc.onScreenText}
                      </p>
                      <p className="text-xs text-[#5A635C] dark:text-[#C8CFC9]">{sc.narration}</p>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-[#929B94] shrink-0">{sc.durationSec}s</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Direct Ecosystem Bridge -> Related Exercise */}
            <div className="space-y-2.5">
              <h2 className="font-display text-base font-bold">Practice Inside REPWISE</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {relatedExercises.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => {
                      recordEngagement(activeVideo.id, 'click');
                      openExerciseDetail(rel.id);
                    }}
                    className="rounded-xl border border-[#B7F36B]/40 bg-white dark:bg-[#151917] p-4 text-left flex items-center justify-between gap-3 hover:bg-[#B7F36B]/10 transition"
                  >
                    <div>
                      <p className="text-xs text-[#5A635C] dark:text-[#929B94]">{rel.muscleGroup}</p>
                      <p className="font-display text-sm font-bold">{rel.name}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#B7F36B]" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {user ? <AreaHeader area="exercises" title="Exercises" current="explore" /> : <h1 className="font-display text-2xl sm:text-3xl font-bold">Videos</h1>}

      {/* Category Filter */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`hit relative min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              category === cat
                ? 'bg-[#B7F36B] text-[#0B0D0C]'
                : 'border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] text-[#5A635C] dark:text-[#929B94]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* 9:16 Vertical Cards Grid */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.length === 0 && (
          <p className="text-sm text-[#5A635C] dark:text-[#929B94] sm:col-span-2 lg:col-span-3">
            No videos in this category yet.
          </p>
        )}
        {filtered.map((video) => {
          const ex =
            exercises.find((e) => video.relatedExerciseIds.includes(e.id)) || exercises[0];
          const isFav = favoriteVideoIds.includes(video.id);
          return (
            <div
              key={video.id}
              className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] overflow-hidden flex flex-col justify-between"
            >
              <div className="relative">
                {ex && (
                  <ExerciseFigure
                    exercise={ex}
                    aspect="vertical"
                    overlayText={video.scenes[0]?.onScreenText}
                    showControls={false}
                    autoPlay={false}
                  />
                )}
                <button
                  type="button"
                  onClick={() => handleOpenVideo(video)}
                  className="absolute inset-0 flex items-end bg-gradient-to-t from-black/85 via-black/20 to-transparent p-4 text-left"
                >
                  <div className="space-y-1 text-[#F4F6F2]">
                    <p className="text-[11px] font-medium text-[#B7F36B]">
                      {video.category} · {video.durationSec}s
                    </p>
                    <h2 className="font-display text-base font-bold leading-snug"><span className="sr-only">Play </span>{video.title}</h2>
                    <p className="text-xs text-[#C8CFC9] line-clamp-2">{video.description}</p>
                  </div>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-black/8 dark:border-white/8 text-xs">
                <span className="inline-flex items-center gap-1 font-mono-tabular text-[#5A635C] dark:text-[#929B94]">
                  <Eye className="h-3.5 w-3.5" />
                  {video.views.toLocaleString()}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleFavorite(video.id)}
                    aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
                    className={`hit relative p-2 rounded-lg transition ${
                      isFav ? 'text-[#B7F36B]' : 'text-[#929B94] hover:text-[#111412] dark:hover:text-[#F4F6F2]'
                    }`}
                  >
                    <Bookmark className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenVideo(video)}
                    className="hit relative rounded-lg bg-[#B7F36B] px-3 py-1.5 font-semibold text-[#0B0D0C]"
                  >
                    Watch
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

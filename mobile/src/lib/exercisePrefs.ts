import { useCallback, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { useFocusEffect } from 'expo-router';
import { api, errorMessage } from '@/lib/api';

/** Favourite and recently viewed exercises. Stored on the server so they match the website. Refreshes whenever the screen regains focus. */
export function useExercisePrefs(signedIn: boolean, notifyError?: (msg: string) => void) {
  const [favorites, setFavorites] = useState<string[]>(() => lastAnswer<{ favorites: string[] }>('/api/exercises/prefs')?.favorites ?? []);
  const [recent, setRecent] = useState<string[]>(() => lastAnswer<{ recent: string[] }>('/api/exercises/prefs')?.recent ?? []);

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) return;
      let live = true;
      api<{ favorites: string[]; recent: string[] }>('/api/exercises/prefs')
        .then((r) => { if (live) { setFavorites(r.favorites); setRecent(r.recent); } })
        .catch(() => undefined);
      return () => { live = false; };
    }, [signedIn]),
  );

  const toggleFavorite = useCallback(async (id: string) => {
    const on = !favorites.includes(id);
    const before = favorites;
    setFavorites(on ? [id, ...favorites] : favorites.filter((x) => x !== id));
    try {
      const r = await api<{ favorites: string[] }>(`/api/exercises/${encodeURIComponent(id)}/favorite`, { method: 'PUT', body: { favorite: on } });
      setFavorites(r.favorites);
    } catch (err) {
      setFavorites(before);
      notifyError?.(errorMessage(err, 'Could not update favourites.'));
    }
  }, [favorites, notifyError]);

  const markViewed = useCallback((id: string) => {
    if (!signedIn) return;
    api<{ recent: string[] }>('/api/exercises/recent', { method: 'POST', body: { id } }).then((r) => setRecent(r.recent)).catch(() => undefined);
  }, [signedIn]);

  return { favorites, recent, toggleFavorite, markViewed };
}

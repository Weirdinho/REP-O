import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme';
import { useApp } from '@/state/AppContext';
import { Button, Card, EmptyState, ErrorBanner, Header, IconButton, Screen, Segmented, Text, tap, SkeletonRows } from '@/components/ui';
import {
  loadMoreNotifications, loadNotifications, markAllRead, markRead, notificationHref, openNotificationLink, hideNotification, useNotifications,
} from '@/lib/notifications';
import { bucketTitle, categoryIcon } from '@/components/notifications/meta';
import { dayBucket, relativeTime } from '@shared/utils/notificationLinks';
import type { AppNotification } from '@shared/types/engagement';

const Item: React.FC<{ n: AppNotification; onOpen: (n: AppNotification) => void; onDelete: (n: AppNotification) => void; last: boolean }> = ({ n, onOpen, onDelete, last }) => {
  const t = useTheme();
  const when = relativeTime(n.createdAt);
  const goes = !!notificationHref(n.link);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'stretch', backgroundColor: n.read ? 'transparent' : t.isDark ? 'rgba(183,243,107,0.07)' : 'rgba(183,243,107,0.18)', borderBottomWidth: last ? 0 : 1, borderBottomColor: t.border }}>
      <Pressable
        onPress={() => { tap(); onOpen(n); }}
        accessibilityRole="button"
        accessibilityLabel={`${n.read ? '' : 'Unread. '}${n.title}. ${n.body}. ${when}.`}
        accessibilityHint={goes ? 'Opens the related screen and marks it read' : 'Marks it read'}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', gap: 12, padding: 14, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ width: 36, height: 36, borderCurve: 'continuous', borderRadius: 18, backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={categoryIcon(n.category)} size={18} color={n.read ? t.muted : t.accentText} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {!n.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.accentText }} /> : null}
            <Text v="bodyStrong" style={{ flex: 1 }}>{n.title}</Text>
          </View>
          {n.body ? <Text v="small" tone="soft">{n.body}</Text> : null}
          <Text v="caption" tone="muted">{when}</Text>
        </View>
      </Pressable>
      <IconButton name="trash-outline" label={`Delete notification: ${n.title}`} size={19} color={t.muted} onPress={() => onDelete(n)} style={{ alignSelf: 'center', marginRight: 4 }} />
    </View>
  );
};

export default function NotificationsScreen() {
  const { notify, removeWithUndo } = useApp();
  const n = useNotifications();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => { void loadNotifications(); }, []);
  // The 60 s poll saw something newer than what is loaded: refresh the list while this screen is open.
  useEffect(() => { if (n.stale && n.status === 'ready') void loadNotifications(); }, [n.stale, n.status]);

  const visible = useMemo(() => (filter === 'unread' ? n.items.filter((i) => !i.read) : n.items), [n.items, filter]);
  const groups = useMemo(() => {
    const out: Array<{ key: string; items: AppNotification[] }> = [];
    for (const item of visible) {
      const key = dayBucket(item.createdAt);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(item);
      else out.push({ key, items: [item] });
    }
    return out;
  }, [visible]);

  const open = useCallback((item: AppNotification) => {
    void markRead(item.id).catch(() => notify('Could not mark that notification as read.', 'error'));
    openNotificationLink(item.link);
  }, [notify]);
  const del = useCallback((item: AppNotification) => {
    removeWithUndo('Notification deleted.', { path: `/api/notifications/${encodeURIComponent(item.id)}`, affects: /^\/api\/notifications/, restore: hideNotification(item), failedText: 'Could not delete that notification.' });
  }, [removeWithUndo]);

  return (
    <Screen onRefresh={loadNotifications}>
      <Header
        title="Notifications"
        subtitle={n.unreadCount > 0 ? `${n.unreadCount} unread` : 'All caught up'}
        onBack={() => router.back()}
        right={<IconButton name="settings-outline" label="Notification settings" onPress={() => router.push('/notification-settings')} />}
      />
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Segmented options={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }]} value={filter} onChange={(v) => setFilter(v as 'all' | 'unread')} />
        </View>
        <Button title="Mark all read" icon="checkmark-done" variant="secondary" small disabled={n.unreadCount === 0} onPress={() => void markAllRead().catch(() => notify('Could not mark all as read.', 'error'))} />
      </View>

      {n.status === 'loading' || n.status === 'idle' ? (
        <SkeletonRows rows={5} label="Loading notifications" />
      ) : n.status === 'error' ? (
        <ErrorBanner message={n.error ?? 'Could not load notifications.'} onRetry={() => void loadNotifications()} />
      ) : groups.length === 0 ? (
        <EmptyState
          icon="notifications-off-outline"
          title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          body={filter === 'unread' && n.nextBefore ? 'Nothing unread in what is loaded. Older notifications may still be unread.' : 'Workout summaries, badges, challenge updates and reminders will appear here.'}
        />
      ) : (
        groups.map((g) => (
          <View key={g.key} style={{ gap: 6 }}>
            <Text v="label" tone="muted" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>{bucketTitle(g.key)}</Text>
            <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
              {g.items.map((item, i) => <Item key={item.id} n={item} onOpen={open} onDelete={del} last={i === g.items.length - 1} />)}
            </Card>
          </View>
        ))
      )}

      {n.status === 'ready' && n.nextBefore ? (
        <Button title="Load older" variant="secondary" loading={n.loadingMore} onPress={() => void loadMoreNotifications().catch(() => notify('Could not load older notifications.', 'error'))} />
      ) : null}
      <Text v="caption" tone="muted" style={{ textAlign: 'center' }}>REPWISE checks for new notifications while the app is open.</Text>
    </Screen>
  );
}

import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import { Button, Card, ErrorBanner, Field, Text, success } from '@/components/ui';
import { UserAvatar } from './common';
import type { FriendRow, LeaderboardProfile, LeaderboardRow } from '@shared/types/engagement';

export const Movement: React.FC<{ n: number }> = ({ n }) => {
  const t = useTheme();
  if (n > 0)
    return (
      <View accessible accessibilityLabel={`Up ${n} ${n === 1 ? 'place' : 'places'} since yesterday`} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name="arrow-up" size={12} color={t.isDark ? '#5FD6A0' : '#1F7A52'} />
        <Text v="caption" style={{ color: t.isDark ? '#5FD6A0' : '#1F7A52', fontSize: 11 }}>{n}</Text>
      </View>
    );
  if (n < 0)
    return (
      <View accessible accessibilityLabel={`Down ${-n} ${n === -1 ? 'place' : 'places'} since yesterday`} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name="arrow-down" size={12} color={t.danger} />
        <Text v="caption" tone="danger" style={{ fontSize: 11 }}>{-n}</Text>
      </View>
    );
  return (
    <View accessible accessibilityLabel="No change since yesterday">
      <Ionicons name="remove" size={14} color={t.muted} />
    </View>
  );
};

export const LeaderboardRowView: React.FC<{ r: LeaderboardRow; last?: boolean; unit?: string }> = ({ r, last, unit = 'pts' }) => {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`Rank ${r.rank}${r.isMe ? ', you' : ''}, ${r.displayName}${r.handle ? `, handle ${r.handle}` : ''}, ${r.points} points, ${r.activeDays} active ${r.activeDays === 1 ? 'day' : 'days'}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, minHeight: 56, backgroundColor: r.isMe ? (t.isDark ? 'rgba(183,243,107,0.10)' : 'rgba(183,243,107,0.25)') : 'transparent', borderBottomWidth: last ? 0 : 1, borderBottomColor: t.border }}
    >
      <Text v="bodyStrong" style={{ width: 26, textAlign: 'center', fontFamily: 'JetBrainsMono_500Medium' }}>{r.rank}</Text>
      <View style={{ width: 28, alignItems: 'center' }}><Movement n={r.movement} /></View>
      <UserAvatar name={r.displayName} url={r.avatarUrl} avatarId={r.avatarId} size={36} />
      <View style={{ flex: 1 }}>
        <Text v="bodyStrong" numberOfLines={1}>{r.displayName}{r.isMe ? ' (you)' : ''}</Text>
        <Text v="small" tone="muted" numberOfLines={1}>{r.handle ? `@${r.handle} · ` : ''}{r.activeDays} active {r.activeDays === 1 ? 'day' : 'days'}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text v="bodyStrong" style={{ fontFamily: 'JetBrainsMono_500Medium' }}>{r.points.toLocaleString()}</Text>
        <Text v="caption" tone="muted" style={{ fontSize: 10 }}>{unit}</Text>
      </View>
    </View>
  );
};

/** Opt-in / edit form for the leaderboard profile. `joining` sends optedIn: true. */
export const ProfileForm: React.FC<{ profile: LeaderboardProfile; joining: boolean; onSaved: (p: LeaderboardProfile) => void }> = ({ profile, joining, onSaved }) => {
  const t = useTheme();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle ?? '');
  const [showAvatar, setShowAvatar] = useState(profile.showAvatar);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const submit = async () => {
    setError(null);
    setOk(false);
    const name = displayName.trim();
    const h = handle.trim().toLowerCase().replace(/^@/, '');
    if (name.length < 2) return setError('Display name needs at least 2 characters.');
    if (h && !/^[a-z0-9_]{3,20}$/.test(h)) return setError('Handle must be 3 to 20 letters, numbers or underscores.');
    setBusy(true);
    try {
      const res = await api<{ profile: LeaderboardProfile }>('/api/leaderboard/profile', {
        method: 'PUT',
        body: { displayName: name, handle: h, showAvatar, ...(joining ? { optedIn: true } : {}) },
      });
      success();
      onSaved(res.profile);
      setOk(true);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };

  return (
    <View style={{ gap: 12 }}>
      <Field label="Display name" value={displayName} onChangeText={setDisplayName} maxLength={24} autoCorrect={false} />
      <Field
        label="Handle (optional)"
        value={handle}
        onChangeText={setHandle}
        maxLength={21}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="e.g. lift_lagos"
        hint="3 to 20 letters, numbers or underscores. Friends use it to find you."
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
        <Text style={{ flex: 1 }}>Show my profile picture on the leaderboard</Text>
        <Switch value={showAvatar} onValueChange={setShowAvatar} accessibilityLabel="Show my profile picture on the leaderboard" trackColor={{ false: t.border, true: t.accent }} />
      </View>
      <ErrorBanner message={error} />
      <Button title={joining ? 'Join the leaderboard' : 'Save changes'} onPress={submit} loading={busy} />
      {ok && !joining ? <Text v="small" tone="accent" accessibilityLiveRegion="polite">Saved.</Text> : null}
    </View>
  );
};

export const FriendsPanel: React.FC<{ friends: FriendRow[] | null; onChange: () => void }> = ({ friends, onChange }) => {
  const t = useTheme();
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const add = async () => {
    const h = handle.trim().toLowerCase().replace(/^@/, '');
    if (!h) return;
    setBusy(true);
    setError(null);
    try {
      await api('/api/leaderboard/friends', { method: 'POST', body: { handle: h } });
      success();
      setHandle('');
      onChange();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  const remove = async (h: string) => {
    setRemoving(h);
    setError(null);
    try {
      await api(`/api/leaderboard/friends/${encodeURIComponent(h)}`, { method: 'DELETE' });
      onChange();
    } catch (e) { setError(errorMessage(e)); }
    finally { setRemoving(null); }
  };

  return (
    <Card>
      <Text v="heading">Friends</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field value={handle} onChangeText={setHandle} placeholder="Friend's handle" accessibilityLabel="Friend's handle" autoCapitalize="none" autoCorrect={false} returnKeyType="done" onSubmitEditing={() => void add()} />
        </View>
        <Button title="Add" icon="person-add-outline" variant="secondary" loading={busy} disabled={!handle.trim()} onPress={() => void add()} />
      </View>
      <ErrorBanner message={error} />
      {friends === null ? (
        <Text v="small" tone="muted">Loading friends…</Text>
      ) : friends.length === 0 ? (
        <Text v="small" tone="muted">You are not following anyone yet. You can only add people who have joined the leaderboard and set a handle.</Text>
      ) : (
        friends.map((f) => (
          <View key={f.handle} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
            <UserAvatar name={f.displayName} url={f.avatarUrl} avatarId={f.avatarId} size={34} />
            <View style={{ flex: 1 }}>
              <Text v="bodyStrong" numberOfLines={1}>{f.displayName}</Text>
              <Text v="small" tone="muted" numberOfLines={1}>@{f.handle}</Text>
            </View>
            <Pressable
              onPress={() => void remove(f.handle)}
              disabled={removing === f.handle}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${f.displayName} from friends`}
              hitSlop={6}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: removing === f.handle ? 0.4 : 1 }}
            >
              <Ionicons name="person-remove-outline" size={20} color={t.muted} />
            </Pressable>
          </View>
        ))
      )}
    </Card>
  );
};

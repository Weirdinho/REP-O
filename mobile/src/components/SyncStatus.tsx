import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Button, ConfirmSheet, Icon, Sheet, Text, tap } from '@/components/ui';
import { bindSyncRunner, retryRejected, submittingNow, useSyncStatus } from '@/lib/syncQueue';
import type { SavedWorkoutResult } from '@/lib/syncQueue';
import { syncRunner } from '@shared/utils/syncQueue';
import { onFinishScreen } from '@shared/utils/rewards';

/**
 * Mount once, inside the signed-in app. Loads the saved queue after login / boot and retries finished workouts that could
 * not be saved: on app foreground, right after login, and (inside the shared runner) every 30 s while anything waits, with
 * exponential backoff. There is no connectivity library, so the periodic attempt is how "back online" is noticed.
 */
export const SyncRunnerHost: React.FC = () => {
  const { user, boot, notify, setSessions, setPersonalRecords, refreshUserData } = useApp();
  const userId = user?.id ?? null;
  const status = useSyncStatus();
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    if (boot !== 'ready' || !userId) {
      void bindSyncRunner(null);
      return;
    }
    let live = true;
    void bindSyncRunner(userId).then(() => { if (live) void syncRunner.flush(true); });
    return () => { live = false; };
  }, [boot, userId]);

  useEffect(() => {
    return syncRunner.onSynced(({ clientId, result }) => {
      if (submittingNow.has(clientId)) return; // the workout screen is handling this save itself
      const res = result as SavedWorkoutResult;
      if (res?.session) setSessions((prev) => (prev.some((s) => s.id === res.session.id) ? prev : [res.session, ...prev]));
      if (res?.personalRecords) setPersonalRecords(res.personalRecords);
      // New badges and levels get their own celebration; the finish screen, when it is still open, shows the XP itself.
      const xp = onFinishScreen.has(clientId) ? 0 : res?.rewards?.xpGained ?? 0;
      notifyRef.current(`Synced: ${res?.session?.title ?? 'your workout'} is saved to your history.${xp > 0 ? ` +${xp} XP.` : ''}`, 'success');
      void refreshUserData();
    });
  }, [setSessions, setPersonalRecords, refreshUserData]);

  useEffect(() => {
    if (!userId) return;
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void syncRunner.flush(true); });
    return () => sub.remove();
  }, [userId]);

  // A background retry that the server refused for good stays on the device; say so once.
  const seenRejected = useRef(0);
  useEffect(() => {
    if (status.rejected.length > seenRejected.current) {
      const e = status.rejected[status.rejected.length - 1];
      notifyRef.current(`${e.title} could not be synced${e.error ? `: ${e.error}` : '.'} It is kept on this device.`, 'error');
    }
    seenRejected.current = status.rejected.length;
  }, [status.rejected]);

  return null;
};

/** Small chip: "2 workouts saved offline · will sync". Renders nothing when the queue is empty. */
export const SyncStatusPill: React.FC = () => {
  const t = useTheme();
  const status = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [toDiscard, setToDiscard] = useState<string | null>(null);
  if (status.items.length === 0) return null;
  const bad = status.rejected.length > 0;
  const label = status.syncing
    ? 'Syncing workouts…'
    : bad
      ? `${status.rejected.length} workout${status.rejected.length === 1 ? '' : 's'} need attention`
      : `${status.pending} workout${status.pending === 1 ? '' : 's'} saved offline · will sync`;
  return (
    <>
      <Pressable
        onPress={() => { tap(); setOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: bad ? t.danger : t.accent, paddingHorizontal: 12 }}
      >
        <Icon name={bad ? 'alert-circle-outline' : status.syncing ? 'sync' : 'cloud-offline-outline'} size={18} color={bad ? t.danger : t.accentText} />
        <Text v="small" style={{ flex: 1 }}>{label}</Text>
        <Icon name="chevron-forward" size={16} color={t.muted} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title="Offline workouts">
        <Text v="small" tone="muted">
          Finished workouts stay on this device until they reach the server. Each has its own ID, so retrying never creates a duplicate.
        </Text>
        {status.items.map((i) => (
          <View key={i.clientId} style={{ borderWidth: 1, borderColor: i.status === 'rejected' ? t.danger : t.border, borderCurve: 'continuous', borderRadius: 12, padding: 12, gap: 6 }}>
            <Text v="bodyStrong">{i.title}</Text>
            <Text v="small" tone="muted">
              {new Date(i.createdAt).toLocaleString()} · {i.status === 'rejected' ? 'Rejected by the server' : i.attempts ? `Retrying (${i.attempts} ${i.attempts === 1 ? 'try' : 'tries'})` : 'Waiting'}
            </Text>
            {i.error ? <Text v="small" tone={i.status === 'rejected' ? 'danger' : 'muted'}>{i.error}</Text> : null}
            {i.status === 'rejected' ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Try again" small variant="secondary" onPress={() => void retryRejected(i)} />
                <Button title="Discard" small variant="danger" onPress={() => setToDiscard(i.clientId)} />
              </View>
            ) : null}
          </View>
        ))}
        {status.pending > 0 ? <Button title={status.syncing ? 'Syncing…' : 'Sync now'} icon="sync" loading={status.syncing} onPress={() => void syncRunner.flush(true)} /> : null}
      </Sheet>
      <ConfirmSheet
        visible={toDiscard !== null}
        title="Discard this workout?"
        body="It will be deleted from this device and never reach your history."
        confirmLabel="Discard workout"
        destructive
        onConfirm={() => { const id = toDiscard; setToDiscard(null); if (id) syncRunner.dismiss(id); }}
        onClose={() => setToDiscard(null)}
      />
    </>
  );
};

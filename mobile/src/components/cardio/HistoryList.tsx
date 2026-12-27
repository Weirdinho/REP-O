import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { activityInfo } from '@shared/utils/cardioMath';
import { formatDurationShort } from '@shared/utils/cardioClient';
import type { CardioSession } from '@shared/types/cardio';
import { fonts, useTheme } from '@/theme';
import { Button, Card, ConfirmSheet, EmptyState, ErrorBanner, Icon, Loading, Text, tap } from '@/components/ui';
import { METHOD_LABEL, SourceTag, fmtDateTime, fmtKm, paceOrSpeed } from './shared';
import { bumpCardioVersion } from './store';

interface ListResponse { sessions: CardioSession[]; nextBefore: string | null }

export const HistoryList: React.FC<{ refreshKey: number; onChanged: () => void; onLogFirst: () => void }> = ({ refreshKey, onChanged, onLogFirst }) => {
  const [items, setItems] = useState<CardioSession[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<CardioSession | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    setError(null);
    api<ListResponse>('/api/cardio?limit=20')
      .then((r) => { if (!off) { setItems(r.sessions); setNext(r.nextBefore ?? null); } })
      .catch((e) => { if (!off) setError(errorMessage(e, 'Could not load your cardio history.')); });
    return () => { off = true; };
  }, [refreshKey, nonce]);

  const more = async () => {
    if (!next || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const r = await api<ListResponse>(`/api/cardio?limit=20&before=${encodeURIComponent(next)}`);
      setItems((cur) => [...(cur ?? []), ...r.sessions.filter((s) => !(cur ?? []).some((c) => c.id === s.id))]);
      setNext(r.nextBefore ?? null);
    } catch (e) {
      setMoreError(errorMessage(e, 'Could not load more sessions.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const remove = useCallback(async () => {
    if (!toDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api(`/api/cardio/${encodeURIComponent(toDelete.id)}`, { method: 'DELETE' });
      setItems((cur) => (cur ?? []).filter((s) => s.id !== toDelete.id));
      setToDelete(null);
      bumpCardioVersion();
      onChanged();
    } catch (e) {
      setDeleteError(errorMessage(e, 'Could not delete this session.'));
    } finally {
      setDeleting(false);
    }
  }, [toDelete, onChanged]);

  return (
    <View style={{ gap: 12 }}>
      <Text v="title" accessibilityRole="header">History</Text>
      {error && !items ? (
        <ErrorBanner message={error} onRetry={() => setNonce((n) => n + 1)} />
      ) : !items ? (
        <View style={{ height: 120 }}><Loading label="Loading your sessions…" /></View>
      ) : items.length === 0 ? (
        <Card><EmptyState icon="heart-outline" title="No cardio sessions yet" body="Start a timer or GPS session, or add one you already did." action={{ label: 'Log your first session', onPress: onLogFirst }} /></Card>
      ) : (
        <>
          {items.map((s) => <Row key={s.id} s={s} open={openId === s.id} onToggle={() => setOpenId(openId === s.id ? null : s.id)} onDelete={() => { setDeleteError(null); setToDelete(s); }} />)}
          <ErrorBanner message={moreError} />
          {next ? <Button title="Load more" variant="secondary" loading={loadingMore} onPress={() => void more()} /> : null}
        </>
      )}
      <ConfirmSheet
        visible={!!toDelete}
        title="Delete this session?"
        body={toDelete ? `${activityInfo(toDelete.activity).label} on ${fmtDateTime(toDelete.startedAt)} will be permanently removed and your totals will update.${deleteError ? `\n\n${deleteError}` : ''}` : undefined}
        confirmLabel="Delete session"
        destructive
        loading={deleting}
        onConfirm={() => void remove()}
        onClose={() => setToDelete(null)}
      />
    </View>
  );
};

const Row: React.FC<{ s: CardioSession; open: boolean; onToggle: () => void; onDelete: () => void }> = ({ s, open, onToggle, onDelete }) => {
  const t = useTheme();
  const info = activityInfo(s.activity);
  const ps = paceOrSpeed(s);
  const est = s.caloriesSource === 'estimated';
  const detail = (label: string, value: string, source?: CardioSession['durationSource']) => (
    <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <Text v="small" tone="muted">{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text v="small" style={{ fontFamily: fonts.mono }}>{value}</Text>
        <SourceTag source={source} />
      </View>
    </View>
  );
  return (
    <Card style={{ padding: 0, gap: 0 }}>
      <Pressable
        onPress={() => { tap(); onToggle(); }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${info.label}, ${fmtDateTime(s.startedAt)}, ${formatDurationShort(s.durationSec)}${s.distanceKm ? `, ${fmtKm(s.distanceKm)}` : ''}. ${open ? 'Collapse' : 'Expand'} details`}
        style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64 }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text v="bodyStrong">{info.label}</Text>
            <Text v="caption" tone="muted">{METHOD_LABEL[s.method]}</Text>
          </View>
          <Text v="small" tone="muted">{fmtDateTime(s.startedAt)}</Text>
          <Text v="small" style={{ fontFamily: fonts.mono }}>
            {[formatDurationShort(s.durationSec), s.distanceKm ? fmtKm(s.distanceKm) : null, ps?.value ?? null, s.calories !== undefined ? `${est ? '≈ ' : ''}${s.calories} kcal${est ? ' est.' : ''}` : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
      </Pressable>
      {open ? (
        <View style={{ padding: 14, paddingTop: 4, gap: 8 }}>
          {detail('Duration', formatDurationShort(s.durationSec), s.durationSource)}
          {s.distanceKm ? detail('Distance', fmtKm(s.distanceKm), s.distanceSource) : null}
          {s.calories !== undefined ? detail('Calories', `${s.calories} kcal`, s.caloriesSource) : null}
          {s.inclinePercent !== undefined ? detail('Incline', `${s.inclinePercent}%`) : null}
          {s.elevationGainM !== undefined ? detail('Elevation gain', `${Math.round(s.elevationGainM)} m`) : null}
          {(s.pausedSec ?? 0) > 0 ? detail('Paused', formatDurationShort(s.pausedSec!)) : null}
          {s.notes ? <Text v="small"><Text v="small" tone="muted">Notes: </Text>{s.notes}</Text> : null}
          <Text v="caption" tone="muted">{s.verified ? 'Counts toward challenges and leaderboards.' : 'Manual entry: does not count toward challenges or leaderboards.'}</Text>
          <Button title="Delete session" icon="trash-outline" variant="danger" small onPress={onDelete} />
        </View>
      ) : null}
    </Card>
  );
};

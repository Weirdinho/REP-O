import { fromW, toW, wUnit } from '@shared/utils/units';
import { weightStep } from '@shared/utils/trainingClient';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { api, ApiError, errorMessage } from '@/lib/api';
import { radius, useTheme } from '@/theme';
import { Badge, Button, Card, Chip, ChipRow, Field, Icon, Sheet, Text, success } from '@/components/ui';
import { ActionBadge } from './ui';
import { RATING_LABEL, kg, targetLine } from './labels';
import type { Rating, RecItem } from './types';

type Respond = 'accept' | 'modify' | 'dismiss';
const STATUS_TEXT: Record<string, string> = { accepted: 'Accepted', modified: 'Modified', dismissed: 'Dismissed', superseded: 'Replaced by a newer workout', pending: '', none: '' };

const Stepper: React.FC<{ value: number; step: number; onChange: (v: number) => void; label: string }> = ({ value, step, onChange, label }) => {
  const t = useTheme();
  const btn = (name: 'remove' | 'add', delta: number, a11y: string) => (
    <Pressable
      onPress={() => onChange(Math.min(1000, Math.max(0, fromW(Math.round((toW(value) + delta) * 100) / 100))))}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={6}
      style={{ width: 48, height: 48, borderCurve: 'continuous', borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceAlt }}
    >
      <Icon name={name} size={22} color={t.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }} accessible={false}>
      {btn('remove', -step, `${label}: decrease by ${step} ${wUnit()}`)}
      <Text v="title" accessibilityLabel={`${label}: ${kg(value)}`} accessibilityLiveRegion="polite" style={{ minWidth: 90, textAlign: 'center' }}>{kg(value)}</Text>
      {btn('add', step, `${label}: increase by ${step} ${wUnit()}`)}
    </View>
  );
};

/** One exercise: badge, numbers, confidence, Why?, and Accept / Modify / Dismiss + feedback. */
export const RecommendationRow: React.FC<{ item: RecItem; onUpdated: (r: RecItem) => void; onStale: () => void }> = ({ item, onUpdated, onStale }) => {
  const t = useTheme();
  const [why, setWhy] = useState(false);
  const [busy, setBusy] = useState<Respond | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modify, setModify] = useState(false);
  const [weight, setWeight] = useState(item.userNextWeightKg ?? item.nextWeightKg ?? 0);
  const [fb, setFb] = useState(false);
  const [rating, setRating] = useState<Rating | null>(item.feedback?.rating ?? null);
  const [note, setNote] = useState(item.feedback?.note ?? '');
  const [change, setChange] = useState(false);

  const id = item.recommendationId;
  const answered = item.status === 'accepted' || item.status === 'modified' || item.status === 'dismissed';
  const canAnswer = !!id && item.action !== 'insufficient_data' && item.status !== 'superseded';
  const canModify = item.nextWeightKg !== null;
  const line = targetLine(item);

  const send = async (action: Respond, extra?: { nextWeightKg?: number; feedback?: { rating?: Rating; note?: string } }) => {
    if (!id) return false;
    setBusy(action); setError(null);
    try {
      const res = await api<{ recommendation: RecItem }>(`/api/training/recommendations/${id}/respond`, { method: 'POST', body: { action, ...extra } });
      onUpdated({ ...item, ...res.recommendation, substitutions: item.substitutions, stalled: item.stalled });
      success();
      setChange(false);
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) onStale();
      setError(errorMessage(err, 'Could not save your answer.'));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const sendFeedback = async () => {
    const feedback = { ...(rating ? { rating } : {}), ...(note.trim() ? { note: note.trim() } : {}) };
    if (!feedback.rating && !feedback.note) { setError('Pick a rating or write a note.'); return; }
    const action: Respond = item.status === 'modified' ? 'modify' : item.status === 'dismissed' ? 'dismiss' : 'accept';
    const ok = await send(action, { ...(action === 'modify' ? { nextWeightKg: item.userNextWeightKg ?? item.nextWeightKg ?? 0 } : {}), feedback });
    if (ok) setFb(false);
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text v="bodyStrong">{item.exerciseName ?? 'Exercise'}</Text>
          {item.muscleGroup ? <Text v="small" tone="muted">{item.muscleGroup}</Text> : null}
        </View>
        <ActionBadge action={item.action} />
      </View>

      {line ? (
        <Text v="mono" accessibilityLabel={`Target: ${line}`}>{line}</Text>
      ) : (
        <Text v="small" tone="muted">Log at least 2 sessions of this exercise to get a target.</Text>
      )}
      {item.targetRepRange && item.action !== 'insufficient_data' ? (
        <Text v="small" tone="muted">Rep range {item.targetRepRange.min}–{item.targetRepRange.max}</Text>
      ) : null}
      {item.action !== 'insufficient_data' ? (
        <Text v="small" tone="muted">Confidence: {item.confidence} · {item.sessionsAnalysed} sessions analysed</Text>
      ) : null}
      {item.status === 'modified' && item.userNextWeightKg !== undefined ? (
        <Text v="small" tone="accent">Your weight: {kg(item.userNextWeightKg)}</Text>
      ) : null}
      {STATUS_TEXT[item.status] ? <Badge label={STATUS_TEXT[item.status]} tone="muted" /> : null}
      {item.feedback?.rating ? <Text v="small" tone="muted">Feedback: {RATING_LABEL[item.feedback.rating]}{item.feedback.note ? ` · “${item.feedback.note}”` : ''}</Text> : null}

      {item.action !== 'insufficient_data' ? (
        <Pressable onPress={() => setWhy((w) => !w)} accessibilityRole="button" accessibilityState={{ expanded: why }} accessibilityLabel={`Why? ${item.exerciseName ?? ''}`} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }}>
          <Text v="caption" tone="accent">Why?</Text>
          <Icon name={why ? 'chevron-up' : 'chevron-down'} size={14} color={t.accentText} />
        </Pressable>
      ) : null}
      {why ? (
        <View style={{ gap: 6 }}>
          {item.reasons.map((r, i) => <Text key={i} v="small" tone="soft">• {r}</Text>)}
          {item.evidence.length > 0 ? (
            <View style={{ gap: 2, paddingTop: 4 }}>
              <Text v="label" tone="muted">Your recent sessions</Text>
              {item.evidence.map((e, i) => (
                <Text key={i} v="small" tone="muted" style={{ fontFamily: 'JetBrainsMono_500Medium' }}>
                  {e.date} · {kg(e.topSetWeight)} × {e.reps}{e.rpe !== null ? ` @RPE ${e.rpe}` : ''} · {e.sets} sets
                </Text>
              ))}
            </View>
          ) : null}
          {item.substitutions?.length ? (
            <View style={{ gap: 4 }}>
              <Text v="label" tone="muted">Alternatives</Text>
              {item.substitutions.map((s) => <Text key={s.exerciseId} v="small" tone="accent" onPress={() => router.push(`/exercise/${s.exerciseId}`)}>{s.name}{s.equipment ? ` (${s.equipment})` : ''}</Text>)}
            </View>
          ) : null}
        </View>
      ) : null}

      {canAnswer && (!answered || change) ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Accept" small style={{ flex: 1 }} loading={busy === 'accept'} disabled={!!busy} onPress={() => void send('accept')} />
          {canModify ? <Button title="Modify" variant="secondary" small style={{ flex: 1 }} disabled={!!busy} onPress={() => { setWeight(item.userNextWeightKg ?? item.nextWeightKg ?? 0); setModify(true); }} /> : null}
          <Button title="Dismiss" variant="ghost" small style={{ flex: 1 }} loading={busy === 'dismiss'} disabled={!!busy} onPress={() => void send('dismiss')} />
        </View>
      ) : null}
      {canAnswer && answered ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Add feedback" variant="secondary" small style={{ flex: 1 }} onPress={() => setFb(true)} />
          <Button title={change ? 'Cancel' : 'Change answer'} variant="ghost" small style={{ flex: 1 }} onPress={() => setChange((c) => !c)} />
        </View>
      ) : null}
      {error ? <Text v="small" tone="danger" accessibilityRole="alert">{error}</Text> : null}

      <Sheet visible={modify} onClose={() => setModify(false)} title="Use a different weight">
        <Text v="small" tone="muted">Suggested: {item.nextWeightKg !== null ? kg(item.nextWeightKg) : '–'}. Step: {weightStep(item)} {wUnit()}.</Text>
        <Stepper value={weight} step={weightStep(item)} onChange={setWeight} label="Weight" />
        <Button title="Save weight" loading={busy === 'modify'} onPress={async () => { if (await send('modify', { nextWeightKg: weight })) setModify(false); }} />
        {error ? <Text v="small" tone="danger">{error}</Text> : null}
      </Sheet>

      <Sheet visible={fb} onClose={() => setFb(false)} title="How did it feel?">
        <ChipRow wrap>
          {(Object.keys(RATING_LABEL) as Rating[]).map((k) => <Chip key={k} label={RATING_LABEL[k]} selected={rating === k} onPress={() => setRating(rating === k ? null : k)} />)}
        </ChipRow>
        <Field label="Note (optional, 200 characters max)" value={note} onChangeText={(s) => setNote(s.slice(0, 200))} multiline />
        {error ? <Text v="small" tone="danger">{error}</Text> : null}
        <Button title="Send feedback" loading={!!busy} onPress={sendFeedback} />
      </Sheet>
    </Card>
  );
};

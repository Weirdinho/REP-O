import { fromW, toW, wUnit, wt } from '@shared/utils/units';
import React, { useState } from 'react';
import { View } from 'react-native';
import { fonts, useTheme } from '@/theme';
import { Button, Field, Icon, Sheet, Text } from '@/components/ui';
import { confidenceNote, parseModifyWeight, type RecommendationRow, type SuggestionView } from '@shared/utils/suggestion';

/** "Suggested: 62.5 kg × 8" with a why sheet and Accept / Modify / Dismiss. Rendered only for a usable suggestion. */
export const SuggestionCard: React.FC<{
  row: RecommendationRow;
  view: SuggestionView;
  busy: boolean;
  onAccept: () => void;
  onModify: (kg: number) => void;
  onDismiss: () => void;
}> = ({ row, view, busy, onAccept, onModify, onDismiss }) => {
  const t = useTheme();
  const [why, setWhy] = useState(false);
  const [modify, setModify] = useState(false);
  const [raw, setRaw] = useState('');
  const parsed = parseModifyWeight(raw);
  const answered = view.state !== 'pending';

  return (
    <View style={{ borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: t.accent, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="trending-up" size={18} color={t.accentText} />
        <View style={{ flex: 1 }}>
          <Text v="bodyStrong" style={{ fontFamily: fonts.mono }}>{view.label}</Text>
          <Text v="small" tone="muted">{view.actionLabel} · from your recent sets{answered ? ` · ${view.state === 'accepted' ? 'accepted' : 'adjusted by you'}` : ''}</Text>
        </View>
        <Button title="Why?" small variant="ghost" onPress={() => setWhy(true)} />
      </View>
      {!answered ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button title="Accept" small icon="checkmark" loading={busy} onPress={onAccept} />
          <Button title="Modify" small variant="secondary" onPress={() => { setRaw(view.weightKg !== null ? String(toW(view.weightKg)) : ''); setModify(true); }} />
          <Button title="Dismiss" small variant="ghost" onPress={onDismiss} />
        </View>
      ) : null}

      <Sheet visible={why} onClose={() => setWhy(false)} title="Why this suggestion">
        <Text tone="soft">{view.label.replace('Suggested: ', 'Next time: ')}</Text>
        {(row.reasons ?? []).length ? (
          (row.reasons ?? []).map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <Text tone="muted">•</Text>
              <Text style={{ flex: 1 }}>{r}</Text>
            </View>
          ))
        ) : (
          <Text tone="muted">Based on your last logged sessions for this exercise.</Text>
        )}
        {(row.evidence ?? []).length ? (
          <View style={{ gap: 4 }}>
            <Text v="caption" tone="muted">Recent top sets</Text>
            {(row.evidence ?? []).slice(-4).map((e) => (
              <Text key={e.date} v="small" style={{ fontFamily: fonts.mono }}>
                {e.date.slice(0, 10)} · {wt(e.topSetWeight)} × {e.reps}{e.rpe ? ` @RPE ${e.rpe}` : ''}
              </Text>
            ))}
          </View>
        ) : null}
        {row.confidence ? <Text v="small" tone="muted">{confidenceNote(row.confidence)}{row.sessionsAnalysed ? ` · ${row.sessionsAnalysed} sessions analysed` : ''}</Text> : null}
        <Text v="small" tone="muted">Worked out only from the sets you logged. It is a starting point, not a prescription: go lighter if a set feels wrong.</Text>
        <Button title="Close" variant="ghost" onPress={() => setWhy(false)} />
      </Sheet>

      <Sheet visible={modify} onClose={() => setModify(false)} title="Use a different weight">
        <Field label={`Next weight (${wUnit()})`} keyboardType="decimal-pad" value={raw} onChangeText={setRaw} selectTextOnFocus error={raw.trim() && parsed === null ? 'Enter a weight between 0 and 1000.' : null} style={{ fontFamily: fonts.mono }} />
        <Button title="Save my weight" disabled={parsed === null} loading={busy} onPress={() => { if (parsed !== null) { setModify(false); onModify(fromW(parsed)); } }} />
        <Button title="Cancel" variant="ghost" onPress={() => setModify(false)} />
      </Sheet>
    </View>
  );
};

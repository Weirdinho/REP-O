import React from 'react';
import { View } from 'react-native';
import { activityInfo } from '@shared/utils/cardioMath';
import { formatDurationShort } from '@shared/utils/cardioClient';
import type { CardioSession } from '@shared/types/cardio';
import type { RewardSummary } from '@shared/types/engagement';
import { RewardPanel } from '@/components/workout/RewardPanel';
import { fonts, useTheme } from '@/theme';
import { Button, Card, Icon, Text } from '@/components/ui';
import { METHOD_LABEL, SourceTag, Tile, fmtDateTime, fmtKm, paceOrSpeed } from './shared';

export const SavedCard: React.FC<{ session: CardioSession; rewards?: RewardSummary | null; onDone: () => void; onAnother: () => void }> = ({ session: s, rewards, onDone, onAnother }) => {
  const t = useTheme();
  const info = activityInfo(s.activity);
  const ps = paceOrSpeed(s);
  const est = s.caloriesSource === 'estimated';
  return (
    <Card style={{ borderColor: t.accent, padding: 20, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name="checkmark-circle" size={28} color={t.accentText} />
        <View style={{ flex: 1 }}>
          <Text v="title" accessibilityRole="header">Session saved</Text>
          <Text v="small" tone="muted">{info.label} · {fmtDateTime(s.startedAt)} · {METHOD_LABEL[s.method]}</Text>
        </View>
      </View>
      <RewardPanel rewards={rewards} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Tile label="Duration" value={formatDurationShort(s.durationSec)} sub={<SourceTag source={s.durationSource} />} />
        <Tile label="Distance" value={s.distanceKm ? fmtKm(s.distanceKm) : '–'} sub={s.distanceKm ? <SourceTag source={s.distanceSource} /> : 'Not recorded'} />
        <Tile label={ps?.label ?? 'Pace'} value={ps?.value ?? '–'} sub={ps ? 'Calculated' : 'Needs distance'} />
        <Tile
          label="Calories"
          value={s.calories !== undefined ? `${est ? '≈ ' : ''}${s.calories} kcal` : '–'}
          sub={s.calories !== undefined ? <SourceTag source={s.caloriesSource} /> : 'Add your weight to your profile for estimates'}
        />
      </View>
      {s.inclinePercent !== undefined || s.elevationGainM !== undefined || (s.pausedSec ?? 0) > 0 ? (
        <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>
          {s.inclinePercent !== undefined ? `Incline ${s.inclinePercent}%  ` : ''}
          {s.elevationGainM !== undefined ? `Elevation +${Math.round(s.elevationGainM)} m  ` : ''}
          {(s.pausedSec ?? 0) > 0 ? `Paused ${formatDurationShort(s.pausedSec!)}` : ''}
        </Text>
      ) : null}
      <Text v="small" tone="muted">
        {s.verified
          ? 'This session was timed in REPWISE, so it counts toward challenges and leaderboards.'
          : 'Manual sessions count toward your totals and goals, but not toward challenges or leaderboards.'}
      </Text>
      <Button title="Done" onPress={onDone} />
      <Button title="Log another" variant="secondary" onPress={onAnother} />
    </Card>
  );
};

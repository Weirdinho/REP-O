import React from 'react';
import { View } from 'react-native';
import { activityInfo, formatPace } from '@shared/utils/cardioMath';
import { formatDurationShort } from '@shared/utils/cardioClient';
import type { CardioSession, ValueSource } from '@shared/types/cardio';
import { fonts, radius, useTheme } from '@/theme';
import { Text } from '@/components/ui';

export const SOURCE_LABEL: Record<ValueSource, string> = { entered: 'Entered', recorded: 'Recorded', estimated: 'Estimated' };
export const METHOD_LABEL: Record<CardioSession['method'], string> = { manual: 'Manual', timer: 'Timer', gps: 'GPS', device: 'Device' };

/** Small pill saying where a value came from (Entered / Recorded / Estimated), straight from the API field. */
export const SourceTag: React.FC<{ source?: ValueSource }> = ({ source }) => {
  const t = useTheme();
  if (!source) return null;
  return (
    <View style={{ alignSelf: 'flex-start', borderRadius: radius.pill, borderWidth: 1, borderColor: t.border, paddingHorizontal: 8, paddingVertical: 1 }}>
      <Text v="caption" tone="muted" style={{ fontSize: 11, lineHeight: 15 }}>{SOURCE_LABEL[source]}</Text>
    </View>
  );
};

export const paceOrSpeed = (s: Pick<CardioSession, 'activity' | 'paceSecPerKm' | 'speedKmh'>): { label: string; value: string } | null => {
  const style = activityInfo(s.activity).paceStyle;
  if (style === 'speed' && s.speedKmh) return { label: 'Speed', value: `${s.speedKmh.toFixed(1)} km/h` };
  if (s.paceSecPerKm) return { label: 'Pace', value: `${formatPace(s.paceSecPerKm)} /km` };
  if (s.speedKmh) return { label: 'Speed', value: `${s.speedKmh.toFixed(1)} km/h` };
  return null;
};

export const fmtKm = (km: number) => `${km >= 100 ? km.toFixed(0) : km.toFixed(2).replace(/0$/, '')} km`;
export const fmtMinutes = (m: number) => formatDurationShort(Math.round(m * 60));
export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

/** Label + value tile used on the saved summary and the weekly totals. */
export const Tile: React.FC<{ label: string; value: string; sub?: React.ReactNode; width?: '48%' | '100%' }> = ({ label, value, sub, width = '48%' }) => {
  const t = useTheme();
  return (
    <View style={{ width, backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: 12, padding: 12, gap: 2 }}>
      <Text v="small" tone="muted">{label}</Text>
      <Text v="heading" style={{ fontFamily: fonts.mono }}>{value}</Text>
      {typeof sub === 'string' ? <Text v="caption" tone="muted">{sub}</Text> : sub}
    </View>
  );
};

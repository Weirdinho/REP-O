import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Polyline, Stop } from 'react-native-svg';
import { Text, } from './ui';
import { useTheme } from '@/theme';

export const ActivityBarChart: React.FC<{ data: Array<{ label: string; value: number; highlight?: boolean }>; height?: number }> = ({ data, height = 130 }) => {
  const t = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, height: height + 22 }}>
      {data.map((d, i) => (
        <View key={`${d.label}-${i}`} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
          <View style={{ height, width: '100%', maxWidth: 34, justifyContent: 'flex-end', backgroundColor: t.surfaceAlt, borderRadius: 8, overflow: 'hidden' }}>
            <View style={{ height: `${d.value === 0 ? 5 : Math.max(8, (d.value / max) * 100)}%`, backgroundColor: d.value > 0 ? t.accent : t.border, borderRadius: 8 }} />
          </View>
          <Text v="caption" tone="muted">{d.label}</Text>
        </View>
      ))}
    </View>
  );
};

export const TrendLineChart: React.FC<{ data: Array<{ label: string; value: number }>; height?: number }> = ({ data, height = 150 }) => {
  const t = useTheme();
  const [w, setW] = React.useState(320);
  if (data.length === 0) return <Text v="small" tone="muted" style={{ textAlign: 'center', paddingVertical: 40 }}>No data recorded in this period yet.</Text>;
  const padX = 18, padY = 18;
  const vals = data.map((d) => d.value);
  const min = Math.min(...vals), max = Math.max(...vals), span = Math.max(1, max - min);
  const pts = data.map((d, i) => ({
    x: data.length === 1 ? w / 2 : padX + (i / (data.length - 1)) * (w - padX * 2),
    y: padY + (1 - (d.value - min) / span) * (height - padY * 2),
  }));
  const area = pts.length > 1 ? `M ${pts[0].x} ${height - padY} L ${pts.map((p) => `${p.x} ${p.y}`).join(' L ')} L ${pts[pts.length - 1].x} ${height - padY} Z` : '';
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width || 320)}>
      <Svg width={w} height={height}>
        <Defs>
          <LinearGradient id="trend" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#B7F36B" stopOpacity={0.28} />
            <Stop offset="1" stopColor="#B7F36B" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Line x1={padX} y1={height - padY} x2={w - padX} y2={height - padY} stroke={t.border} strokeWidth={1} />
        {area ? <Path d={area} fill="url(#trend)" /> : null}
        {pts.length > 1 ? <Polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#B7F36B" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {pts.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={4.5} fill="#0B0D0C" stroke="#B7F36B" strokeWidth={2.5} />)}
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8 }}>
        <Text v="caption" tone="muted">{data[0].label}</Text>
        {data.length > 2 ? <Text v="caption" tone="muted">{data[Math.floor(data.length / 2)].label}</Text> : null}
        <Text v="caption" tone="muted">{data[data.length - 1].label}</Text>
      </View>
    </View>
  );
};

export const CompletionRing: React.FC<{ percent: number; size?: number; label?: string }> = ({ percent, size = 76, label }) => {
  const t = useTheme();
  const c = Math.max(0, Math.min(100, percent));
  const stroke = 7, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={t.border} strokeWidth={stroke} />
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#B7F36B" strokeWidth={stroke} strokeDasharray={`${circ}`} strokeDashoffset={circ - (c / 100) * circ} strokeLinecap="round" />
      </Svg>
      <View style={{ position: 'absolute' }}><Text v="mono" style={{ fontWeight: '600' }}>{label ?? `${c}%`}</Text></View>
    </View>
  );
};

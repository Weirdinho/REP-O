/** Charts for the nutrition screens (react-native-svg, same look as Charts.tsx). */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { Text } from './ui';
import { fonts, useTheme } from '@/theme';

export const MACRO_COLORS = { protein: '#B7F36B', carbs: '#7CC4FF', fat: '#FFB86B' } as const;

/** Calories ring: consumed vs target, remaining in the middle. */
export const CalorieRing: React.FC<{ consumed: number; target: number; size?: number }> = ({ consumed, target, size = 132 }) => {
  const t = useTheme();
  const stroke = 11, r = (size - stroke) / 2, circ = 2 * Math.PI * r;
  const p = target > 0 ? Math.max(0, Math.min(1, consumed / target)) : 0;
  const over = target > 0 && consumed > target;
  const left = Math.round(target - consumed);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={t.border} strokeWidth={stroke} />
        <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={over ? t.danger : '#B7F36B'} strokeWidth={stroke} strokeDasharray={`${circ}`} strokeDashoffset={circ - p * circ} strokeLinecap="round" />
      </Svg>
      <View style={{ position: 'absolute', alignItems: 'center' }}>
        <Text style={{ fontFamily: fonts.mono, fontSize: 24, lineHeight: 28 }}>{Math.abs(left).toLocaleString()}</Text>
        <Text v="caption" tone={over ? 'danger' : 'muted'}>{over ? 'kcal over' : 'kcal left'}</Text>
      </View>
    </View>
  );
};

/** One macro: label, grams consumed / target, bar. */
export const MacroBar: React.FC<{ label: string; value: number; target?: number | null; color: string }> = ({ label, value, target, color }) => {
  const t = useTheme();
  const p = target && target > 0 ? Math.min(1, value / target) : 0;
  const over = !!target && value > target * 1.05;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text v="caption" tone="soft">{label}</Text>
        <Text style={{ fontFamily: fonts.mono, fontSize: 12.5 }} tone={over ? 'danger' : 'text'}>
          {Math.round(value)}{target ? ` / ${Math.round(target)}` : ''} g
        </Text>
      </View>
      <View style={{ height: 7, borderRadius: 4, backgroundColor: t.surfaceAlt, overflow: 'hidden' }}>
        <View style={{ width: `${p * 100}%`, height: '100%', backgroundColor: over ? t.danger : color, borderRadius: 4 }} />
      </View>
    </View>
  );
};

export interface DayPoint { label: string; kcal: number; weightKg?: number; logged: boolean }

/** Daily calories as bars with a dashed target line; optional weight line on its own scale. */
export const CaloriesChart: React.FC<{ data: DayPoint[]; target?: number | null; showWeight?: boolean; height?: number }> = ({
  data, target, showWeight, height = 160,
}) => {
  const t = useTheme();
  const [w, setW] = React.useState(320);
  const padL = 4, padR = 4, padT = 10, padB = 4;
  const maxKcal = Math.max(1, target ?? 0, ...data.map((d) => d.kcal)) * 1.1;
  const plotH = height - padT - padB;
  const step = (w - padL - padR) / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(22, step * 0.7));
  const y = (k: number) => padT + plotH - (k / maxKcal) * plotH;
  const weights = data.map((d, i) => ({ i, v: d.weightKg })).filter((x): x is { i: number; v: number } => typeof x.v === 'number');
  const wMin = Math.min(...weights.map((x) => x.v)), wMax = Math.max(...weights.map((x) => x.v));
  const wSpan = Math.max(0.5, wMax - wMin);
  const wy = (v: number) => padT + 6 + (1 - (v - wMin) / wSpan) * (plotH - 12);
  const cx = (i: number) => padL + step * i + step / 2;
  const first = data[0]?.label, last = data[data.length - 1]?.label;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width || 320)}>
      <Svg width={w} height={height}>
        <Line x1={padL} y1={padT + plotH} x2={w - padR} y2={padT + plotH} stroke={t.border} strokeWidth={1} />
        {data.map((d, i) => {
          const over = !!target && d.kcal > target * 1.1;
          return d.kcal > 0 ? (
            <Rect key={i} x={cx(i) - barW / 2} y={y(d.kcal)} width={barW} height={Math.max(2, padT + plotH - y(d.kcal))} rx={Math.min(4, barW / 2)} fill={over ? t.danger : '#B7F36B'} opacity={0.9} />
          ) : (
            <Rect key={i} x={cx(i) - barW / 2} y={padT + plotH - 2} width={barW} height={2} rx={1} fill={t.border} />
          );
        })}
        {target ? (
          <>
            <Line x1={padL} y1={y(target)} x2={w - padR} y2={y(target)} stroke={t.soft} strokeWidth={1} strokeDasharray="4 4" />
            <SvgText x={w - padR} y={y(target) - 4} fontSize={10} fill={t.muted} textAnchor="end" fontFamily={fonts.mono}>{`${Math.round(target)} goal`}</SvgText>
          </>
        ) : null}
        {showWeight && weights.length > 1 ? (
          <>
            <Polyline points={weights.map((x) => `${cx(x.i)},${wy(x.v)}`).join(' ')} fill="none" stroke="#7CC4FF" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {weights.map((x) => <Circle key={x.i} cx={cx(x.i)} cy={wy(x.v)} r={3.5} fill={t.bg} stroke="#7CC4FF" strokeWidth={2} />)}
          </>
        ) : null}
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Text v="caption" tone="muted">{first}</Text>
        <Text v="caption" tone="muted">{last}</Text>
      </View>
    </View>
  );
};

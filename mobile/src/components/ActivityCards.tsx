import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { changeLine, dayLine, dayText, milestoneFraction, milestoneText, monthLabels, yearLine, type ActivityResponse } from '@shared/utils/activityClient';
import type { CalendarDay } from '@shared/utils/consistency';
import { Card, ErrorBanner, ProgressBar, SkeletonCard, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';

const CELL = 14, STEP = 17, TOP = 18;

const Year: React.FC<{ days: CalendarDay[] }> = ({ days }) => {
  const t = useTheme();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [picked, setPicked] = useState<CalendarDay | null>(null);
  const fill = { workout: t.isDark ? t.accent : '#7BB32E', cardio: t.isDark ? '#5E8F2E' : '#33691E', mobility: t.isDark ? '#6E7A71' : '#9AA59C' };
  return (
    <Card>
      <Text v="heading">Your year</Text>
      <Text v="small" tone="muted">{yearLine(days)}</Text>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
        <View
          accessible accessibilityRole="image" accessibilityLabel={`Activity calendar. ${yearLine(days)}`}
          onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => true}
          onResponderRelease={(e) => { const d = days[Math.floor(e.nativeEvent.locationX / STEP) * 7 + Math.floor((e.nativeEvent.locationY - TOP) / STEP)]; if (d && !d.future && e.nativeEvent.locationY >= TOP) setPicked(d); }}
        >
          <View pointerEvents="none">
            <Svg width={(days.length / 7) * STEP} height={TOP + 7 * STEP}>
              {monthLabels(days).map((m) => <SvgText key={m.week} x={m.week * STEP} y={11} fontSize={11} fill={t.muted}>{m.label}</SvgText>)}
              {days.map((d, i) => (d.future ? null : <Rect key={d.date} x={Math.floor(i / 7) * STEP} y={TOP + (i % 7) * STEP} width={CELL} height={CELL} rx={3} fill={d.kind ? fill[d.kind] : t.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)'} stroke={picked?.date === d.date ? t.text : undefined} strokeWidth={picked?.date === d.date ? 1.5 : 0} />))}
            </Svg>
          </View>
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        {([['workout', 'Workout'], ['cardio', 'Cardio'], ['mobility', 'Mobility only']] as const).map(([k, l]) => <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: fill[k] }} /><Text v="caption" tone="muted">{l}</Text></View>)}
      </View>
      <Text v="small" tone={picked ? undefined : 'muted'} accessibilityLiveRegion="polite">{picked ? dayLine(picked) : 'Tap a day to see what you did.'}</Text>
    </Card>
  );
};

/** Consistency score, a year of active days and the next milestones, all counted from saved sessions. */
export const ActivityCards: React.FC<{ refreshKey: string | number }> = ({ refreshKey }) => {
  const t = useTheme();
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { setError(null); api<ActivityResponse>('/api/progress/activity').then(setData).catch((e) => setError(errorMessage(e, 'Could not load your activity.'))); }, []);
  useEffect(load, [load, refreshKey]);
  if (!data) return error ? <ErrorBanner message={error} onRetry={load} /> : <SkeletonCard lines={4} label="Loading your activity" />;
  const c = data.consistency, change = changeLine(c);
  return (
    <>
      <Card>
        <Text v="heading">Consistency score</Text>
        {c.score === null ? <Text v="small" tone="muted">{c.note}</Text> : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text v="display">{c.score}</Text><Text v="small" tone="muted" style={{ flex: 1 }}>of 100</Text><Text v="bodyStrong">{c.label}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, height: 60 }}>
              {c.weeks.map((w) => (
                <View key={w.start} accessible accessibilityLabel={`Week of ${dayText(w.start)}: ${w.days} of ${c.target} days`} style={{ flex: 1, borderRadius: 6, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: t.surfaceAlt }}>
                  <View style={{ height: `${w.pct}%`, backgroundColor: t.isDark ? t.accent : '#7BB32E' }} />
                </View>
              ))}
            </View>
            <Text v="small">{c.note}</Text>
            {change ? <Text v="small" tone="muted">{change}</Text> : null}
          </>
        )}
        <Text v="caption" tone="muted">The share of your weekly target you trained, averaged over up to eight full weeks. Training more than your target does not raise it, so rest days never cost you.</Text>
      </Card>
      <Year days={data.calendar} />
      <Card style={{ gap: 16 }}>
        <Text v="heading">Milestones</Text>
        {data.milestones.map((m) => (
          <View key={m.id} accessible style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text v="bodyStrong">{m.label}</Text><Text v="bodyStrong">{milestoneText(m.value, m.unit)}</Text></View>
            <ProgressBar value={milestoneFraction(m)} />
            <Text v="caption" tone="muted">{m.value >= m.next ? '' : `Next: ${milestoneText(m.next, m.unit)}. `}{m.reached !== null && m.reachedOn ? `Reached ${milestoneText(m.reached, m.unit)} on ${dayText(m.reachedOn)}.` : ''}</Text>
          </View>
        ))}
      </Card>
    </>
  );
};

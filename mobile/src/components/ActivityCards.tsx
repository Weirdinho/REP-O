import React, { useCallback, useEffect, useRef, useState } from 'react';
import { lastAnswer } from '@shared/utils/answers';
import { ScrollView, View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { dayLine, dayText, milestoneFraction, milestoneText, monthLabels, yearLine, type ActivityResponse } from '@shared/utils/activityClient';
import type { CalendarDay } from '@shared/utils/consistency';
import { ProgressBar, Text } from '@/components/ui';
import { Collapse } from '@/components/Collapse';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';

const CELL = 14, STEP = 17, TOP = 18;

/** GET /api/progress/activity: the consistency score, a year of active days and the next milestones. */
export function useActivity(refreshKey: string | number) {
  const [data, setData] = useState<ActivityResponse | null>(() => lastAnswer('/api/progress/activity'));
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { setError(null); api<ActivityResponse>('/api/progress/activity').then(setData).catch((e) => setError(errorMessage(e, 'Could not load your activity.'))); }, []);
  useEffect(load, [load, refreshKey]);
  return { data, error, load };
}

export const useDayColors = () => {
  const t = useTheme();
  return { workout: t.isDark ? t.accent : '#7BB32E', cardio: t.isDark ? '#5E8F2E' : '#33691E', mobility: t.isDark ? '#6E7A71' : '#9AA59C' };
};

/** A year of active days, one square each. */
export const YearMap: React.FC<{ days: CalendarDay[] }> = ({ days }) => {
  const t = useTheme();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [picked, setPicked] = useState<CalendarDay | null>(null);
  const fill = useDayColors();
  return (
    <>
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
      <Text v="small" tone={picked ? undefined : 'muted'} accessibilityLiveRegion="polite">{picked ? dayLine(picked) : 'Tap a day to see what you did.'}</Text>
    </>
  );
};

/** The next round numbers, counted from saved sessions. Closed until asked for. */
export const Milestones: React.FC<{ items: ActivityResponse['milestones'] }> = ({ items }) => (
  <Collapse title="Milestones">
    {items.map((m) => (
      <View key={m.id} accessible style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text v="bodyStrong">{m.label}</Text><Text v="bodyStrong">{milestoneText(m.value, m.unit)}</Text></View>
        <ProgressBar value={milestoneFraction(m)} />
        <Text v="caption" tone="muted">{m.value >= m.next ? '' : `Next: ${milestoneText(m.next, m.unit)}. `}{m.reached !== null && m.reachedOn ? `Reached ${milestoneText(m.reached, m.unit)} on ${dayText(m.reachedOn)}.` : ''}</Text>
      </View>
    ))}
  </Collapse>
);

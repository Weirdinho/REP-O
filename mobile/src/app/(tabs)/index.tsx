import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api } from '@/lib/api';
import { MacroBar, MACRO_COLORS } from '@/components/NutritionCharts';
import { todayLocal } from '@shared/utils/nutritionMath';
import type { NutritionDayLog } from '@shared/types/nutrition';
import { useApp } from '@/state/AppContext';
import { useTheme, fonts } from '@/theme';
import { ActivityBarChart, CompletionRing } from '@/components/Charts';
import { Avatar, Button, Card, EmptyState, Icon, Screen, SectionHeader, Text } from '@/components/ui';
import { calculateWorkoutStreak } from '@shared/utils/fitnessMath';
import { BellButton } from '@/components/notifications/BellButton';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function HomeScreen() {
  const t = useTheme();
  const { user, plans, featuredPlan, sessions, personalRecords, exercises, refreshUserData } = useApp();

  const [food, setFood] = useState<NutritionDayLog | null>(null);
  const nutritionPro = user?.planTier === 'pro';
  useFocusEffect(useCallback(() => {
    if (!nutritionPro) { setFood(null); return; } // Free plan: no nutrition API calls.
    let live = true;
    api<NutritionDayLog>(`/api/nutrition/log?date=${todayLocal()}`).then((r) => { if (live) setFood(r); }).catch(() => {});
    return () => { live = false; };
  }, [nutritionPro]));

  const todayIndex = (new Date().getDay() + 6) % 7;
  const scheduledToday = plans.find((p) => p.scheduledDays.includes(DAYS[todayIndex]));
  const todaysPlan = scheduledToday ?? plans[0] ?? featuredPlan ?? null;
  const streak = calculateWorkoutStreak(sessions);
  const totalMinutes = Math.round(sessions.reduce((a, s) => a + s.durationSec, 0) / 60);
  const weeklyGoalDays = user?.profile.daysPerWeek ?? 4;

  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - todayIndex);
  const weeklyData = DAYS.map((label, idx) => {
    const mins = Math.round(
      sessions
        .filter((s) => {
          const d = new Date(s.completedAt);
          return d >= weekStart && (d.getDay() === 0 ? 6 : d.getDay() - 1) === idx;
        })
        .reduce((a, s) => a + s.durationSec, 0) / 60,
    );
    return { label, value: mins, highlight: mins > 0 };
  });
  const activeDays = weeklyData.filter((d) => d.value > 0).length;
  const pct = Math.min(100, Math.round((activeDays / Math.max(1, weeklyGoalDays)) * 100));

  const targets = new Set(user?.profile.targetMuscles ?? []);
  const recommended = exercises
    .filter((ex) => !(user?.profile.location === 'Home' && ex.location === 'Gym') && (targets.size === 0 || targets.has(ex.muscleGroup)))
    .slice(0, 4);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const isNext = !!todaysPlan && !scheduledToday;
  const locLabel = user?.profile.location === 'Both' ? 'gym & home' : (user?.profile.location ?? 'Gym').toLowerCase();

  return (
    <Screen onRefresh={refreshUserData}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={user?.name ?? 'Athlete'} size={48} />
        <View style={{ flex: 1 }}>
          <Text v="small" tone="muted">{greeting} · {user?.profile.goal ?? 'Training'}</Text>
          <Text v="title" numberOfLines={1}>{user?.name ?? 'Athlete'}</Text>
        </View>
        <Button title="Ask AI" icon="sparkles" variant="secondary" small onPress={() => router.push('/coach')} />
        <BellButton />
      </View>

      {/* Today's workout */}
      <View style={{ backgroundColor: '#151917', borderRadius: 16, padding: 20, gap: 14, borderWidth: 1, borderColor: t.border }}>
        <Text v="caption" style={{ color: '#B7F36B' }}>
          {todaysPlan ? (isNext ? 'Next Up in Your Plan' : "Today's Scheduled Workout") : 'Get started'}
        </Text>
        <Text v="display" style={{ color: '#F4F6F2', fontSize: 26, lineHeight: 30 }}>
          {todaysPlan ? todaysPlan.title : 'Create Your First Training Plan'}
        </Text>
        {todaysPlan ? (
          <Text v="small" style={{ color: '#C8CFC9' }}>
            {todaysPlan.split} · {todaysPlan.durationMin} min · {todaysPlan.exercises.length} exercises ·{' '}
            {Array.from(new Set(todaysPlan.exercises.flatMap((e) => e.targetMuscles))).slice(0, 3).join(', ')}
          </Text>
        ) : (
          <Text v="small" style={{ color: '#929B94' }}>Build a tailored gym or home split in the Workout Planner to get started.</Text>
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {todaysPlan ? (
            <>
              <Button title="Start Workout" icon="play" onPress={() => router.push(`/workout/${todaysPlan.id}`)} style={{ flex: 1 }} />
              <Button title="View Routine" variant="secondary" onPress={() => router.navigate('/plans')} />
            </>
          ) : (
            <Button title="Open Workout Planner" icon="arrow-forward" onPress={() => router.navigate('/plans')} style={{ flex: 1 }} />
          )}
        </View>
      </View>

      {/* Today's nutrition (hidden until goals exist) */}
      {!nutritionPro ? (
        <Card onPress={() => router.push('/subscription')} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Icon name="lock-closed-outline" size={18} color={t.muted} />
              <View style={{ flex: 1 }}>
                <Text v="small" tone="muted">Today's nutrition</Text>
                <Text v="small" tone="soft">Track calories and macros with Pro</Text>
              </View>
            </View>
            <Icon name="chevron-forward" size={18} color={t.muted} />
          </View>
        </Card>
      ) : food?.goals ? (
        <Card onPress={() => router.navigate('/nutrition')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View>
              <Text v="small" tone="muted">Today's nutrition</Text>
              <Text v="heading">
                {Math.abs(Math.round(food.goals.calorieTarget - food.totals.kcal)).toLocaleString()} kcal {food.totals.kcal > food.goals.calorieTarget ? 'over' : 'left'}
              </Text>
            </View>
            <Icon name="chevron-forward" size={18} color={t.muted} />
          </View>
          <MacroBar label="Protein" value={food.totals.proteinG} target={food.goals.proteinG} color={MACRO_COLORS.protein} />
        </Card>
      ) : null}

      {/* Weekly target */}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text v="small" tone="muted">Weekly Target</Text>
            <Text v="heading">{activeDays} of {weeklyGoalDays} sessions</Text>
          </View>
          <CompletionRing percent={pct} />
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {DAYS.map((day, idx) => {
            const done = weeklyData[idx].value > 0;
            const scheduled = !!todaysPlan?.scheduledDays.includes(day);
            return (
              <View
                key={day}
                style={{
                  flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 12,
                  backgroundColor: done ? t.accent : t.surfaceAlt,
                  borderWidth: scheduled && !done ? 1 : 0, borderColor: t.accent,
                }}
              >
                <Text v="caption" style={{ color: done ? t.onAccent : t.text }}>{day.slice(0, 1)}</Text>
                <Text v="caption" style={{ color: done ? t.onAccent : t.muted, fontFamily: fonts.mono, fontSize: 10 }}>
                  {done ? '✓' : scheduled ? '•' : '–'}
                </Text>
              </View>
            );
          })}
        </View>
      </Card>

      {/* Metrics */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {([
          ['Streak', `${streak}d`, 'flame'],
          ['Workouts', String(sessions.length), 'trophy'],
          ['Minutes', String(totalMinutes), 'time'],
        ] as const).map(([label, value, icon]) => (
          <Card key={label} style={{ flex: 1, padding: 12, gap: 4 }}>
            <Icon name={icon} size={18} color={t.accentText} />
            <Text v="title" style={{ fontFamily: fonts.mono, fontSize: 20 }}>{value}</Text>
            <Text v="small" tone="muted">{label}</Text>
          </Card>
        ))}
      </View>

      <Card>
        <SectionHeader title="Weekly Training Minutes" action={{ label: 'Full Progress', onPress: () => router.push('/progress') }} />
        <Text v="small" tone="muted">Session duration logged per day</Text>
        <ActivityBarChart data={weeklyData} />
      </Card>

      {/* Quick actions */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1 }} onPress={() => router.push('/progress')}>
          <Icon name="stats-chart" color={t.accentText} />
          <Text v="bodyStrong">Progress</Text>
        </Card>
        <Card style={{ flex: 1 }} onPress={() => router.push('/coach')}>
          <Icon name="sparkles" color={t.accentText} />
          <Text v="bodyStrong">AI Coach</Text>
        </Card>
        <Card style={{ flex: 1 }} onPress={() => router.navigate('/library')}>
          <Icon name="barbell" color={t.accentText} />
          <Text v="bodyStrong">Library</Text>
        </Card>
      </View>

      <Card onPress={() => router.push('/community')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="trophy-outline" size={22} color={t.accentText} />
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">Community</Text>
            <Text v="small" tone="muted">Challenges, badges and leaderboard</Text>
          </View>
          <Icon name="chevron-forward" size={18} color={t.muted} />
        </View>
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text v="heading">Recent Personal Records</Text>
          <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>Est. 1RM</Text>
        </View>
        {personalRecords.length === 0 ? (
          <Text v="small" tone="muted">Complete a logged session with weights to record your first personal record.</Text>
        ) : (
          personalRecords.slice(0, 4).map((pr) => (
            <Pressable
              key={pr.exerciseId}
              onPress={() => router.push(`/exercise/${pr.exerciseId}`)}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}
            >
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text v="bodyStrong" numberOfLines={1}>{pr.exerciseName}</Text>
                <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{pr.weightKg} kg × {pr.reps} reps</Text>
              </View>
              <Text v="bodyStrong" tone="accent" style={{ fontFamily: fonts.mono }}>{pr.estimated1RM} kg</Text>
            </Pressable>
          ))
        )}
      </Card>

      <View style={{ gap: 10 }}>
        <SectionHeader title="Recent Sessions" />
        {sessions.length === 0 ? (
          <EmptyState icon="barbell-outline" title="No sessions yet" body="Finish your first workout and it will show up here." />
        ) : (
          sessions.slice(0, 3).map((s) => (
            <Card key={s.id} style={{ gap: 2 }}>
              <Text v="bodyStrong" numberOfLines={1}>{s.title}</Text>
              <Text v="small" tone="muted">
                {new Date(s.completedAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} ·{' '}
                {Math.round(s.durationSec / 60)} min · {s.totalSets} sets · {s.totalVolumeKg.toLocaleString()} kg
              </Text>
            </Card>
          ))
        )}
      </View>

      <View style={{ gap: 10 }}>
        <SectionHeader title="Recommended Form Drills" action={{ label: 'Browse Library', onPress: () => router.navigate('/library') }} />
        <Text v="small" tone="muted">Matched to your {locLabel} setup & focus muscles</Text>
        {recommended.map((ex) => (
          <Card key={ex.id} onPress={() => router.push(`/exercise/${ex.id}`)} style={{ gap: 4 }}>
            <Text v="small" tone="muted">{ex.muscleGroup} · {ex.difficulty}</Text>
            <Text v="heading">{ex.name}</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text v="small" tone="muted" style={{ fontFamily: fonts.mono }}>{ex.recommendedSets} × {ex.recommendedReps}</Text>
              <Text v="caption" tone="accent">View Demo →</Text>
            </View>
          </Card>
        ))}
      </View>
    </Screen>
  );
}

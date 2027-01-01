import { Tabs } from 'expo-router';
import { Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, useTheme } from '@/theme';

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
  index: ['home-outline', 'home'],
  plans: ['calendar-outline', 'calendar'],
  progress: ['stats-chart-outline', 'stats-chart'],
  nutrition: ['nutrition-outline', 'nutrition'],
  profile: ['menu-outline', 'menu'],
};

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      backBehavior="history"
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: t.accentText,
        tabBarInactiveTintColor: t.muted,
        tabBarLabelStyle: { fontFamily: fonts.bodySemi, fontSize: 11 },
        tabBarStyle: {
          backgroundColor: t.surface,
          borderTopColor: t.border,
          height: 56 + insets.bottom,
          paddingBottom: Platform.OS === 'ios' ? insets.bottom : Math.max(insets.bottom, 6),
          paddingTop: 6,
        },
        tabBarIcon: ({ focused, color, size }) => {
          const [off, on] = ICONS[route.name] ?? ICONS.index;
          const tint = focused ? (t.isDark ? t.accent : t.text) : (color as string);
          return <Ionicons name={focused ? on : off} size={size} color={tint} />;
        },
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="plans" options={{ title: 'Workouts' }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
      <Tabs.Screen name="nutrition" options={{ title: 'Nutrition' }} />
      {/* Exercises (library and videos) opens from Workouts and More and keeps the tab bar. The five tabs are the same as on the website. */}
      <Tabs.Screen name="library" options={{ title: 'Exercises', href: null }} />
      <Tabs.Screen name="explore" options={{ title: 'Videos', href: null }} />
      <Tabs.Screen name="profile" options={{ title: 'More', tabBarAccessibilityLabel: 'More: exercises, coach, community and settings' }} />
    </Tabs>
  );
}

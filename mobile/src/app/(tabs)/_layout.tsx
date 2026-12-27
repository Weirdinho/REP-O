import { Tabs } from 'expo-router';
import { Platform, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts, useTheme } from '@/theme';
import { useApp } from '@/state/AppContext';

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
  index: ['home-outline', 'home'],
  plans: ['calendar-outline', 'calendar'],
  nutrition: ['nutrition-outline', 'nutrition'],
  library: ['barbell-outline', 'barbell'],
  explore: ['play-circle-outline', 'play-circle'],
  profile: ['menu-outline', 'menu'],
};

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useApp();
  const proLocked = user?.planTier !== 'pro';
  return (
    <Tabs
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
          const icon = <Ionicons name={focused ? on : off} size={size} color={tint} />;
          if (route.name !== 'nutrition' || !proLocked) return icon;
          return (
            <View>
              {icon}
              <View style={{ position: 'absolute', top: -3, right: -8, width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}>
                <Ionicons name="lock-closed" size={8} color={t.muted} />
              </View>
            </View>
          );
        },
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="plans" options={{ title: 'Workouts' }} />
      <Tabs.Screen name="nutrition" options={{ title: 'Nutrition' }} />
      <Tabs.Screen name="library" options={{ title: 'Exercises' }} />
      {/* Explore stays reachable (More list, deep links) but no longer crowds the tab bar. */}
      <Tabs.Screen name="explore" options={{ title: 'Explore', href: null }} />
      <Tabs.Screen name="profile" options={{ title: 'More', tabBarAccessibilityLabel: 'More: profile, progress, settings and other features' }} />
    </Tabs>
  );
}

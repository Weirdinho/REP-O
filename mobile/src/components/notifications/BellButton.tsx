import React from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { fonts, radius, useTheme } from '@/theme';
import { tap } from '@/components/ui';
import { useNotifications } from '@/lib/notifications';

/** Bell with an unread badge for the Home header. Also keeps the unread count polling alive while Home is mounted. */
export const BellButton: React.FC = () => {
  const t = useTheme();
  const { unreadCount } = useNotifications();
  const label = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';
  return (
    <Pressable
      onPress={() => { tap(); router.push('/notifications'); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.7 : 1 })}
    >
      <Ionicons name={unreadCount > 0 ? 'notifications' : 'notifications-outline'} size={21} color={t.text} />
      {unreadCount > 0 ? (
        <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: radius.pill, paddingHorizontal: 4, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: t.bg }}>
          <RNText style={{ color: t.onAccent, fontFamily: fonts.bodyBold, fontSize: 10 }}>{unreadCount > 99 ? '99+' : unreadCount}</RNText>
        </View>
      ) : null}
    </Pressable>
  );
};

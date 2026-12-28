import { Stack } from 'expo-router';
import { ForceDarkContext, darkPalette } from '@/theme';

export const unstable_settings = { anchor: 'welcome' };

export default function AuthLayout() {
  return (
    <ForceDarkContext.Provider value>
      <Stack screenOptions={{ headerShown: false, animation: 'fade_from_bottom', contentStyle: { backgroundColor: darkPalette.bg } }} />
    </ForceDarkContext.Provider>
  );
}

import { Stack } from 'expo-router';
import { ForceDarkContext, darkPalette } from '@/theme';

export const unstable_settings = { anchor: 'welcome' };

/** Opening a form uses the platform's own push animation; swapping Sign in <-> Create account cross-fades in place. */
const form = ({ route }: { route: { params?: object } }) => ({
  animation: (route.params as { swap?: string } | undefined)?.swap ? ('fade' as const) : ('default' as const),
});

export default function AuthLayout() {
  return (
    <ForceDarkContext.Provider value>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: darkPalette.bg } }}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="login" options={form} />
        <Stack.Screen name="signup" options={form} />
        <Stack.Screen name="forgot" />
      </Stack>
    </ForceDarkContext.Provider>
  );
}

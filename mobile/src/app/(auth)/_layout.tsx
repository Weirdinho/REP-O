import { Stack } from 'expo-router';
import { ForceDarkContext, darkPalette } from '@/theme';

export const unstable_settings = { anchor: 'login' };

/** Sign in is the root of the signed-out app. Create account cross-fades over it; the rest use the platform's own push animation. */
const form = ({ route }: { route: { params?: object } }) => ({
  animation: (route.params as { swap?: string } | undefined)?.swap ? ('fade' as const) : ('default' as const),
});

export default function AuthLayout() {
  return (
    <ForceDarkContext.Provider value>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: darkPalette.bg } }}>
        <Stack.Screen name="login" options={form} />
        <Stack.Screen name="signup" options={form} />
        <Stack.Screen name="forgot" />
      </Stack>
    </ForceDarkContext.Provider>
  );
}

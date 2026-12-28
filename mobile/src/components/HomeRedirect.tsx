import { Redirect } from 'expo-router';
import { useApp } from '@/state/AppContext';

/**
 * Sends someone to the first screen they are allowed to see. "/" is the signed-in home and is locked until onboarding is
 * finished, so redirecting there blindly leaves a new or signed-out person on an empty screen.
 */
export function HomeRedirect() {
  const { user } = useApp();
  return <Redirect href={!user ? '/welcome' : user.profile.onboardingCompleted ? '/' : '/onboarding'} />;
}

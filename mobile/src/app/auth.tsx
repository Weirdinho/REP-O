import { HomeRedirect } from '@/components/HomeRedirect';
// Deep link target for repwise://auth (Google sign-in hand-off). The in-app browser session consumes the result; if the OS
// also opens this route we simply move on. The navigator also lands here for a moment when signing in or out changes which
// screens are available, so this must lead somewhere valid for every sign-in state.
export default function AuthLink() {
  return <HomeRedirect />;
}

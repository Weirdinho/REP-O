import { Redirect } from 'expo-router';
// Deep link target for repwise://auth (Google sign-in hand-off). The in-app browser session
// consumes the result; if the OS also opens this route we simply land on the home screen.
export default function AuthLink() {
  return <Redirect href="/" />;
}

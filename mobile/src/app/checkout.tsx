import { Redirect } from 'expo-router';
// repwise://checkout is handled by the subscription screen's browser session; fall back to it.
export default function CheckoutLink() {
  return <Redirect href="/subscription" />;
}

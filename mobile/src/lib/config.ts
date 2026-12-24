import Constants from 'expo-constants';

/**
 * Address of the REPWISE server. Set EXPO_PUBLIC_API_URL when building (see eas.json); falls back to the
 * value in app.json ("extra.apiUrl"). Never includes a trailing slash.
 */
export const API_URL: string = (
  process.env.EXPO_PUBLIC_API_URL ||
  (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ||
  'https://rep-o.onrender.com'
).replace(/\/+$/, '');

export const APP_SCHEME = 'repwise';

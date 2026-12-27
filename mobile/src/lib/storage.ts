import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const TOKEN_KEY = 'repwise_session_token';

/** The sign-in token lives in the device's secure keychain / keystore, never in plain storage. */
export async function loadToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function saveToken(token: string | null): Promise<void> {
  try {
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // Without secure storage the user simply has to sign in again next launch.
  }
}

/** Non-sensitive preferences (theme, last-seen hints). */
export async function loadPref(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(`repwise_${key}`);
  } catch {
    return null;
  }
}

export async function savePref(key: string, value: string | null): Promise<void> {
  try {
    if (value === null) await AsyncStorage.removeItem(`repwise_${key}`);
    else await AsyncStorage.setItem(`repwise_${key}`, value);
  } catch {
    // ignore
  }
}

/**
 * Keyed JSON-ish blobs for offline data (workout draft, sync queue). Prefixed `repwise_`, never throws on read.
 * `saveRawStrict` DOES throw on a failed write so callers can keep the in-memory copy and avoid clearing anything.
 */
export async function loadRaw(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(`repwise_${key}`);
  } catch {
    return null;
  }
}

export async function saveRawStrict(key: string, value: string): Promise<void> {
  await AsyncStorage.setItem(`repwise_${key}`, value);
}

export async function removeRaw(key: string): Promise<boolean> {
  try {
    await AsyncStorage.removeItem(`repwise_${key}`);
    return true;
  } catch {
    return false;
  }
}

/** After an account is deleted: removes every saved draft, queue and preference on this phone except the theme. */
export async function clearDeviceDataAfterDeletion(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const mine = keys.filter((k) => k.startsWith('repwise_') && k !== 'repwise_theme');
    if (mine.length) await AsyncStorage.multiRemove(mine);
  } catch {
    // device storage unavailable: nothing else to clear
  }
}

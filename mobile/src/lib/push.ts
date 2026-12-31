/**
 * Native push notifications. Registers this phone with the API, shows notifications while the app is open,
 * and opens the right screen when one is tapped. Permission is only ever requested from an explicit action
 * (the settings switch or the prompt after a finished workout), never at launch.
 *
 * Needs an EAS project id in app config (extra.eas.projectId, written by `eas init`) and a development or
 * store build; Expo Go and simulators cannot receive remote push.
 */
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import type { NotificationLink } from '@shared/types/engagement';
import { api } from './api';
import { openNotificationLink } from './notifications';
import { loadPref, savePref } from './storage';

export type PushStatus = 'unsupported' | 'not_configured' | 'undetermined' | 'denied' | 'granted';

const projectId = (): string | undefined => {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
};

let configured = false;
/** Foreground behaviour and the Android channel. Safe to call more than once. */
export function configurePushHandling(): void {
  if (configured) return;
  configured = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async (n) => {
        // The rest timer is already on screen while the app is open; its notification is only for when it is not.
        const show = (n.request.content.data as { kind?: string } | undefined)?.kind !== 'rest';
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: false, shouldSetBadge: false };
      },
    });
    if (Platform.OS === 'android') {
      void Notifications.setNotificationChannelAsync('default', { name: 'REPWISE', importance: Notifications.AndroidImportance.DEFAULT });
    }
  } catch {
    // push is optional; never block the app
  }
}

export async function getPushStatus(): Promise<PushStatus> {
  try {
    if (!Device.isDevice) return 'unsupported';
    if (!projectId()) return 'not_configured';
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? 'granted' : p.canAskAgain === false ? 'denied' : 'undetermined';
  } catch {
    return 'unsupported';
  }
}

async function registerToken(): Promise<boolean> {
  const id = projectId();
  if (!id) return false;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  await api('/api/notifications/devices', { method: 'POST', body: { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' } });
  await savePref('push_token', token);
  return true;
}

/** Asks for permission (if needed) and registers this phone. Call only from a deliberate tap. */
export async function enablePush(): Promise<PushStatus> {
  const before = await getPushStatus();
  if (before === 'unsupported' || before === 'not_configured') return before;
  try {
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain !== false) perm = await Notifications.requestPermissionsAsync();
    if (!perm.granted) return perm.canAskAgain === false ? 'denied' : 'undetermined';
    await registerToken();
    return 'granted';
  } catch {
    return 'undetermined';
  }
}

/** After sign-in: if permission was already given, keep this phone registered to the signed-in account. Never prompts. */
export async function syncPushRegistration(): Promise<void> {
  try {
    if ((await getPushStatus()) === 'granted') await registerToken();
  } catch {
    // retried on the next launch
  }
}

/** Before sign-out: stop this phone receiving the account's notifications. */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await loadPref('push_token');
    if (token) await api('/api/notifications/devices', { method: 'DELETE', body: { token } });
    await savePref('push_token', null);
  } catch {
    // best effort; the server also moves the token to whoever signs in next
  }
}

interface PushData { link?: NotificationLink | null; notificationId?: string }

function openFrom(data: PushData | undefined): void {
  if (!data) return;
  if (data.notificationId) void api(`/api/notifications/${encodeURIComponent(data.notificationId)}/read`, { method: 'POST' }).catch(() => undefined);
  openNotificationLink(data.link ?? { tab: 'notifications' });
}

/** Opens the screen a tapped notification points to, including when the tap launched the app. */
export function listenForPushTaps(): () => void {
  let live = true;
  try {
    void Notifications.getLastNotificationResponseAsync().then(async (r) => {
      if (!live || !r) return;
      const handled = await loadPref('last_push_tap');
      if (handled === r.notification.request.identifier) return;
      await savePref('last_push_tap', r.notification.request.identifier);
      openFrom(r.notification.request.content.data as PushData);
    });
    const sub = Notifications.addNotificationResponseReceivedListener((r) => openFrom(r.notification.request.content.data as PushData));
    return () => { live = false; sub.remove(); };
  } catch {
    return () => undefined;
  }
}

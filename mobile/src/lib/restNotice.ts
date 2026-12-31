/**
 * A local notification for the end of a rest, so it reaches someone whose phone is locked or who switched apps.
 * No server and no push setup needed. Only scheduled when notifications are already allowed; never asks by itself.
 * Android may deliver it a little late: exact alarms need a special permission this app does not request.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { configurePushHandling } from './push';

const ID = 'repwise-rest';
let wanted = 0;

export async function restNoticeStatus(): Promise<'on' | 'ask' | 'off'> {
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted ? 'on' : p.canAskAgain === false ? 'off' : 'ask';
  } catch { return 'off'; }
}
/** Call only from a tap. */
export async function askRestNotice(): Promise<'on' | 'ask' | 'off'> {
  try { await Notifications.requestPermissionsAsync(); } catch { /* reported by the status below */ }
  return restNoticeStatus();
}

/** Replaces any earlier one. Pass null when the rest was skipped, paused or finished. */
export async function scheduleRestNotice(endsAt: number | null, body = ''): Promise<void> {
  if (Platform.OS === 'web') return;
  const mine = ++wanted;
  try {
    await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
    if (endsAt === null || endsAt - Date.now() < 3000 || (await restNoticeStatus()) !== 'on' || mine !== wanted) return;
    configurePushHandling();
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: { title: 'Rest is over', body, sound: 'default', data: { kind: 'rest' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: endsAt, channelId: 'default' },
    });
    // The rest changed while this one was being created: the newer call has already replaced or removed it, unless it ran first.
    if (mine !== wanted) await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
  } catch { /* the on-screen timer still works */ }
}

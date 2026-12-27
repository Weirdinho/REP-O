import { useSyncExternalStore } from 'react';
import { notificationStore, type NotificationState } from './store';

export function useNotifications(): NotificationState {
  return useSyncExternalStore(notificationStore.subscribe, notificationStore.getState, notificationStore.getState);
}
export * from './store';

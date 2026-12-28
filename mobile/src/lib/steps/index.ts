import { Platform } from 'react-native';
import { healthConnect } from './android';
import { healthKit } from './ios';
import type { StepPlatform } from './types';

/** The step source for this device, or null on web and anything else with no health store. */
export function stepPlatform(): StepPlatform | null {
  if (Platform.OS === 'ios') return healthKit;
  if (Platform.OS === 'android') return healthConnect;
  return null;
}
export * from './types';

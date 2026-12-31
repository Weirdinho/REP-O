export type LaunchState = 'guest' | 'new' | 'member';

const GUEST_SCREENS = ['/login', '/signup', '/forgot'];

/** True when `path` is a screen this person can really stand on, i.e. the navigator has finished sorting out where to go. */
export function isLaunchDestination(path: string, state: LaunchState): boolean {
  if (path.startsWith('/legal/')) return true;
  if (state === 'guest') return GUEST_SCREENS.includes(path);
  if (state === 'new') return path === '/onboarding';
  return path !== '/auth' && path !== '/onboarding' && !GUEST_SCREENS.includes(path);
}

import type { User } from '../types/repwise';
import { avatarDataUri, isAvatarId, resolveAvatarId } from '../data/avatars';

/** The athlete's picture as an image source: their chosen gallery avatar, or a default derived from their account. */
export function avatarFor(user: User | null): string {
  const chosen = user?.profile.avatarId;
  if (!isAvatarId(chosen) && user?.profile.avatarUrl) return user.profile.avatarUrl;
  return avatarDataUri(resolveAvatarId(chosen, user?.id ?? ''));
}

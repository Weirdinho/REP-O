import type { User } from '../types/repwise';

/** The athlete's picture, or a neutral initials badge when they have none. */
export function avatarFor(user: User | null): string {
  if (user?.profile.avatarUrl) return user.profile.avatarUrl;
  const initials =
    (user?.name ?? 'A')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || 'A';
  const safe = initials.replace(/[<>&]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#151917"/><text x="48" y="60" font-family="system-ui,sans-serif" font-size="34" font-weight="700" text-anchor="middle" fill="#B7F36B">${safe}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

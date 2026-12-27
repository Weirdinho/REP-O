import React, { useState } from 'react';
import { avatarDataUri, resolveAvatarId } from '../data/avatars';
import { useApp } from '../context/AppContext';

/**
 * A gallery avatar. The artwork is bundled code, so it cannot 404; if rendering ever fails, or the name is all we have,
 * a lime initial badge is shown instead.
 */
export const AvatarBadge: React.FC<{ avatarId?: string | null; seed: string; name?: string; size?: number; className?: string }> = ({ avatarId, seed, name, size = 36, className = '' }) => {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  if (broken) {
    return (
      <span style={style} aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full bg-[#151917] text-xs font-bold uppercase text-[#B7F36B] ${className}`}>
        {((name ?? '').trim()[0] ?? '?').toUpperCase()}
      </span>
    );
  }
  return <img src={avatarDataUri(resolveAvatarId(avatarId, seed))} alt="" width={size} height={size} style={style} draggable={false} onError={() => setBroken(true)} className={`shrink-0 select-none rounded-full object-cover ${className}`} />;
};

/** The signed-in person's own avatar. */
export const MyAvatar: React.FC<{ size?: number; className?: string }> = ({ size = 36, className }) => {
  const { user } = useApp();
  return <AvatarBadge avatarId={user?.profile.avatarId} seed={user?.id ?? ''} name={user?.name} size={size} className={className} />;
};

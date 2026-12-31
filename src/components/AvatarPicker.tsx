import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../utils/api';
import { AVATARS, AVATAR_CATEGORIES, avatarById, avatarDataUri, resolveAvatarId, type AvatarCategory } from '../data/avatars';
import type { User } from '../types/repwise';
import { AvatarBadge } from './AvatarBadge';

/** Choose a profile picture from the built-in gallery. Selecting previews it; "Save picture" stores it on the account. */
export const AvatarPicker: React.FC = () => {
  const { user, setUser, notify } = useApp();
  const current = resolveAvatarId(user?.profile.avatarId, user?.id ?? '');
  const [selected, setSelected] = useState(current);
  const [category, setCategory] = useState<AvatarCategory | 'all'>('all');
  const [saving, setSaving] = useState(false);
  const list = useMemo(() => (category === 'all' ? AVATARS : AVATARS.filter((a) => a.category === category)), [category]);
  const dirty = selected !== current;

  const save = async () => {
    setSaving(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/profile', { method: 'PUT', body: JSON.stringify({ avatarId: selected }) });
      setUser(res.user);
      notify('Profile picture updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update your picture.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: AvatarCategory | 'all'; label: string }> = [{ id: 'all', label: 'All' }, ...AVATAR_CATEGORIES];
  return (
    <section className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-5 sm:p-6 space-y-4" aria-labelledby="avatar-heading">
      <div className="sticky top-[var(--app-header)] z-10 -mx-5 -mt-5 flex items-center gap-4 rounded-t-2xl border-b border-black/8 dark:border-white/8 bg-white/95 dark:bg-[#151917]/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:-mt-6 sm:px-6 lg:top-[var(--sat)]">
        <AvatarBadge avatarId={selected} seed={user?.id ?? ''} name={user?.name} size={72} className="ring-2 ring-[#B7F36B]" />
        <div className="min-w-0 flex-1">
          <h2 id="avatar-heading" className="font-display text-lg font-bold">Profile picture</h2>
          <p className="truncate text-sm text-[#5A635C] dark:text-[#929B94]" aria-live="polite">{avatarById(selected)?.name}{dirty ? ' · not saved yet' : ''}</p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || saving}
          className="min-h-[44px] shrink-0 rounded-xl bg-[#B7F36B] px-4 text-sm font-semibold text-[#0B0D0C] disabled:opacity-40"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>

      <div role="group" aria-label="Avatar category" className="flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={category === t.id}
            onClick={() => setCategory(t.id)}
            className={`min-h-[44px] shrink-0 rounded-full px-4 text-xs font-semibold transition sm:min-h-[36px] ${category === t.id ? 'bg-[#B7F36B] text-[#0B0D0C]' : 'border border-black/12 dark:border-white/12 text-[#5A635C] dark:text-[#C8CFC9]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="radiogroup" aria-label="Choose an avatar" className="grid grid-cols-4 gap-2.5 sm:grid-cols-6 lg:grid-cols-8">
        {list.map((a) => {
          const on = a.id === selected;
          return (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={a.name}
              title={a.name}
              onClick={() => setSelected(a.id)}
              className={`relative aspect-square min-h-[44px] rounded-full p-0.5 transition active:scale-95 ${on ? 'ring-[3px] ring-[#B7F36B] ring-offset-2 ring-offset-white dark:ring-offset-[#151917]' : 'ring-1 ring-black/10 dark:ring-white/10 hover:ring-[#B7F36B]'}`}
            >
              <img src={avatarDataUri(a.id)} alt="" loading="lazy" draggable={false} className="h-full w-full rounded-full object-cover" />
              {on && (
                <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#B7F36B] text-[#0B0D0C]"><Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" /></span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};

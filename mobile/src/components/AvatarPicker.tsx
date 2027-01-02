import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Button, Card, Chip, ChipRow, Icon, Text, tap } from '@/components/ui';
import { AvatarArt } from '@/components/AvatarArt';
import { AVATARS, AVATAR_CATEGORIES, avatarById, resolveAvatarId, type AvatarCategory } from '@shared/data/avatars.ts';
import type { User } from '@shared/types/repwise';

const COLS = 4;

/** Choose a profile picture from the built-in gallery. Selecting previews it; Save stores it on the account. */
export const AvatarPicker: React.FC = () => {
  const t = useTheme();
  const { user, setUser, notify } = useApp();
  const current = resolveAvatarId(user?.profile.avatarId, user?.id ?? '');
  const [selected, setSelected] = useState(current);
  const [category, setCategory] = useState<AvatarCategory | 'all'>('all');
  const [saving, setSaving] = useState(false);
  const [width, setWidth] = useState(0);
  const list = useMemo(() => (category === 'all' ? AVATARS : AVATARS.filter((a) => a.category === category)), [category]);
  const dirty = selected !== current;
  const gap = 10;
  const cell = width > 0 ? Math.floor((width - gap * (COLS - 1)) / COLS) : 64;

  const save = async () => {
    setSaving(true);
    try {
      const res = await api<{ user: User }>('/api/profile', { method: 'PUT', body: { avatarId: selected } });
      setUser(res.user);
      notify('Profile picture updated.', 'success');
    } catch (err) {
      notify(errorMessage(err, 'Could not update your picture.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ borderRadius: 40, borderWidth: 2, borderColor: t.accent, padding: 2 }}><AvatarArt id={selected} size={64} /></View>
        <View style={{ flex: 1 }}>
          <Text v="heading">Profile picture</Text>
          <Text v="small" tone="muted" numberOfLines={1}>{avatarById(selected)?.name}{dirty ? ' · not saved yet' : ''}</Text>
        </View>
        <Button title="Save" small onPress={save} loading={saving} disabled={!dirty || saving} />
      </View>
      <ChipRow>
        {[{ id: 'all', label: 'All' }, ...AVATAR_CATEGORIES].map((c) => (
          <Chip key={c.id} label={c.label} selected={category === c.id} onPress={() => setCategory(c.id as AvatarCategory | 'all')} />
        ))}
      </ChipRow>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap }} accessibilityRole="radiogroup">
        {list.map((a) => {
          const on = a.id === selected;
          return (
            <Pressable
              key={a.id}
              onPress={() => { tap(); setSelected(a.id); }}
              accessibilityRole="radio"
              accessibilityLabel={a.name}
              accessibilityState={{ selected: on }}
              style={({ pressed }) => ({ width: cell, height: cell, borderRadius: cell / 2, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 3 : 1, borderColor: on ? t.accent : t.border, opacity: pressed ? 0.7 : 1 })}
            >
              <AvatarArt id={a.id} size={cell - (on ? 10 : 6)} />
              {on ? (
                <View style={{ position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderCurve: 'continuous', borderRadius: 10, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="checkmark" size={13} color={t.onAccent} />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
};

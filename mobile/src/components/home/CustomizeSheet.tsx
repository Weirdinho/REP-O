import React, { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import { Button, Icon, Sheet, Text, tap } from '@/components/ui';
import { DASHBOARD_WIDGETS, DEFAULT_LAYOUT, moveWidget, toggleWidget, type DashboardLayout } from '@shared/utils/dashboard';

const INFO = Object.fromEntries(DASHBOARD_WIDGETS.map((w) => [w.id, w]));

/** Choose which Home cards to show and in what order. Saved to the account, so phone and web match. */
export const CustomizeSheet: React.FC<{ visible: boolean; layout: DashboardLayout; onClose: () => void; onSaved: (l: DashboardLayout) => void }> = ({ visible, layout, onClose, onSaved }) => {
  const t = useTheme();
  const [draft, setDraft] = useState(layout);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (visible) { setDraft(layout); setError(null); } }, [visible, layout]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved((await api<{ layout: DashboardLayout }>('/api/today/layout', { method: 'PUT', body: draft })).layout);
      onClose();
    } catch (e) { setError(errorMessage(e, 'Could not save. Try again.')); } finally { setBusy(false); }
  };
  const arrow = (dir: -1 | 1, id: (typeof draft.order)[number], off: boolean) => (
    <Pressable disabled={off} onPress={() => { tap(); setDraft((d) => moveWidget(d, id, dir)); }} accessibilityRole="button" accessibilityLabel={`Move ${INFO[id].label} ${dir < 0 ? 'up' : 'down'}`} style={({ pressed }) => ({ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.2 : pressed ? 0.5 : 1 })}>
      <Icon name={dir < 0 ? 'arrow-up' : 'arrow-down'} size={18} color={t.text} />
    </Pressable>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title="Customise Home">
      <Text v="small" tone="muted">Today’s suggestion always stays on top.</Text>
      <View>
        {draft.order.map((id, i) => {
          const on = !draft.hidden.includes(id);
          return (
            <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, borderBottomWidth: i === draft.order.length - 1 ? 0 : 1, borderBottomColor: t.border }}>
              <View style={{ flex: 1, opacity: on ? 1 : 0.55 }}><Text v="bodyStrong">{INFO[id].label}</Text><Text v="caption" tone="muted">{INFO[id].hint}</Text></View>
              {arrow(-1, id, i === 0)}
              {arrow(1, id, i === draft.order.length - 1)}
              <Switch value={on} onValueChange={() => setDraft((d) => toggleWidget(d, id))} accessibilityLabel={`Show ${INFO[id].label}`} trackColor={{ true: '#7FB53A', false: t.surfaceAlt }} thumbColor="#FFFFFF" />
            </View>
          );
        })}
      </View>
      {error ? <Text v="small" tone="danger" accessibilityRole="alert">{error}</Text> : null}
      <Button title={busy ? 'Saving…' : 'Save'} loading={busy} onPress={() => void save()} />
      <Button title="Reset to default" variant="ghost" disabled={busy} onPress={() => setDraft(DEFAULT_LAYOUT)} />
    </Sheet>
  );
};

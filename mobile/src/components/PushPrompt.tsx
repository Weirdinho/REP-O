import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Text } from '@/components/ui';
import { enablePush, getPushStatus } from '@/lib/push';
import { loadPref, savePref } from '@/lib/storage';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';

/**
 * Asks once, right after a finished workout (when the benefit is obvious), whether to allow reminders.
 * Hidden when notifications are already decided, unavailable on this device, or the person said "Not now" before.
 */
export function PushPrompt() {
  const t = useTheme();
  const { notify } = useApp();
  const [show, setShow] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      if ((await loadPref('push_prompt_seen')) === '1') return;
      if ((await getPushStatus()) === 'undetermined' && live) setShow(true);
    })();
    return () => { live = false; };
  }, []);
  if (!show) return null;
  const answer = async (allow: boolean) => {
    setShow(false);
    await savePref('push_prompt_seen', '1');
    if (!allow) return;
    const status = await enablePush();
    notify(status === 'granted' ? 'Reminders are on. You can change this in notification settings.' : 'Notifications stay off. You can turn them on later in settings.', status === 'granted' ? 'success' : 'info');
  };
  return (
    <View style={{ borderCurve: 'continuous', borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, gap: 10 }}>
      <Text v="bodyStrong">Get a reminder on your training days?</Text>
      <Text v="small" tone="muted">At most one a day, none overnight, and you can turn it off any time.</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title="Not now" variant="secondary" small onPress={() => void answer(false)} /></View>
        <View style={{ flex: 1 }}><Button title="Allow" small onPress={() => void answer(true)} /></View>
      </View>
    </View>
  );
}

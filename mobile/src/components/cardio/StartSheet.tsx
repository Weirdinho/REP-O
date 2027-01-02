/** Start flow: pick one of the 12 activities, then how to track it (Timer / GPS / Manual). GPS asks for permission only after the explainer. */
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';
import { CARDIO_ACTIVITIES, type CardioActivity } from '@shared/types/cardio';
import { activityInfo } from '@shared/utils/cardioMath';
import { startActive } from '@shared/utils/cardioClient';
import { gpsProblemMessage, type GpsProblem } from '@shared/utils/cardioForm';
import { radius, useTheme } from '@/theme';
import { Button, Chip, ChipRow, Icon, Sheet, Text, tap, type IconName } from '@/components/ui';
import { saveActiveSession } from './store';

const MethodCard: React.FC<{ icon: IconName; title: string; desc: string; onPress: () => void; disabled?: boolean }> = ({ icon, title, desc, onPress, disabled }) => {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => { tap(); onPress(); }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${desc}`}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => ({ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderCurve: 'continuous', borderRadius: radius.md, borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceAlt, padding: 12, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 })}
    >
      <Icon name={icon} size={22} color={t.accentText} />
      <View style={{ flex: 1 }}>
        <Text v="bodyStrong">{title}</Text>
        <Text v="small" tone="muted">{desc}</Text>
      </View>
      <Icon name="chevron-forward" size={18} color={t.muted} />
    </Pressable>
  );
};

type Step = 'pick' | 'gps';

export const StartSheet: React.FC<{ visible: boolean; onClose: () => void; initialActivity?: CardioActivity }> = ({ visible, onClose, initialActivity }) => {
  const t = useTheme();
  const [activity, setActivity] = useState<CardioActivity | null>(initialActivity ?? null);
  const [step, setStep] = useState<Step>('pick');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<GpsProblem | null>(null);
  const [canOpenSettings, setCanOpenSettings] = useState(false);
  const info = activity ? activityInfo(activity) : null;

  useEffect(() => {
    if (visible) { setStep('pick'); setProblem(null); setBusy(false); }
  }, [visible]);

  const begin = async (method: 'timer' | 'gps') => {
    if (!activity) return;
    await saveActiveSession(startActive(activity, method, Date.now()));
    onClose();
    router.push('/cardio/session');
  };

  const startGps = async () => {
    setBusy(true);
    setProblem(null);
    try {
      // The OS permission dialog appears here, only after the person tapped "Start GPS" on the explainer.
      if (!(await Location.hasServicesEnabledAsync())) {
        setCanOpenSettings(true);
        setProblem('services_off');
        return;
      }
      const res = await Location.requestForegroundPermissionsAsync();
      if (res.status !== 'granted') {
        setCanOpenSettings(!res.canAskAgain);
        setProblem(res.canAskAgain ? 'denied' : 'blocked');
        return;
      }
      await begin('gps');
    } catch {
      setCanOpenSettings(false);
      setProblem('unavailable');
    } finally {
      setBusy(false);
    }
  };

  const msg = problem ? gpsProblemMessage(problem) : null;
  return (
    <Sheet visible={visible} onClose={onClose} title={step === 'gps' ? 'Use your location?' : 'Start a session'}>
      {step === 'pick' ? (
        <>
          <Text v="small" tone="muted">1. Pick an activity. 2. Choose how to track it.</Text>
          <ChipRow wrap>
            {CARDIO_ACTIVITIES.map((a) => (
              <Chip key={a.id} label={a.label} selected={activity === a.id} onPress={() => setActivity(a.id)} />
            ))}
          </ChipRow>
          {activity && info ? (
            <View style={{ gap: 10 }} accessibilityLiveRegion="polite">
              <Text v="heading">How do you want to track {info.label.toLowerCase()}?</Text>
              <MethodCard icon="timer-outline" title="Timer" desc="Time it live. Add the distance at the end if you want." onPress={() => void begin('timer')} />
              {info.gpsCapable ? (
                <MethodCard icon="location-outline" title="GPS" desc="Track distance and pace outdoors while the app is open." onPress={() => { setProblem(null); setStep('gps'); }} />
              ) : null}
              <MethodCard icon="create-outline" title="Manual entry" desc="Log a session you already did, with any past date." onPress={() => { onClose(); router.push({ pathname: '/cardio/manual', params: { activity } }); }} />
              {!info.gpsCapable ? <Text v="small" tone="muted">GPS is offered for outdoor activities only (running, walking, cycling, hiking).</Text> : null}
            </View>
          ) : (
            <Text v="small" tone="muted">Choose an activity to see tracking options.</Text>
          )}
        </>
      ) : (
        <>
          <Text tone="soft">Location access is requested only after you tap Start GPS.</Text>
          {[
            'Your location is used only while this session is running and the app is open. REPWISE does not track you in the background.',
            'Only the total distance and elevation gain are saved. No route or map is stored.',
            'Pausing or finishing stops location tracking.',
            'If you say no, you can still use the timer and enter the distance yourself.',
          ].map((line) => (
            <View key={line} style={{ flexDirection: 'row', gap: 8 }}>
              <Icon name="checkmark" size={16} color={t.accentText} />
              <Text v="small" tone="soft" style={{ flex: 1 }}>{line}</Text>
            </View>
          ))}
          {msg ? (
            <View accessibilityRole="alert" style={{ gap: 8 }}>
              <Text v="small" tone="danger">{msg.text}</Text>
              {canOpenSettings ? <Button title="Open Settings" icon="settings-outline" variant="secondary" onPress={() => { void Linking.openSettings().catch(() => {}); }} /> : null}
              <Button title="Use the timer instead" variant="secondary" onPress={() => void begin('timer')} />
            </View>
          ) : null}
          <Button title={problem === 'denied' ? 'Try again' : 'Start GPS'} icon="location" loading={busy} onPress={() => void startGps()} />
          <Button title="Not now" variant="ghost" onPress={() => setStep('pick')} />
        </>
      )}
    </Sheet>
  );
};

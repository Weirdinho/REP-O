import { height, lUnit, wUnit, wt } from '@shared/utils/units';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation, Platform, Pressable, Text as RNText, UIManager, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';
import { fonts, useTheme } from '@/theme';
import { AvatarPicker } from '@/components/AvatarPicker';
import { Avatar, Badge, Button, Card, ConfirmSheet, Chip, ChipRow, Field, Header, Icon, Screen, Segmented, Text, success, tap } from '@/components/ui';
import {
  EQUIPMENT_OPTIONS, EXPERIENCE_LEVELS, FIELD_LABELS, GOALS, LOCATION_OPTIONS, changedKeys, draftFromUser, fieldFromServerMessage,
  toPayload, validateDraft, type DraftErrors, type DraftKey, type ProfileDraft,
} from '@shared/utils/profileForm';
import type { FitnessExperience, FitnessGoal, User, WorkoutLocation } from '@shared/types/repwise';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) UIManager.setLayoutAnimationEnabledExperimental(true);

/** One labelled value that turns into its editor in place. */
const Row: React.FC<{
  label: string; editing: boolean; modified?: boolean; saved?: boolean; error?: string | null; hint?: string;
  view: React.ReactNode; children?: React.ReactNode;
}> = ({ label, editing, modified, saved, error, hint, view, children }) => {
  const t = useTheme();
  return (
    <View
      style={{
        gap: 6, paddingVertical: 10, paddingHorizontal: 12, borderCurve: 'continuous', borderRadius: 14, borderLeftWidth: 3,
        borderLeftColor: editing && modified ? t.accent : 'transparent',
        backgroundColor: saved ? 'rgba(183,243,107,0.25)' : editing && modified ? (t.isDark ? 'rgba(183,243,107,0.08)' : 'rgba(183,243,107,0.18)') : 'transparent',
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text v="label" tone="muted">{label}</Text>
        {editing && modified ? <Text v="caption" tone="accent">Edited</Text> : null}
      </View>
      {editing ? children : typeof view === 'string' ? <Text v="bodyStrong">{view}</Text> : view}
      {editing && error ? (
        <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }} accessibilityLiveRegion="polite">
          <Icon name="alert-circle-outline" size={14} color={t.danger} />
          <Text v="caption" style={{ color: t.danger, flex: 1 }}>{error}</Text>
        </View>
      ) : editing && hint ? <Text v="caption" tone="muted">{hint}</Text> : null}
    </View>
  );
};

export default function AccountScreen() {
  const t = useTheme();
  // Typed loosely on purpose: the 'beforeRemove' event comes from React Navigation underneath Expo Router.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation() as any;
  const { user, setUser, notify } = useApp();
  const original = useMemo(() => draftFromUser(user), [user]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft>(original);
  const [touched, setTouched] = useState<Set<DraftKey>>(new Set());
  const [serverError, setServerError] = useState<{ message: string; field: DraftKey | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [savedKeys, setSavedKeys] = useState<DraftKey[]>([]);
  const [showAvatar, setShowAvatar] = useState(false);
  const [discard, setDiscard] = useState<null | { then: () => void }>(null);
  const [verifying, setVerifying] = useState(false);
  const savingRef = useRef(false);
  const allowLeave = useRef(false);
  const reduceMotion = useRef(false);
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then((v) => { reduceMotion.current = v; }).catch(() => {}); }, []);
  const animate = () => { if (!reduceMotion.current) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut); };

  const changed = useMemo(() => changedKeys(original, draft), [original, draft]);
  const dirty = editing && changed.length > 0;
  const errors: DraftErrors = useMemo(() => validateDraft(draft), [draft]);
  const shownError = (k: DraftKey): string | undefined => (touched.has(k) ? errors[k] : undefined) ?? (serverError?.field === k ? serverError.message : undefined);

  // Leaving (header back, swipe, hardware back) with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    return navigation.addListener('beforeRemove', (e: { preventDefault: () => void; data: { action: unknown } }) => {
      if (allowLeave.current) return;
      e.preventDefault();
      setDiscard({ then: () => { allowLeave.current = true; navigation.dispatch(e.data.action); } });
    });
  }, [dirty, navigation]);

  const beginEdit = () => {
    tap();
    animate();
    setDraft(original);
    setTouched(new Set());
    setServerError(null);
    setJustSaved(false);
    setSavedKeys([]);
    setEditing(true);
  };
  const endEdit = useCallback(() => {
    animate();
    setEditing(false);
    setShowAvatar(false);
    setServerError(null);
  }, []);

  const set = <K extends DraftKey>(key: K, value: ProfileDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setTouched((s) => new Set(s).add(key));
    if (serverError && (serverError.field === key || !serverError.field)) setServerError(null);
  };
  const blur = (k: DraftKey) => setTouched((s) => new Set(s).add(k));

  const cancel = () => {
    if (dirty) setDiscard({ then: () => { setDraft(original); endEdit(); } });
    else endEdit();
  };

  const save = async () => {
    if (savingRef.current || !dirty) return;
    const problems = validateDraft(draft);
    if (Object.keys(problems).length) {
      setTouched(new Set(Object.keys(problems) as DraftKey[]));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setServerError(null);
    try {
      const keys = changedKeys(original, draft);
      const res = await api<{ user: User }>('/api/profile', { method: 'PUT', body: toPayload(original, draft) });
      setUser(res.user);
      success();
      setSavedKeys(keys);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2500);
      setTimeout(() => setSavedKeys([]), 1800);
      notify('Profile updated.', 'success');
      endEdit();
    } catch (err) {
      const message = errorMessage(err, 'Could not save your changes.');
      setServerError({ message, field: fieldFromServerMessage(message) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const verifyEmail = async () => {
    setVerifying(true);
    try {
      const res = await api<{ user: User; sent?: boolean }>('/api/auth/verify-email', { method: 'POST' });
      setUser(res.user);
      notify(res.sent ? `Verification link sent to ${res.user.email}.` : 'Email verified.', 'success');
    } catch (err) {
      notify(errorMessage(err, 'Verification failed.'), 'error');
    } finally {
      setVerifying(false);
    }
  };

  const p = user?.profile;
  const isPro = user?.planTier === 'pro';
  const memberSince = user?.createdAt ? new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null;
  const mod = (k: DraftKey) => changed.includes(k);
  const sv = (k: DraftKey) => savedKeys.includes(k);
  const dash = <Text v="bodyStrong" tone="muted">Not set</Text>;
  const num = (k: DraftKey, extra: Partial<React.ComponentProps<typeof Field>> = {}) => ({
    value: draft[k] as string,
    onChangeText: (v: string) => set(k, v as never),
    onBlur: () => blur(k),
    error: shownError(k) ?? null,
    keyboardType: 'decimal-pad' as const,
    accessibilityLabel: FIELD_LABELS[k],
    ...extra,
  });

  const goBack = () => router.back();

  const footer = editing ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg }}>
      <View style={{ flex: 1 }}>
        <Text v="caption" tone="muted" accessibilityLiveRegion="polite">
          {saving ? 'Saving…' : dirty ? `${changed.length} unsaved ${changed.length === 1 ? 'change' : 'changes'}` : 'No changes yet'}
        </Text>
      </View>
      <Button title="Cancel" variant="secondary" onPress={cancel} disabled={saving} />
      <Button title="Save changes" onPress={save} loading={saving} disabled={!dirty} icon="checkmark" />
    </View>
  ) : null;

  return (
    <Screen keyboard edges={['top', 'bottom']} footer={footer}>
      <Header title="Account" subtitle={editing ? 'Editing profile' : undefined} onBack={goBack} />

      {!user?.emailVerified && (
        <Card style={{ borderColor: '#F59E0B' }}>
          <Text v="small" tone="soft">Your email address has not been verified yet.</Text>
          <Button small title="Verify Email Now" onPress={verifyEmail} loading={verifying} />
        </Card>
      )}

      {/* Identity */}
      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View>
            <Avatar name={user?.name ?? ''} avatarId={p?.avatarId} seed={user?.id ?? ''} size={76} />
            {editing && (
              <Pressable
                onPress={() => { tap(); animate(); setShowAvatar((v) => !v); }}
                accessibilityRole="button"
                accessibilityLabel="Change profile picture"
                accessibilityState={{ expanded: showAvatar }}
                hitSlop={8}
                style={{ position: 'absolute', right: -4, bottom: -4, width: 34, height: 34, borderCurve: 'continuous', borderRadius: 17, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: t.surface }}
              >
                <Icon name="camera" size={16} color={t.onAccent} />
              </Pressable>
            )}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            {editing ? (
              <Field
                label={FIELD_LABELS.name}
                value={draft.name}
                onChangeText={(v) => set('name', v)}
                onBlur={() => blur('name')}
                error={shownError('name') ?? null}
                autoCapitalize="words"
                maxLength={80}
                accessibilityLabel="Display name"
              />
            ) : (
              <Text v="title" numberOfLines={1} style={sv('name') ? { backgroundColor: 'rgba(183,243,107,0.25)' } : undefined}>{user?.name}</Text>
            )}
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="lock-closed-outline" size={14} color={t.muted} />
            <Text v="small" tone="muted" style={{ flex: 1 }} numberOfLines={1}>{user?.email}</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Badge label={user?.emailVerified ? 'Verified' : 'Unverified'} tone={user?.emailVerified ? 'accent' : 'muted'} />
            <Badge label={isPro ? 'REPWISE Pro' : 'Free plan'} tone={isPro ? 'accent' : 'muted'} />
            {memberSince ? <Text v="caption" tone="muted">Member since {memberSince}</Text> : null}
          </View>
        </View>
        {!editing && (
          <Button title="Edit profile" icon="pencil" onPress={beginEdit} />
        )}
        {editing && <Text v="caption" tone="muted">Your email and plan can't be changed here.</Text>}
      </Card>

      {justSaved && !editing && (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 12, borderCurve: 'continuous', borderRadius: 14, backgroundColor: 'rgba(183,243,107,0.2)', borderWidth: 1, borderColor: 'rgba(183,243,107,0.5)' }}>
          <Icon name="checkmark-circle" size={18} color={t.accentText} />
          <Text v="small">Changes saved.</Text>
        </View>
      )}

      {editing && showAvatar && (
        <View style={{ gap: 6 }}>
          <Text v="caption" tone="muted">Picture changes are saved on their own with the Save button in the picker.</Text>
          <AvatarPicker />
        </View>
      )}

      {serverError && (
        <Card style={{ borderColor: t.danger }}>
          <Text v="small" style={{ color: t.danger }}>
            <Text v="small" style={{ color: t.danger, fontFamily: fonts.bodyBold }}>Couldn't save. </Text>
            {serverError.message} Your changes are still here, so you can fix this and try again.
          </Text>
        </Card>
      )}

      <Card style={{ gap: 4 }}>
        <Text v="heading" style={{ paddingHorizontal: 12, paddingBottom: 4 }}>Training</Text>
        <Row label={FIELD_LABELS.goal} editing={editing} modified={mod('goal')} saved={sv('goal')} view={<View style={{ alignSelf: 'flex-start' }}><Badge label={p?.goal ?? ''} /></View>}>
          <ChipRow wrap>{GOALS.map((g) => <Chip key={g} label={g} selected={draft.goal === g} onPress={() => set('goal', g as FitnessGoal)} />)}</ChipRow>
        </Row>
        <Row label={FIELD_LABELS.experience} editing={editing} modified={mod('experience')} saved={sv('experience')} view={p?.experience}>
          <Segmented options={EXPERIENCE_LEVELS.map((e) => ({ value: e, label: e }))} value={draft.experience} onChange={(v) => set('experience', v as FitnessExperience)} />
        </Row>
        <Row label={FIELD_LABELS.location} editing={editing} modified={mod('location')} saved={sv('location')} view={LOCATION_OPTIONS.find((o) => o.value === p?.location)?.label}>
          <Segmented options={LOCATION_OPTIONS} value={draft.location} onChange={(v) => set('location', v as WorkoutLocation)} />
        </Row>
        <Row label={FIELD_LABELS.daysPerWeek} editing={editing} modified={mod('daysPerWeek')} saved={sv('daysPerWeek')} error={shownError('daysPerWeek')} view={`${p?.daysPerWeek} days a week`}>
          <Field {...num('daysPerWeek', { keyboardType: 'number-pad', error: null })} />
        </Row>
        <Row label={FIELD_LABELS.sessionDurationMin} editing={editing} modified={mod('sessionDurationMin')} saved={sv('sessionDurationMin')} error={shownError('sessionDurationMin')} view={`${p?.sessionDurationMin} min`}>
          <Field {...num('sessionDurationMin', { keyboardType: 'number-pad', error: null })} />
        </Row>
        <Row
          label={FIELD_LABELS.availableEquipment} editing={editing} modified={mod('availableEquipment')} saved={sv('availableEquipment')}
          view={p?.availableEquipment?.length ? <ChipRow wrap>{p.availableEquipment.map((e) => <Chip key={e} label={e} />)}</ChipRow> : dash}
        >
          <ChipRow wrap>
            {[...EQUIPMENT_OPTIONS, ...draft.availableEquipment.filter((e) => !EQUIPMENT_OPTIONS.includes(e))].map((e) => (
              <Chip key={e} label={e} selected={draft.availableEquipment.includes(e)} onPress={() => set('availableEquipment', draft.availableEquipment.includes(e) ? draft.availableEquipment.filter((x) => x !== e) : [...draft.availableEquipment, e])} />
            ))}
          </ChipRow>
        </Row>
      </Card>

      <Card style={{ gap: 4 }}>
        <Text v="heading" style={{ paddingHorizontal: 12, paddingBottom: 4 }}>Body</Text>
        <Row label={FIELD_LABELS.age} editing={editing} modified={mod('age')} saved={sv('age')} error={shownError('age')} view={p?.age ? `${p.age} years` : dash}>
          <Field {...num('age', { keyboardType: 'number-pad', error: null })} />
        </Row>
        <Row label={FIELD_LABELS.heightCm} editing={editing} modified={mod('heightCm')} saved={sv('heightCm')} error={shownError('heightCm')} view={p?.heightCm ? height(p.heightCm) : dash}>
          <Field {...num('heightCm', { error: null, keyboardType: lUnit() === 'in' ? 'default' : 'decimal-pad', right: <RNText style={{ color: t.muted, fontFamily: fonts.body }}>{lUnit() === 'in' ? 'ft, in' : 'cm'}</RNText> })} />
        </Row>
        <Row label={FIELD_LABELS.weightKg} editing={editing} modified={mod('weightKg')} saved={sv('weightKg')} error={shownError('weightKg')} view={p?.weightKg ? wt(p.weightKg) : dash}>
          <Field {...num('weightKg', { error: null, right: <RNText style={{ color: t.muted, fontFamily: fonts.body }}>{wUnit()}</RNText> })} />
        </Row>
        <Row label={FIELD_LABELS.targetWeightKg} editing={editing} modified={mod('targetWeightKg')} saved={sv('targetWeightKg')} error={shownError('targetWeightKg')} hint="Optional. Used for goal progress. Clear it to remove." view={p?.targetWeightKg ? wt(p.targetWeightKg) : dash}>
          <Field {...num('targetWeightKg', { error: null, placeholder: 'Optional', right: <RNText style={{ color: t.muted, fontFamily: fonts.body }}>{wUnit()}</RNText> })} />
        </Row>
      </Card>

      <Card style={{ gap: 4 }}>
        <Text v="heading" style={{ paddingHorizontal: 12, paddingBottom: 4 }}>Notes</Text>
        <Row label="Limitations / notes" editing={editing} modified={mod('limitations')} saved={sv('limitations')} error={shownError('limitations')} hint={`${draft.limitations.length}/1000`} view={p?.limitations?.trim() ? <Text v="small">{p.limitations}</Text> : <Text v="small" tone="muted">None noted</Text>}>
          <Field
            value={draft.limitations}
            onChangeText={(v) => set('limitations', v)}
            onBlur={() => blur('limitations')}
            multiline
            numberOfLines={3}
            style={{ minHeight: 90 }}
            placeholder="Injuries, medical notes or anything your plan should respect"
            accessibilityLabel="Limitations and notes"
          />
        </Row>
      </Card>

      <ConfirmSheet
        visible={!!discard}
        title="Discard your changes?"
        body={`You have ${changed.length} unsaved ${changed.length === 1 ? 'change' : 'changes'}. They will be lost.`}
        confirmLabel="Discard changes"
        destructive
        onConfirm={() => { const d = discard; setDiscard(null); d?.then(); }}
        onClose={() => setDiscard(null)}
      />
    </Screen>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/state/AppContext';
import { api, errorMessage } from '@/lib/api';
import { radius, useTheme } from '@/theme';
import { Badge, Button, Card, Chip, ChipRow, ErrorBanner, Field, Header, Loading, Screen, Segmented, Text, success, tap } from '@/components/ui';
import { mealStore } from '@/components/nutrition/mealStore';
import { addTags } from '@shared/utils/mealClient.ts';
import { ALLERGENS, DIET_OPTIONS } from '@shared/types/meals';
import type { Allergen, DietTag, MealPreferences } from '@shared/types/meals';
import { openPro } from '@/lib/pro';

const toggle = <T extends string>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export default function MealPreferencesScreen() {
  const { user, notify } = useApp();
  const isPro = user?.planTier === 'pro';
  const [prefs, setPrefs] = useState<MealPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dislikeDraft, setDislikeDraft] = useState('');
  const [pantryDraft, setPantryDraft] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await api<{ preferences: MealPreferences }>('/api/meals/preferences');
      setPrefs(r.preferences);
    } catch (e) {
      setError(errorMessage(e, 'Could not load your preferences.'));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!prefs) return;
    // Anything typed but not yet added still counts.
    const body: MealPreferences = {
      ...prefs,
      dislikes: addTags(prefs.dislikes, dislikeDraft, 30),
      pantry: addTags(prefs.pantry, pantryDraft, 40),
    };
    setBusy(true);
    try {
      await api<{ preferences: MealPreferences }>('/api/meals/preferences', { method: 'PUT', body });
      mealStore.bumpPrefs();
      success();
      notify('Meal preferences saved', 'success');
      router.back();
    } catch (e) {
      notify(errorMessage(e, 'Could not save your preferences.'), 'error');
      setBusy(false);
    }
  };

  return (
    <Screen
      keyboard
      edges={['top', 'bottom']}
      footer={prefs ? (
        <PrefsFooter><Button title="Save preferences" icon="checkmark" onPress={save} loading={busy} /></PrefsFooter>
      ) : null}
    >
      <Header title="Meal preferences" onBack={() => router.back()} />
      <ErrorBanner message={error} onRetry={load} />
      {!prefs && !error ? <View style={{ height: 240 }}><Loading label="Loading preferences…" /></View> : null}

      {prefs ? (
        <>
          <Card>
            <Text v="heading">Diet</Text>
            <ChipRow wrap>
              {DIET_OPTIONS.map((d) => <Chip key={d.id} label={d.label} selected={prefs.diets.includes(d.id)} onPress={() => setPrefs({ ...prefs, diets: toggle<DietTag>(prefs.diets, d.id) })} />)}
            </ChipRow>
          </Card>

          <Card>
            <Text v="heading">Allergens to avoid</Text>
            <ChipRow wrap>
              {ALLERGENS.map((a) => <Chip key={a.id} label={a.label} selected={prefs.allergens.includes(a.id)} onPress={() => setPrefs({ ...prefs, allergens: toggle<Allergen>(prefs.allergens, a.id) })} />)}
            </ChipRow>
            <Text v="caption" tone="muted">
              Meals containing these are hidden. Allergen tags are a best-effort guide, not a guarantee: always check ingredient labels, especially with a serious allergy.
            </Text>
          </Card>

          <Card>
            <TagEditor
              label="Ingredients you dislike"
              hint="Type one and tap Add, or separate with commas."
              placeholder="e.g. okra, liver"
              value={prefs.dislikes}
              draft={dislikeDraft}
              onDraft={setDislikeDraft}
              max={30}
              onChange={(dislikes) => setPrefs({ ...prefs, dislikes })}
            />
          </Card>

          <Card>
            {!isPro ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Badge label="Pro" />
                <Text v="small" tone="muted" style={{ flex: 1 }}>Pantry matching is part of Pro.</Text>
                <Button title="See more" small variant="secondary" onPress={() => openPro('pantry')} />
              </View>
            ) : null}
            <TagEditor
              label="What is in your kitchen (pantry)"
              hint={isPro ? 'Ideas that use these rank higher.' : 'Saved for everyone; matching ideas to your pantry is a Pro feature.'}
              placeholder="e.g. rice, eggs, beans"
              value={prefs.pantry}
              draft={pantryDraft}
              onDraft={setPantryDraft}
              max={40}
              onChange={(pantry) => setPrefs({ ...prefs, pantry })}
            />
          </Card>

          <Card>
            <Text v="heading">Budget</Text>
            <Segmented
              options={[{ value: '1', label: '₦ Budget' }, { value: '2', label: '₦₦ Moderate' }, { value: '3', label: '₦₦₦ Any' }]}
              value={String(prefs.maxCostTier)}
              onChange={(v) => setPrefs({ ...prefs, maxCostTier: Number(v) as 1 | 2 | 3 })}
            />
            <Text v="caption" tone="muted">The highest price level that is suggested.</Text>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const PrefsFooter: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const t = useTheme();
  return <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.surface }}>{children}</View>;
};

const TagEditor: React.FC<{
  label: string; hint: string; placeholder: string; value: string[]; draft: string; onDraft: (s: string) => void; max: number; onChange: (v: string[]) => void;
}> = ({ label, hint, placeholder, value, draft, onDraft, max, onChange }) => {
  const t = useTheme();
  const full = value.length >= max;
  const add = () => {
    if (!draft.trim()) return;
    onChange(addTags(value, draft, max));
    onDraft('');
  };
  return (
    <View style={{ gap: 10 }}>
      <Text v="heading">{label}</Text>
      {value.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {value.map((tag) => (
            <Pressable
              key={tag}
              onPress={() => { tap(); onChange(value.filter((x) => x !== tag)); }}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${tag}`}
              style={({ pressed }) => ({ minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 12, paddingRight: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceAlt, opacity: pressed ? 0.6 : 1 })}
            >
              <Text v="caption" tone="soft">{tag}</Text>
              <Ionicons name="close" size={14} color={t.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <Field
        value={draft}
        onChangeText={(s) => {
          if (s.includes(',')) { onChange(addTags(value, s, max)); onDraft(''); } else onDraft(s);
        }}
        onSubmitEditing={add}
        editable={!full}
        maxLength={40}
        placeholder={full ? `Limit of ${max} reached` : placeholder}
        returnKeyType="done"
        autoCapitalize="none"
        accessibilityLabel={label}
        hint={`${hint} ${value.length}/${max}`}
        right={draft.trim() ? <Button title="Add" small variant="ghost" onPress={add} /> : undefined}
      />
    </View>
  );
};

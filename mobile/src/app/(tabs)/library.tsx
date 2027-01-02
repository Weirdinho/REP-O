import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { useExercisePrefs } from '@/lib/exercisePrefs';
import type { Exercise } from '@shared/types/repwise';
import { useTheme } from '@/theme';
import { FigureThumb } from '@/components/FigureThumb';
import { Card, Chip, ChipRow, Field, Icon, Screen, Sheet, Text, Button, Row } from '@/components/ui';
import { AnatomyMap } from '@/components/anatomy/AnatomyMap';
import { SHORT_LABELS, type BodyView, type FineMuscleId } from '@shared/data/anatomy/body';
import { filterByFineMuscle } from '@shared/utils/muscleMapClient';
import type { MuscleGroup } from '@shared/types/repwise';
import { EQUIPMENT_FILTERS, equipmentTags, categoryOptions, patternOptions, primaryMuscleOptions, filterExercises, userEquipmentTags } from '@shared/utils/exerciseFilters';
import { MUSCLES } from '@shared/utils/anatomy';
import { ExercisesHeader } from '@/components/ExercisesHeader';

const MUSCLE_GROUPS: Array<'All' | MuscleGroup> = [
  'All', 'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs & Core',
  'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Full Body',
];
const DIFFICULTIES = [['All', 'All Difficulties'], ['Beginner', 'Beginner'], ['Intermediate', 'Intermediate'], ['Advanced', 'Advanced']];
const LOCATIONS = [['All', 'Gym & Home'], ['Gym', 'Gym Only'], ['Home', 'Home Friendly']];
const TYPES = [['All', 'Compound & Isolation'], ['Compound', 'Compound'], ['Isolation', 'Isolation']];

const FilterRow: React.FC<{ label: string; options: string[][]; value: string; onChange: (v: string) => void }> = ({ label, options, value, onChange }) => (
  <View style={{ gap: 6 }}>
    <Text v="label" tone="muted">{label}</Text>
    <ChipRow>
      {options.map(([v, l]) => (
        <Chip key={v} label={l} selected={value === v} onPress={() => onChange(v)} />
      ))}
    </ChipRow>
  </View>
);

export default function LibraryScreen() {
  const t = useTheme();
  const { exercises, user, notify } = useApp();
  const signedIn = !!user, narrow = useWindowDimensions().width < 360;
  const { favorites, recent, toggleFavorite } = useExercisePrefs(signedIn, (m) => notify(m, 'error'));
  const [onlySaved, setOnlySaved] = useState(false);
  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState<string>('All');
  const [difficulty, setDifficulty] = useState('All');
  const [location, setLocation] = useState('All');
  const [type, setType] = useState('All');
  const [equipment, setEquipment] = useState('All');
  const [showFilters, setShowFilters] = useState(false);

  const [category, setCategory] = useState('All');
  const [primary, setPrimary] = useState('All');
  const [pattern, setPattern] = useState('All');
  const [onlyMine, setOnlyMine] = useState(false);
  const equip = user?.profile.availableEquipment;
  const mine = useMemo(() => (equip?.length ? userEquipmentTags(equip) : null), [equip]);
  const [fineMuscle, setFineMuscle] = useState<FineMuscleId | null>(null);
  const [includeSecondary, setIncludeSecondary] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [mapView, setMapView] = useState<BodyView>('front');

  const equipmentOptions = useMemo(() => {
    const present = new Set<string>();
    for (const ex of exercises) for (const t of equipmentTags(ex.equipment)) present.add(t);
    return [['All', 'All'], ...EQUIPMENT_FILTERS.filter((e) => present.has(e)).map((e) => [e, e])];
  }, [exercises]);
  const categoryChoices = useMemo(() => [['All', 'All'], ...categoryOptions(exercises).map((c) => [c, c])], [exercises]);
  const patternChoices = useMemo(() => [['All', 'All'], ...patternOptions(exercises).map((p) => [p, p])], [exercises]);
  const primaryChoices = useMemo(
    () => [['All', 'All'], ...primaryMuscleOptions(exercises).map((m) => [m, MUSCLES[m].name])],
    [exercises],
  );

  const base = useMemo(
    () => filterExercises(exercises, { query: search, muscleGroup: muscle, difficulty, location, type, equipment, category, primaryMuscle: primary, pattern, owned: onlyMine ? mine : null }),
    [exercises, muscle, difficulty, location, type, equipment, category, primary, pattern, onlyMine, mine, search],
  );
  const byMuscle = useMemo(() => filterByFineMuscle(base, fineMuscle, includeSecondary), [base, fineMuscle, includeSecondary]);
  const filtered = useMemo(() => (onlySaved ? byMuscle.filter((e) => favorites.includes(e.id)) : byMuscle), [byMuscle, onlySaved, favorites]);
  const recentExercises = useMemo(() => recent.map((id) => exercises.find((e) => e.id === id)).filter((e): e is Exercise => !!e).slice(0, 8), [recent, exercises]);
  const mapRoles = useMemo(() => (fineMuscle ? { [fineMuscle]: 'primary' as const } : undefined), [fineMuscle]);

  const reset = () => {
    setSearch(''); setMuscle('All'); setDifficulty('All'); setLocation('All'); setType('All'); setEquipment('All'); setCategory('All'); setPrimary('All'); setPattern('All'); setOnlyMine(false); setFineMuscle(null); setOnlySaved(false);
  };
  const activeFilters = [difficulty, location, type, equipment, category, primary, pattern].filter((v) => v !== 'All').length;

  const header = (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      <ExercisesHeader current="library" />
      <Field
        value={search}
        onChangeText={setSearch}
        placeholder="Search exercises, equipment, or muscles..."
        accessibilityLabel="Search exercises"
        returnKeyType="search"
        autoCorrect={false}
        right={search ? <Button title="Clear" variant="ghost" small onPress={() => setSearch('')} /> : undefined}
      />
      <ChipRow>
        {MUSCLE_GROUPS.map((m) => (
          <Chip key={m} label={m} selected={muscle === m} onPress={() => setMuscle(m)} />
        ))}
      </ChipRow>
      <ChipRow>
        <Chip label="Find by muscle" icon="body-outline" selected={!!fineMuscle} onPress={() => setMapOpen(true)} />
        {signedIn ? <Chip label={favorites.length ? `Saved (${favorites.length})` : 'Saved'} icon={onlySaved ? 'heart' : 'heart-outline'} selected={onlySaved} onPress={() => setOnlySaved((v) => !v)} /> : null}
        {mine ? <Chip label="My equipment" icon="barbell-outline" selected={onlyMine} onPress={() => setOnlyMine((v) => !v)} /> : null}
        {fineMuscle ? (
          <>
            <Chip label={`${SHORT_LABELS[fineMuscle]} · ${includeSecondary ? 'primary + secondary' : 'primary'} · tap to clear`} selected onPress={() => setFineMuscle(null)} />
            <Chip label={includeSecondary ? 'Secondary included' : 'Include secondary'} icon={includeSecondary ? 'checkmark' : 'add'} onPress={() => setIncludeSecondary((v) => !v)} />
          </>
        ) : null}
      </ChipRow>
      {signedIn && recentExercises.length > 0 && !search && !onlySaved ? (
        <View style={{ gap: 6 }}>
          <Text v="label" tone="muted">Recently viewed</Text>
          <ChipRow>
            {recentExercises.map((ex) => (
              <Chip key={ex.id} label={ex.name} onPress={() => router.push(`/exercise/${ex.id}`)} />
            ))}
          </ChipRow>
        </View>
      ) : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <Chip
          label={showFilters ? 'Hide filters' : activeFilters ? `More filters (${activeFilters})` : 'More filters'}
          icon="options-outline"
          selected={activeFilters > 0}
          onPress={() => setShowFilters((s) => !s)}
        />
        <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{filtered.length} results</Text>
      </Row>
      {showFilters && (
        <Card style={{ gap: 14 }}>
          <FilterRow label="Difficulty" options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} />
          <FilterRow label="Location" options={LOCATIONS} value={location} onChange={setLocation} />
          <FilterRow label="Type" options={TYPES} value={type} onChange={setType} />
          <FilterRow label="Equipment" options={equipmentOptions} value={equipment} onChange={setEquipment} />
          <FilterRow label="Movement pattern" options={patternChoices} value={pattern} onChange={setPattern} />
          <FilterRow label="Primary muscle" options={primaryChoices} value={primary} onChange={setPrimary} />
          <FilterRow label="Movement category" options={categoryChoices} value={category} onChange={setCategory} />
        </Card>
      )}
    </View>
  );

  return (
    <Screen scroll={false} contentStyle={{ padding: 0, gap: 0 }}>
      <FlatList
        data={filtered}
        keyExtractor={(ex) => ex.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListHeaderComponent={header}
        initialNumToRender={10}
        ListEmptyComponent={
          <Card style={{ alignItems: 'center', padding: 28 }}>
            <Text v="heading">{exercises.length === 0 ? 'No exercises loaded' : onlySaved && byMuscle.length > 0 ? 'No saved exercises here yet' : 'No matching exercises'}</Text>
            <Text v="small" tone="muted" style={{ textAlign: 'center' }}>
              {exercises.length === 0
                ? 'The exercise library could not be loaded. Check your connection and pull to retry from Home.'
                : onlySaved && byMuscle.length > 0 ? 'Tap the heart on an exercise to save it for later.' : 'Try clearing one of your muscle, equipment, or difficulty filters.'}
            </Text>
            {exercises.length > 0 && <Button title="Reset Filters" small onPress={reset} />}
          </Card>
        }
        renderItem={({ item: ex }) => (
          <Card onPress={() => router.push(`/exercise/${ex.id}`)} style={{ gap: 8 }}>
            <Row style={{ alignItems: 'center', gap: 14 }}>
              <FigureThumb exercise={ex} size={narrow ? 64 : 84} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text v="small" tone="muted">{ex.muscleGroup} · {ex.exerciseType}</Text>
                <Text v="title">{ex.name}</Text>
                <Text v="small" tone="muted">{ex.equipment} · {ex.difficulty} · {ex.location}</Text>
              </View>
              {signedIn ? (
                <Pressable onPress={() => void toggleFavorite(ex.id)} hitSlop={12} style={{ alignSelf: 'flex-start' }} accessibilityRole="button" accessibilityState={{ selected: favorites.includes(ex.id) }} accessibilityLabel={`${favorites.includes(ex.id) ? 'Remove' : 'Save'} ${ex.name} ${favorites.includes(ex.id) ? 'from' : 'to'} favourites`}>
                  <Icon name={favorites.includes(ex.id) ? 'heart' : 'heart-outline'} size={22} color={favorites.includes(ex.id) ? t.accentText : t.muted} />
                </Pressable>
              ) : null}
            </Row>
            <View style={{ height: 1, backgroundColor: t.border, marginTop: 4 }} />
            <Row style={{ justifyContent: 'space-between' }}>
              <Text v="mono" tone="muted" style={{ fontSize: 12 }}>{ex.recommendedSets} sets × {ex.recommendedReps}</Text>
              <Row style={{ gap: 4 }}>
                <Text v="caption" tone="accent">Inspect Form</Text>
                <Icon name="arrow-forward" size={14} color={t.accentText} />
              </Row>
            </Row>
          </Card>
        )}
      />
      <Sheet visible={mapOpen} onClose={() => setMapOpen(false)} title="Find by muscle">
        <Text v="small" tone="muted">Tap a muscle to list exercises that work it as a primary muscle. Tap it again to clear.</Text>
        <AnatomyMap
          view={mapView}
          onViewChange={setMapView}
          mode="targeting"
          roles={mapRoles}
          selected={fineMuscle}
          onSelect={setFineMuscle}
          compact
          hoverLabel={(id) => SHORT_LABELS[id]}
        />
        <Row style={{ justifyContent: 'center' }}>
          <Chip label={includeSecondary ? 'Including secondary muscles' : 'Include secondary muscles'} icon={includeSecondary ? 'checkmark' : 'add'} selected={includeSecondary} onPress={() => setIncludeSecondary((v) => !v)} />
        </Row>
        <Text v="small" tone="muted" style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
          {fineMuscle ? `${SHORT_LABELS[fineMuscle]}: ${filtered.length} ${filtered.length === 1 ? 'exercise' : 'exercises'} match` : 'No muscle selected'}
        </Text>
        <Button title={fineMuscle ? `Show ${filtered.length} ${filtered.length === 1 ? 'exercise' : 'exercises'}` : 'Close'} onPress={() => setMapOpen(false)} />
        {fineMuscle ? <Button title="Clear muscle filter" variant="ghost" onPress={() => setFineMuscle(null)} /> : null}
      </Sheet>
    </Screen>
  );
}

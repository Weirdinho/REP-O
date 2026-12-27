import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { useTheme } from '@/theme';
import { Card, Chip, ChipRow, Field, Icon, Screen, Sheet, Text, Button, Row } from '@/components/ui';
import { AnatomyMap } from '@/components/anatomy/AnatomyMap';
import { SHORT_LABELS, type BodyView, type FineMuscleId } from '@shared/data/anatomy/body';
import { filterByFineMuscle } from '@shared/utils/muscleMapClient';
import type { MuscleGroup } from '@shared/types/repwise';
import { EQUIPMENT_FILTERS, equipmentTags, categoryOptions, primaryMuscleOptions, filterExercises } from '@shared/utils/exerciseFilters';
import { MUSCLES } from '@shared/utils/anatomy';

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
  const { exercises } = useApp();
  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState<string>('All');
  const [difficulty, setDifficulty] = useState('All');
  const [location, setLocation] = useState('All');
  const [type, setType] = useState('All');
  const [equipment, setEquipment] = useState('All');
  const [showFilters, setShowFilters] = useState(false);

  const [category, setCategory] = useState('All');
  const [primary, setPrimary] = useState('All');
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
  const primaryChoices = useMemo(
    () => [['All', 'All'], ...primaryMuscleOptions(exercises).map((m) => [m, MUSCLES[m].name])],
    [exercises],
  );

  const base = useMemo(
    () => filterExercises(exercises, { query: search, muscleGroup: muscle, difficulty, location, type, equipment, category, primaryMuscle: primary }),
    [exercises, muscle, difficulty, location, type, equipment, category, primary, search],
  );
  const filtered = useMemo(() => filterByFineMuscle(base, fineMuscle, includeSecondary), [base, fineMuscle, includeSecondary]);
  const mapRoles = useMemo(() => (fineMuscle ? { [fineMuscle]: 'primary' as const } : undefined), [fineMuscle]);

  const reset = () => {
    setSearch(''); setMuscle('All'); setDifficulty('All'); setLocation('All'); setType('All'); setEquipment('All'); setCategory('All'); setPrimary('All'); setFineMuscle(null);
  };
  const activeFilters = [difficulty, location, type, equipment, category, primary].filter((v) => v !== 'All').length;

  const header = (
    <View style={{ gap: 14, paddingBottom: 12 }}>
      <View>
        <Text v="small" tone="muted">Visual Form Database · {exercises.length} Exercises</Text>
        <Text v="display">Exercise Library</Text>
      </View>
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
        {fineMuscle ? (
          <>
            <Chip label={`${SHORT_LABELS[fineMuscle]} · ${includeSecondary ? 'primary + secondary' : 'primary'} · tap to clear`} selected onPress={() => setFineMuscle(null)} />
            <Chip label={includeSecondary ? 'Secondary included' : 'Include secondary'} icon={includeSecondary ? 'checkmark' : 'add'} onPress={() => setIncludeSecondary((v) => !v)} />
          </>
        ) : null}
      </ChipRow>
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
            <Text v="heading">{exercises.length === 0 ? 'No exercises loaded' : 'No matching exercises'}</Text>
            <Text v="small" tone="muted" style={{ textAlign: 'center' }}>
              {exercises.length === 0
                ? 'The exercise library could not be loaded. Check your connection and pull to retry from Home.'
                : 'Try clearing one of your muscle, equipment, or difficulty filters.'}
            </Text>
            {exercises.length > 0 && <Button title="Reset Filters" small onPress={reset} />}
          </Card>
        }
        renderItem={({ item: ex }) => (
          <Card onPress={() => router.push(`/exercise/${ex.id}`)} style={{ gap: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text v="small" tone="muted">{ex.muscleGroup} · {ex.exerciseType}</Text>
              {ex.isPro && <Text v="caption" tone="accent">Pro</Text>}
            </Row>
            <Text v="title">{ex.name}</Text>
            <Text v="small" tone="muted">{ex.equipment} · {ex.difficulty} · {ex.location}</Text>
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

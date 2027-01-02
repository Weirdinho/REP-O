/** Meal-idea building blocks: card, badges, tile, allowance header. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { fonts, radius, useTheme } from '@/theme';
import { Badge, Button, Card, Icon, Text, tap } from '@/components/ui';
import { PortionPreview, StepStepper, fmtNum } from '@/components/nutritionUi';
import { costSymbol, scaleMacros } from '@shared/utils/mealClient.ts';
import { MEAL_LABELS } from '@shared/types/nutrition';
import type { MealType } from '@shared/types/nutrition';
import type { DietTag, Meal, MealRecommendationResponse } from '@shared/types/meals';
import { openPro } from '@/lib/pro';

export const REGION_LABELS: Record<Meal['region'], string> = { nigerian: 'Nigerian', west_african: 'West African', african: 'African', international: 'International' };
export const DIET_LABELS: Record<DietTag, string> = { vegetarian: 'Vegetarian', vegan: 'Vegan', pescatarian: 'Pescatarian', halal: 'Halal', high_protein: 'High protein', budget: 'Budget', quick: 'Quick' };
export const ALLERGEN_LABELS: Record<string, string> = {
  gluten: 'Gluten (wheat)', dairy: 'Milk / dairy', egg: 'Egg', fish: 'Fish', shellfish: 'Shellfish', peanut: 'Peanut / groundnut', tree_nut: 'Tree nuts', soy: 'Soy', sesame: 'Sesame',
};
export const COST_LABELS = { 1: 'Budget friendly', 2: 'Moderate cost', 3: 'Higher cost' } as const;

/** Plate icon tile standing in for a photo (the catalogue has no images). */
export const MealTile: React.FC<{ size?: number }> = ({ size = 48 }) => {
  const t = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderCurve: 'continuous', borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surfaceAlt, borderWidth: 1, borderColor: t.border }}
    >
      <Ionicons name="restaurant-outline" size={size * 0.48} color={t.accentText} />
    </View>
  );
};

export const MealBadges: React.FC<{ meal: Meal }> = ({ meal }) => {
  const special = new Set(['budget', 'quick']);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {meal.isEstimate ? <Badge label="Estimate" tone="muted" /> : null}
      <Badge label={REGION_LABELS[meal.region]} />
      {meal.diets.includes('budget') ? <Badge label="Budget" tone="muted" /> : null}
      {meal.diets.includes('quick') ? <Badge label="Quick" tone="muted" /> : null}
      {meal.diets.filter((d) => !special.has(d)).map((d) => <Badge key={d} label={DIET_LABELS[d]} tone="muted" />)}
    </View>
  );
};

export const MealMeta: React.FC<{ meal: Meal }> = ({ meal }) => {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} accessibilityLabel={`${meal.prepMinutes} minutes`}>
        <Icon name="time-outline" size={14} color={t.muted} />
        <Text v="small" tone="muted">{meal.prepMinutes} min</Text>
      </View>
      <Text v="small" accessibilityLabel={COST_LABELS[meal.costTier]} style={{ fontFamily: fonts.mono }}>
        <Text v="small" tone="accent" style={{ fontFamily: fonts.mono }}>{costSymbol(meal.costTier)}</Text>
        <Text v="small" tone="muted" style={{ fontFamily: fonts.mono, opacity: 0.4 }}>{'₦'.repeat(3 - meal.costTier)}</Text>
      </Text>
      <Text v="small" tone="muted">{meal.servingLabel}</Text>
    </View>
  );
};

export const FavouriteButton: React.FC<{ on: boolean; name: string; onPress: () => void }> = ({ on, name, onPress }) => {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => { tap(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      accessibilityState={{ selected: on }}
      hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <Ionicons name={on ? 'heart' : 'heart-outline'} size={24} color={on ? t.danger : t.muted} />
    </Pressable>
  );
};

export interface MealCardProps {
  meal: Meal;
  servings: number;
  onServings: (n: number) => void;
  slot: MealType;
  favourite: boolean;
  onFavourite: () => void;
  onOpen: () => void;
  onLog: () => void;
  logging?: boolean;
  reasons?: string[];
  pantryMatches?: string[];
  onReplace?: () => void;
  replacing?: boolean;
}

export const MealCard: React.FC<MealCardProps> = ({ meal, servings, onServings, slot, favourite, onFavourite, onOpen, onLog, logging, reasons = [], pantryMatches = [], onReplace, replacing }) => {
  const t = useTheme();
  const m = scaleMacros(meal.perServing, servings);
  return (
    <Card style={{ gap: 12, opacity: replacing ? 0.6 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <MealTile />
        <Pressable onPress={() => { tap(); onOpen(); }} accessibilityRole="button" accessibilityLabel={`${meal.name}, open recipe`} style={{ flex: 1, gap: 2 }}>
          <Text v="heading">{meal.name}</Text>
          <Text v="small" tone="muted">{meal.summary}</Text>
        </Pressable>
        <FavouriteButton on={favourite} name={meal.name} onPress={onFavourite} />
      </View>
      <MealBadges meal={meal} />
      <MealMeta meal={meal} />

      <PortionPreview macros={m} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Text v="caption" tone="muted" style={{ flex: 1 }}>For {servings} serving{servings === 1 ? '' : 's'} · estimate</Text>
        <StepStepper value={servings} onChange={onServings} step={0.5} min={0.5} max={4} label={`servings of ${meal.name}`} unit="servings" />
      </View>

      {reasons.length > 0 ? (
        <View style={{ gap: 4 }}>
          {reasons.map((r) => (
            <View key={r} style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
              <Icon name="sparkles-outline" size={14} color={t.accentText} />
              <Text v="small" tone="muted" style={{ flex: 1 }}>{r}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {pantryMatches.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <Text v="small" tone="muted">Uses what you have:</Text>
          {pantryMatches.map((p) => <Badge key={p} label={p} />)}
        </View>
      ) : null}

      <Button title={`Log to ${MEAL_LABELS[slot]}`} icon="add" onPress={onLog} loading={logging} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Recipe & details" variant="secondary" small style={{ flex: 1 }} onPress={onOpen} />
        {onReplace ? <Button title="Show another" icon="refresh" variant="secondary" small style={{ flex: 1 }} onPress={onReplace} loading={replacing} /> : null}
      </View>
    </Card>
  );
};

/** Remaining-allowance header (Free and Pro): remaining calories/macros, or a prompt to set goals. Free gets a small Pro hint. */
const AllowanceCard: React.FC<{ resp: MealRecommendationResponse }> = ({ resp }) => {
  const t = useTheme();
  if (!resp.remaining) {
    return (
      <Card alt>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Icon name="flag-outline" size={18} color={t.accentText} />
          <Text v="small" style={{ flex: 1 }}>Set your calorie goals to get ideas that fit what you have left today.</Text>
        </View>
        <Button title="Set your goals" icon="arrow-forward" small onPress={() => router.push('/nutrition/goals')} />
      </Card>
    );
  }
  const slot = resp.slotTarget;
  return (
    <Card>
      <Text v="bodyStrong">
        Remaining today: <Text v="bodyStrong" style={{ fontFamily: fonts.mono }}>{fmtNum(resp.remaining.kcal)} kcal</Text>,{' '}
        <Text v="bodyStrong" style={{ fontFamily: fonts.mono }}>{fmtNum(resp.remaining.proteinG)} g protein</Text>
      </Text>
      {slot ? (
        <Text v="small" tone="muted">
          Aim for about {fmtNum(slot.kcal)} kcal and {fmtNum(slot.proteinG)} g protein at {resp.mealType === 'snack' ? 'snack time' : resp.mealType}.
        </Text>
      ) : null}
    </Card>
  );
};

export const AllowanceHeader: React.FC<{ resp: MealRecommendationResponse }> = ({ resp }) => (
  <View style={{ gap: 8 }}>
    <AllowanceCard resp={resp} />
    {resp.pantryMatching ? null : (
      <Pressable onPress={() => openPro('meal_ideas')} accessibilityRole="link" accessibilityLabel="Upgrade to Pro for pantry matching and more ideas">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Badge label="Pro" />
          <Text v="small" tone="muted" style={{ flex: 1 }}>Match ideas to your pantry and see up to 8 at a time.</Text>
        </View>
      </Pressable>
    )}
  </View>
);

/** Sheet for a packaged product: serving/quantity, live macros, required label inputs, then log. */
import React, { useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import { api, errorMessage } from '@/lib/api';
import { fonts, radius, useTheme } from '@/theme';
import { Button, Chip, ChipRow, ErrorBanner, Field, Icon, Sheet, Text, success } from '@/components/ui';
import { QuantityStepper, dayLabel } from '@/components/nutritionUi';
import {
  PRODUCT_MACRO_FIELDS, checkProductValues, extraRows, initialValues, isSafeImageUrl, previewMacros, productEdited, productServings,
} from '@shared/utils/productForm.ts';
import { MEAL_LABELS, MEAL_TYPES } from '@shared/types/nutrition';
import type { FoodProduct, MacroKey, MealType } from '@shared/types/nutrition';

/** Product photo with a plain placeholder when there is none or it fails to load. */
export const ProductThumb: React.FC<{ url?: string; size?: number; name: string }> = ({ url, size = 64, name }) => {
  const t = useTheme();
  const [ok, setOk] = useState(true);
  const box = { width: size, height: size, borderCurve: 'continuous', borderRadius: radius.md, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' } as const;
  if (!isSafeImageUrl(url) || !ok) {
    return <View style={[box, { backgroundColor: t.surfaceAlt }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Icon name="cube-outline" size={size * 0.42} color={t.muted} /></View>;
  }
  return (
    <View style={[box, { backgroundColor: '#fff' }]}>
      <Image source={{ uri: url }} accessibilityLabel={`Photo of ${name}`} resizeMode="contain" onError={() => setOk(false)} style={{ width: size - 4, height: size - 4 }} />
    </View>
  );
};

export const ProductSheet: React.FC<{
  product: FoodProduct;
  date: string;
  meal: MealType;
  onClose: () => void;
  /** Called after a successful log. */
  onLogged: (macros: ReturnType<typeof previewMacros>, name: string) => void;
}> = ({ product, date, meal: initialMeal, onClose, onLogged }) => {
  const t = useTheme();
  const [name, setName] = useState(product.name);
  const [values, setValues] = useState<Record<MacroKey, string>>(() => initialValues(product));
  const [editing, setEditing] = useState(false);
  const [tried, setTried] = useState(false);
  const [idx, setIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const servings = useMemo(() => productServings(product), [product]);
  const serving = servings[Math.min(idx, servings.length - 1)];
  const nameNeeded = (product.name === 'Unnamed product' || product.warnings.some((w) => /no name/i.test(w)));
  const check = checkProductValues(name, values);
  const edited = productEdited(product, name, values);
  const totalGrams = serving.grams * qty;
  const macros = previewMacros(check.per100g, totalGrams);
  const extras = extraRows(product.extras, totalGrams);
  const fixed = (k: MacroKey) => !editing && !product.missing.includes(k);
  const editable = PRODUCT_MACRO_FIELDS.filter((f) => !fixed(f.key));
  const prov = edited ? 'manual' : product.provenance;
  const provText = { database: 'From a product database', label: 'Read from the label · check it', estimated: 'Estimate', manual: 'Entered by you' }[prov ?? 'database'];
  const source = edited ? 'Values corrected by you.' : product.sourceName ? `${product.sourceName}. Check the label.` : product.source === 'manual' ? 'Check it against the label.' : 'Product database. Check the label.';

  const submit = async () => {
    setTried(true);
    setError(null);
    if (check.problem) return;
    setBusy(true);
    try {
      const n = name.trim();
      await api('/api/nutrition/log/batch', {
        method: 'POST',
        body: { date, meal, items: [{ name: (product.brand ? `${n} (${product.brand})` : n).slice(0, 80), grams: totalGrams, per100g: check.per100g, servingLabel: qty === 1 ? serving.label : `${qty} × ${serving.label}` }] },
      });
      success();
      onLogged(macros, n);
    } catch (err) {
      setError(errorMessage(err, 'Could not add this product.'));
    } finally {
      setBusy(false);
    }
  };

  const showProblem = tried && check.problem;
  return (
    <Sheet visible onClose={onClose} title={nameNeeded ? 'Name this product' : product.name}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <ProductThumb url={product.imageUrl} name={product.name} />
        <View style={{ flex: 1, gap: 2 }}>
          {product.brand ? <Text v="bodyStrong" tone="soft">{product.brand}</Text> : null}
          <Text v="small" tone="muted">
            Serving: {product.servingLabel}{product.servingAssumed ? ' (serving size assumed)' : ''}
          </Text>
          {product.category ? <Text v="caption" tone="muted">{product.category}</Text> : null}
        </View>
      </View>

      <ErrorBanner message={error} />

      {product.warnings.length > 0 ? (
        <View accessibilityRole="alert" style={{ gap: 6, padding: 12, borderCurve: 'continuous', borderRadius: radius.md, borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceAlt }}>
          {product.warnings.map((w) => (
            <View key={w} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <Icon name="warning-outline" size={16} color={t.danger} />
              <Text v="small" style={{ flex: 1 }}>{w}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {nameNeeded ? (
        <Field label="Product name" value={name === 'Unnamed product' ? '' : name} onChangeText={setName} maxLength={120} error={tried && name.trim().length < 2 ? 'Give the product a name.' : null} />
      ) : null}

      {editable.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text v="caption" tone="soft">{product.missing.length ? 'Fill in from the label (per 100 g)' : 'Correct the values (per 100 g)'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {editable.map((f) => {
              const required = product.missing.includes(f.key);
              return (
                <View key={f.key} style={{ width: '47%', flexGrow: 1 }}>
                  <Field
                    label={`${f.label} (${f.unit})${required ? ' · required' : ''}`}
                    value={values[f.key]}
                    onChangeText={(v) => setValues((p) => ({ ...p, [f.key]: v }))}
                    keyboardType="decimal-pad"
                    accessibilityLabel={`${f.label} per 100 grams${required ? ', required' : ''}`}
                    error={tried && Number.isNaN(check.per100g[f.key]) ? 'Enter a number from the label.' : null}
                  />
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      <Text v="caption" tone="soft">Amount</Text>
      <ChipRow wrap>
        {servings.map((s, i) => (
          <Chip key={`${s.label}-${i}`} label={i === 0 && servings.length > 1 ? `1 serving · ${s.label}` : s.label} selected={i === idx} onPress={() => setIdx(i)} />
        ))}
      </ChipRow>
      <Text v="caption" tone="soft">Quantity ({serving.label === '100 g' ? '× 100 g' : '× serving'})</Text>
      <QuantityStepper value={qty} onChange={setQty} step={0.25} min={0.25} max={100} />

      <View
        accessibilityLabel={check.incomplete.length ? 'Nutrition preview is incomplete until the required values are filled in' : undefined}
        style={{ flexDirection: 'row', backgroundColor: t.surfaceAlt, borderCurve: 'continuous', borderRadius: radius.md, borderWidth: 1, borderColor: t.border, paddingVertical: 12 }}
      >
        {([['Calories', 'kcal', macros.kcal, ''], ['Protein', 'proteinG', macros.proteinG, ' g'], ['Carbs', 'carbsG', macros.carbsG, ' g'], ['Fat', 'fatG', macros.fatG, ' g']] as const).map(([l, k, v, u]) => (
          <View key={l} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <Text style={{ fontFamily: fonts.mono, fontSize: 17 }}>{Number.isNaN(check.per100g[k]) ? '—' : `${k === 'kcal' ? Math.round(v).toLocaleString() : Math.round(v * 10) / 10}${u}`}</Text>
            <Text v="caption" tone="muted">{l}</Text>
          </View>
        ))}
      </View>
      <Text v="caption" tone="muted">
        {Math.round(totalGrams * 10) / 10} g total{check.incomplete.length ? ` · fill in the missing ${check.incomplete.length === 1 ? 'value' : 'values'} for full totals` : ''}
      </Text>
      {extras.length > 0 ? (
        <View style={{ gap: 4 }}>
          {extras.map(([l, v]) => (
            <View key={l} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text v="small" tone="muted">{l}</Text>
              <Text v="small" style={{ fontFamily: fonts.mono }}>{v}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Icon name="information-circle-outline" size={16} color={t.muted} />
        <Text v="caption" tone="muted" style={{ flex: 1 }}>{provText}. {source}</Text>
      </View>

      <Text v="caption" tone="soft">Meal · {dayLabel(date)}</Text>
      <ChipRow wrap>
        {MEAL_TYPES.map((m) => <Chip key={m} label={MEAL_LABELS[m]} selected={meal === m} onPress={() => setMeal(m)} />)}
      </ChipRow>

      {product.missing.length === 0 ? (
        <Button title={editing ? 'Done correcting values' : 'This looks wrong? Correct the values'} variant="ghost" small onPress={() => setEditing((v) => !v)} />
      ) : null}

      {showProblem ? <Text v="small" tone="danger" accessibilityRole="alert">{check.problem}</Text> : null}
      <Button title={`Add to ${MEAL_LABELS[meal]}`} icon="add" onPress={() => void submit()} loading={busy} disabled={busy} />
    </Sheet>
  );
};

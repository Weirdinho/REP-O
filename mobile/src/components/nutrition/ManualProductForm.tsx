/** The person types the values from a food label in by hand. */
import React, { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Field, Segmented, Text } from '@/components/ui';
import { buildManualProduct, type ManualErrors, type ManualForm } from '@shared/utils/productForm.ts';
import type { FoodProduct, MacroKey } from '@shared/types/nutrition';

export const ManualProductForm: React.FC<{ onProduct: (p: FoodProduct) => void }> = ({ onProduct }) => {
  const [f, setF] = useState<ManualForm>({
    name: '', brand: '', servingLabel: '1 serving', servingGrams: '100', basis: 'per100g', kcal: '', proteinG: '', carbsG: '', fatG: '',
  });
  const [errors, setErrors] = useState<ManualErrors>({});
  const set = (k: keyof ManualForm) => (v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrors((p) => (p[k] ? { ...p, [k]: undefined } : p));
  };
  const basis = f.basis === 'per100g' ? 'per 100 g' : 'per serving';
  const num = (k: MacroKey, label: string) => (
    <View style={{ width: '47%', flexGrow: 1 }}>
      <Field label={`${label} (${basis})`} value={f[k]} onChangeText={set(k)} keyboardType="decimal-pad" error={errors[k]} accessibilityLabel={`${label} ${basis}`} />
    </View>
  );
  const submit = () => {
    const r = buildManualProduct(f);
    if (r.ok) { setErrors({}); onProduct(r.product); } else setErrors(r.errors);
  };
  return (
    <Card>
      <Text v="heading">Enter this product by hand</Text>
      <Text v="small" tone="muted">Enter the nutrition information from the label.</Text>
      <Field label="Product name" value={f.name} onChangeText={set('name')} maxLength={120} error={errors.name} />
      <Field label="Brand (optional)" value={f.brand} onChangeText={set('brand')} maxLength={60} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 2 }}><Field label="Serving label" value={f.servingLabel} onChangeText={set('servingLabel')} maxLength={80} error={errors.servingLabel} /></View>
        <View style={{ flex: 1 }}><Field label="Serving (g)" value={f.servingGrams} onChangeText={set('servingGrams')} keyboardType="decimal-pad" error={errors.servingGrams} /></View>
      </View>
      <Text v="caption" tone="soft">The label lists values</Text>
      <Segmented options={[{ value: 'per100g', label: 'Per 100 g' }, { value: 'perServing', label: 'Per serving' }]} value={f.basis} onChange={(v) => setF((p) => ({ ...p, basis: v as ManualForm['basis'] }))} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {num('kcal', 'Calories')}
        {num('proteinG', 'Protein g')}
        {num('carbsG', 'Carbs g')}
        {num('fatG', 'Fat g')}
      </View>
      <Button title="Continue" icon="arrow-forward" onPress={submit} />
    </Card>
  );
};

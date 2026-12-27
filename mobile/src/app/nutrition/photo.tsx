import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { ApiError, api, errorMessage } from '@/lib/api';
import { fonts, radius, useTheme } from '@/theme';
import { Button, Card, Field, Header, Icon, Screen, Text, success } from '@/components/ui';
import { dayLabel } from '@/components/nutritionUi';
import { PhotoCapture } from '@/components/nutrition/PhotoCapture';
import { ProductSheet } from '@/components/nutrition/ProductSheet';
import { ManualProductForm } from '@/components/nutrition/ManualProductForm';
import { mealStore } from '@/components/nutrition/mealStore';
import { defaultMealForHour } from '@shared/utils/barcodeClient.ts';
import { batchItemFromMeal, totalsFor, type MealItem, type MealRecognitionResponse, type PackageRecognitionResponse } from '@shared/utils/recognition.ts';
import { todayLocal } from '@shared/utils/nutritionMath';
import { MEAL_LABELS, MEAL_TYPES } from '@shared/types/nutrition';
import type { BarcodeProduct, Macros, MealType } from '@shared/types/nutrition';

const isMeal = (m: unknown): m is MealType => typeof m === 'string' && (MEAL_TYPES as string[]).includes(m);
const failText = (e: unknown) => (e instanceof ApiError && e.network
  ? 'You appear to be offline. Reconnect and try again, or search for the food instead.'
  : errorMessage(e, 'Could not analyse that photo. Try again, or search for the food instead.'));

interface Row extends MealItem { key: number; gramsText: string }

export default function PhotoScreen() {
  const t = useTheme();
  const { notify } = useApp();
  const p = useLocalSearchParams<{ date?: string; meal?: string; mode?: string; barcode?: string }>();
  const mode: 'package' | 'meal' = p.mode === 'package' ? 'package' : 'meal';
  const barcode = typeof p.barcode === 'string' && /^\d{8,14}$/.test(p.barcode) ? p.barcode : '';
  const date = typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : todayLocal();
  const meal: MealType = isMeal(p.meal) ? p.meal : defaultMealForHour(new Date().getHours());

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pkg, setPkg] = useState<PackageRecognitionResponse | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [disclaimer, setDisclaimer] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [product, setProduct] = useState<BarcodeProduct | null>(null);
  const [manual, setManual] = useState(false);
  const [saving, setSaving] = useState(false);

  const analyse = async (image: string) => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'package') {
        const r = await api<PackageRecognitionResponse>('/api/food/recognize', { method: 'POST', body: { mode, image } });
        if (r.match) { setProduct(barcode && !r.match.barcode ? { ...r.match, barcode } : r.match); return; }
        setPkg(r);
      } else {
        const r = await api<MealRecognitionResponse>('/api/food/recognize', { method: 'POST', body: { mode, image } });
        if (!r.isFood || r.items.length === 0) { setError('We could not see any food in that photo. Try again closer, in better light, or search for the food.'); return; }
        setRows(r.items.map((i, n) => ({ ...i, key: n, gramsText: String(Math.round(i.grams)) })));
        setDisclaimer(r.disclaimer);
        setWarnings(r.warnings);
      }
    } catch (e) {
      setError(failText(e));
    } finally {
      setBusy(false);
    }
  };

  const gramsOf = (r: Row) => { const n = Number(r.gramsText.replace(',', '.')); return Number.isFinite(n) && n >= 1 && n <= 5000 ? n : NaN; };
  const usable = (rows ?? []).filter((r) => r.per100g && !Number.isNaN(gramsOf(r)));
  const totalKcal = usable.reduce((s, r) => s + totalsFor(r.per100g!, gramsOf(r)).kcal, 0);

  const addMeal = async () => {
    setSaving(true);
    try {
      await api('/api/nutrition/log/batch', { method: 'POST', body: { date, meal, items: usable.map((x) => batchItemFromMeal(x, gramsOf(x))) } });
      success();
      const macros: Macros = usable.reduce((s, r) => { const x = totalsFor(r.per100g!, gramsOf(r)); return { kcal: s.kcal + x.kcal, proteinG: s.proteinG + x.proteinG, carbsG: s.carbsG + x.carbsG, fatG: s.fatG + x.fatG }; }, { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
      mealStore.pushLog({ name: `${usable.length} item${usable.length === 1 ? '' : 's'} from photo`, macros, items: usable.length });
      notify(`Added ${usable.length} item${usable.length === 1 ? '' : 's'} to ${MEAL_LABELS[meal]}`, 'success');
      router.back();
    } catch (e) {
      notify(errorMessage(e, 'Could not add these items.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const search = () => router.replace({ pathname: '/nutrition/add', params: { date, meal } });
  const alternatives = (
    <View style={{ gap: 8 }}>
      <Button title="Search foods" icon="search" variant="secondary" onPress={search} />
      {mode === 'package' ? <Button title="Enter by hand" icon="create-outline" variant="ghost" onPress={() => setManual(true)} /> : null}
    </View>
  );

  return (
    <Screen keyboard edges={['top', 'bottom']}>
      <Header title={mode === 'package' ? 'Photograph the package' : 'Photo of your meal'} subtitle={`${MEAL_LABELS[meal]} · ${dayLabel(date)}`} onBack={() => router.back()} />

      {manual ? (
        <ManualProductForm barcode={barcode} title="Enter this product by hand" intro="Enter the nutrition information from the label." onProduct={(pr) => { setManual(false); setProduct(pr); }} />
      ) : mode === 'package' && pkg ? (
        <Card>
          <Text v="heading">{pkg.legible ? 'Check what we found' : 'That photo was hard to read'}</Text>
          {pkg.label.warnings.map((w) => <Text key={w} v="small" tone="soft">{w}</Text>)}
          {pkg.candidates.length > 0 ? <Text v="caption" tone="soft">Matching products in the database. Pick one only if it is the same product and size.</Text> : null}
          {pkg.candidates.map((c) => (
            <Button key={c.barcode} title={`${c.name}${c.brand ? ` · ${c.brand}` : ''}`} variant="secondary" onPress={() => setProduct(c)} />
          ))}
          {pkg.draft && (pkg.draft.quality !== 'insufficient' || pkg.draft.name !== 'Unnamed product') ? (
            <Button title={`Use what the label says${pkg.draft.missing.length ? ' (fill in the rest)' : ''}`} icon="checkmark" onPress={() => setProduct(barcode ? { ...pkg.draft!, barcode } : pkg.draft!)} />
          ) : null}
          <Button title="Take another photo" icon="refresh" variant="ghost" onPress={() => setPkg(null)} />
          {alternatives}
        </Card>
      ) : mode === 'meal' && rows ? (
        <View style={{ gap: 12 }}>
          <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 8, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: t.border, backgroundColor: t.surfaceAlt }}>
            <Icon name="warning-outline" size={16} color={t.danger} />
            <Text v="small" style={{ flex: 1 }}>{disclaimer}</Text>
          </View>
          {rows.map((r) => {
            const g = gramsOf(r);
            const tot = r.per100g && !Number.isNaN(g) ? totalsFor(r.per100g, g) : null;
            return (
              <Card key={r.key}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text v="bodyStrong">{r.name}</Text>
                    <Text v="caption" tone="muted">
                      {r.basis === 'database' ? 'REPWISE food database' : r.basis === 'estimated' ? 'AI estimate, not verified' : 'No nutrition values'}{r.confidence === 'low' ? ' · not sure what this is' : ''}
                    </Text>
                  </View>
                  <Button title="Remove" icon="trash-outline" variant="ghost" small onPress={() => setRows((prev) => (prev ?? []).filter((x) => x.key !== r.key))} />
                </View>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-end' }}>
                  <View style={{ flex: 1 }}>
                    <Field label="Amount (g)" value={r.gramsText} keyboardType="decimal-pad" onChangeText={(v) => setRows((prev) => (prev ?? []).map((x) => (x.key === r.key ? { ...x, gramsText: v } : x)))} />
                  </View>
                  <Text style={{ fontFamily: fonts.mono, paddingBottom: 14 }}>{tot ? `${Math.round(tot.kcal)} kcal` : '—'}</Text>
                </View>
              </Card>
            );
          })}
          {warnings.map((w) => <Text key={w} v="small" tone="muted">{w}</Text>)}
          {usable.length < rows.length ? <Text v="small" tone="danger">Items without nutrition values or a valid amount will not be added. Remove them or search for the food.</Text> : null}
          <Text style={{ fontFamily: fonts.mono, fontSize: 18 }}>≈ {Math.round(totalKcal).toLocaleString()} kcal in total</Text>
          <Button title={`Add ${usable.length} item${usable.length === 1 ? '' : 's'} to ${MEAL_LABELS[meal]}`} icon="add" onPress={() => void addMeal()} loading={saving} disabled={saving || usable.length === 0} />
          <Button title="Retake" icon="refresh" variant="secondary" onPress={() => setRows(null)} />
          <Button title="Search instead" icon="search" variant="ghost" onPress={search} />
        </View>
      ) : (
        <>
          <PhotoCapture mode={mode} busy={busy} onPhoto={(b) => void analyse(b)} />
          {error ? <Card><Text v="small" tone="danger" accessibilityRole="alert">{error}</Text>{alternatives}</Card> : alternatives}
        </>
      )}

      {product ? (
        <ProductSheet
          key={product.barcode || product.name}
          product={product}
          date={date}
          meal={meal}
          onClose={() => setProduct(null)}
          onLogged={(macros, name) => { mealStore.pushLog({ name, macros, items: 1 }); notify(`Added ${name} to ${MEAL_LABELS[meal]}`, 'success'); router.back(); }}
        />
      ) : null}
    </Screen>
  );
}

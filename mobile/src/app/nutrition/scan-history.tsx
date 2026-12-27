import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useApp } from '@/state/AppContext';
import { api, errorMessage } from '@/lib/api';
import { fonts, useTheme } from '@/theme';
import { Button, Card, ConfirmSheet, Divider, EmptyState, ErrorBanner, Header, Icon, Loading, Screen, Segmented, Text, tap } from '@/components/ui';
import { ProScreenGate, useProLock } from '@/components/nutritionLocked';
import { dayLabel, fmtNum } from '@/components/nutritionUi';
import { ProductSheet, ProductThumb } from '@/components/nutrition/ProductSheet';
import { mealStore } from '@/components/nutrition/mealStore';
import { defaultMealForHour } from '@shared/utils/barcodeClient.ts';
import { todayLocal } from '@shared/utils/nutritionMath';
import { MEAL_LABELS, MEAL_TYPES } from '@shared/types/nutrition';
import type { Macros, MealType, ScannedProductRecord } from '@shared/types/nutrition';

const isMeal = (m: unknown): m is MealType => typeof m === 'string' && (MEAL_TYPES as string[]).includes(m);

export default function ScanHistoryScreen() {
  return <ProScreenGate title="Scanned products" description="Your scanned product library and history, ready to add to your log."><ScanHistoryInner /></ProScreenGate>;
}

function ScanHistoryInner() {
  const t = useTheme();
  const lock = useProLock();
  const { notify } = useApp();
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayLocal();
  const meal: MealType = isMeal(params.meal) ? params.meal : defaultMealForHour(new Date().getHours());

  const [sort, setSort] = useState<'recent' | 'frequent'>('recent');
  const [scans, setScans] = useState<ScannedProductRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<ScannedProductRecord | null>(null);
  const [del, setDel] = useState<ScannedProductRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState({ count: 0, kcal: 0 });
  const reqId = React.useRef(0);

  const load = useCallback(async (s: 'recent' | 'frequent', quiet = false) => {
    const id = ++reqId.current;
    if (!quiet) setScans(null);
    try {
      const r = await api<{ scans: ScannedProductRecord[] }>(`/api/nutrition/scans?sort=${s}`);
      if (id !== reqId.current) return;
      setScans(r.scans);
      setError(null);
    } catch (err) {
      if (id !== reqId.current) return;
      if (lock(err)) return;
      setError(errorMessage(err, 'Could not load your scanned products.'));
    }
  }, [lock]);

  // Reload on focus (a scan on the previous screen may have added products) and when the sort changes.
  useFocusEffect(useCallback(() => { void load(sort, true); }, [sort, load]));

  const changeSort = (s: 'recent' | 'frequent') => { setSort(s); void load(s); };

  const remove = async () => {
    if (!del) return;
    setBusy(true);
    try {
      await api(`/api/nutrition/scans/${encodeURIComponent(del.barcode)}`, { method: 'DELETE' });
      setScans((p) => (p ? p.filter((x) => x.barcode !== del.barcode) : p));
      notify('Product removed', 'success');
    } catch (err) {
      if (!lock(err)) notify(errorMessage(err, 'Could not remove this product.'), 'error');
    } finally {
      setBusy(false);
      setDel(null);
    }
  };

  const logged = (macros: Macros, name: string) => {
    mealStore.pushLog({ name, macros, items: 1 });
    setAdded((a) => ({ count: a.count + 1, kcal: a.kcal + macros.kcal }));
    notify(`Added ${name} to ${MEAL_LABELS[meal]}`, 'success');
    setOpen(null);
  };

  return (
    <Screen
      edges={['top', 'bottom']}
      onRefresh={() => load(sort, true)}
      footer={added.count > 0 ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.surface, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text v="bodyStrong">{added.count} item{added.count === 1 ? '' : 's'} added</Text>
            <Text v="small" tone="muted">{fmtNum(added.kcal)} kcal to {MEAL_LABELS[meal].toLowerCase()}</Text>
          </View>
          <Button title="Done" icon="checkmark" onPress={() => router.back()} />
        </View>
      ) : null}
    >
      <Header title="Scanned products" subtitle={`Adds to ${MEAL_LABELS[meal]} · ${dayLabel(date)}`} onBack={() => router.back()} />
      <Segmented options={[{ value: 'recent', label: 'Recent' }, { value: 'frequent', label: 'Most scanned' }]} value={sort} onChange={(v) => changeSort(v as 'recent' | 'frequent')} />
      <ErrorBanner message={error} onRetry={() => load(sort)} />

      {scans === null && !error ? (
        <View style={{ height: 200 }}><Loading label="Loading scanned products…" /></View>
      ) : scans && scans.length === 0 ? (
        <EmptyState
          icon="barcode-outline"
          title="No scanned products yet"
          body="Scan a barcode and the product is saved here, so next time it takes one tap."
          action={{ label: 'Scan a barcode', onPress: () => router.replace({ pathname: '/nutrition/scan', params: { date, meal } }) }}
        />
      ) : scans ? (
        <Card style={{ paddingVertical: 6 }}>
          {scans.map((r, i) => (
            <React.Fragment key={r.barcode}>
              {i > 0 ? <Divider /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Pressable
                  onPress={() => { tap(); setOpen(r); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${r.product.name}, scanned ${r.scanCount} time${r.scanCount === 1 ? '' : 's'}`}
                  style={({ pressed }) => ({ flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}
                >
                  <ProductThumb url={r.product.imageUrl} name={r.product.name} size={46} />
                  <View style={{ flex: 1 }}>
                    <Text v="bodyStrong" numberOfLines={2}>{r.product.name}</Text>
                    <Text v="small" tone="muted" numberOfLines={1}>{r.product.brand ? `${r.product.brand} · ` : ''}{fmtNum(r.product.per100g.kcal)} kcal / 100 g</Text>
                  </View>
                  <View style={{ borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 }}>
                    <Text style={{ fontFamily: fonts.mono, fontSize: 12 }}>×{r.scanCount}</Text>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => { tap(); setDel(r); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${r.product.name} from scanned products`}
                  hitSlop={6}
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name="trash-outline" size={19} color={t.muted} />
                </Pressable>
              </View>
            </React.Fragment>
          ))}
        </Card>
      ) : null}

      {open ? (
        <ProductSheet key={open.barcode} product={open.product} record={open} date={date} meal={meal} onClose={() => setOpen(null)} onLogged={logged} />
      ) : null}
      <ConfirmSheet
        visible={!!del}
        title="Remove this product?"
        body={del ? `“${del.product.name}” will be removed from your scanned products. Past diary entries keep their numbers.` : undefined}
        confirmLabel="Remove"
        destructive
        loading={busy}
        onConfirm={remove}
        onClose={() => setDel(null)}
      />
    </Screen>
  );
}

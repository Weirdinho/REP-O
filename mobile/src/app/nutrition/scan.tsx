import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Pressable, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '@/state/AppContext';
import { ApiError, api } from '@/lib/api';
import { radius, useTheme } from '@/theme';
import { Button, Card, Field, Header, Icon, Loading, Screen, Text, success, tap } from '@/components/ui';
import { dayLabel, fmtNum } from '@/components/nutritionUi';
import { ProductSheet } from '@/components/nutrition/ProductSheet';
import { ManualProductForm } from '@/components/nutrition/ManualProductForm';
import { mealStore } from '@/components/nutrition/mealStore';
import { DuplicateGuard, defaultMealForHour, describeLookupError, validateBarcodeInput, type LookupProblem } from '@shared/utils/barcodeClient.ts';
import { normalizeBarcode, type NormalizedBarcode } from '@shared/utils/barcode.ts';
import { todayLocal } from '@shared/utils/nutritionMath';
import { MEAL_LABELS, MEAL_TYPES } from '@shared/types/nutrition';
import type { BarcodeLookupResponse, BarcodeProduct, Macros, MealType } from '@shared/types/nutrition';

const isMeal = (m: unknown): m is MealType => typeof m === 'string' && (MEAL_TYPES as string[]).includes(m);

type Step =
  | { id: 'scan' }
  | { id: 'lookup'; code: string }
  | { id: 'product'; product: BarcodeProduct }
  | { id: 'new'; barcode: string; title: string; intro: string }
  | { id: 'notfound'; barcode: string; insufficient: boolean }
  | { id: 'error'; code: string; problem: LookupProblem };

export default function ScanScreen() {
  return <ScanScreenInner />;
}

function ScanScreenInner() {
  const t = useTheme();
  const { notify } = useApp();
  const params = useLocalSearchParams<{ date?: string; meal?: string }>();
  const date = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : todayLocal();
  const meal: MealType = isMeal(params.meal) ? params.meal : defaultMealForHour(new Date().getHours());

  const [step, setStep] = useState<Step>({ id: 'scan' });
  const [added, setAdded] = useState({ count: 0, kcal: 0 });
  const [manualCode, setManualCode] = useState('');
  const [manualTried, setManualTried] = useState(false);
  const [lookupNonce, setLookupNonce] = useState(0);

  const toCode = (c: NormalizedBarcode) => { setStep({ id: 'lookup', code: c.code }); };

  // Look the code up whenever a lookup step starts.
  useEffect(() => {
    if (step.id !== 'lookup') return;
    let cancelled = false;
    api<BarcodeLookupResponse>(`/api/food/barcode/${encodeURIComponent(step.code)}`)
      .then((r) => {
        if (cancelled) return;
        if (r.found && r.product) setStep({ id: 'product', product: r.product });
        else setStep({ id: 'notfound', barcode: r.barcode || step.code, insufficient: r.reason === 'insufficient' });
      })
      .catch((err) => {
        if (cancelled) return;
        // A request that never reached the server has no HTTP status.
        const problem = describeLookupError(err instanceof ApiError && err.network ? null : err, true);
        setStep({ id: 'error', code: step.code, problem });
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.id === 'lookup' ? step.code : '', step.id, lookupNonce]);

  const manual = validateBarcodeInput(manualCode, manualTried);
  const submitManual = () => {
    setManualTried(true);
    const r = validateBarcodeInput(manualCode, true);
    if (r.status === 'valid' && r.barcode) { success(); setManualCode(''); setManualTried(false); toCode(r.barcode); }
  };

  const logged = (macros: Macros, name: string) => {
    mealStore.pushLog({ name, macros, items: 1 });
    setAdded((a) => ({ count: a.count + 1, kcal: a.kcal + macros.kcal }));
    notify(`Added ${name} to ${MEAL_LABELS[meal]}`, 'success');
    setStep({ id: 'scan' });
  };

  const scanning = step.id === 'scan';

  return (
    <Screen
      keyboard
      edges={['top', 'bottom']}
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
      <Header
        title="Scan barcode"
        subtitle={`${MEAL_LABELS[meal]} · ${dayLabel(date)}`}
        onBack={() => router.back()}
        right={<Button title="History" icon="time-outline" variant="ghost" small onPress={() => router.push({ pathname: '/nutrition/scan-history', params: { date, meal } })} />}
      />

      {scanning ? <ScannerPanel onCode={toCode} /> : null}

      {step.id === 'lookup' ? (
        <Card><View style={{ height: 160 }}><Loading label={`Looking up ${step.code}…`} /></View></Card>
      ) : null}

      {step.id === 'product' ? (
        <Card>
          <Text v="heading">{step.product.name}</Text>
          <Text v="small" tone="muted">Choose the amount in the sheet, then add it to your log.</Text>
          <Button title="Scan another" icon="scan-outline" variant="secondary" onPress={() => setStep({ id: 'scan' })} />
        </Card>
      ) : null}

      {step.id === 'notfound' ? (
        <Card>
          <View accessibilityRole="alert" style={{ gap: 6 }}>
            <Text v="heading">{step.insufficient ? 'This barcode has almost no nutrition data' : 'We could not find this product'}</Text>
            <Text v="small" tone="muted">
              {step.insufficient ? 'The databases know the barcode but not its nutrition.' : 'The product databases we check do not have this barcode yet.'} Pick another way to add it. Barcode {step.barcode}.
            </Text>
          </View>
          <Button title="Photograph the package" icon="camera" onPress={() => router.push({ pathname: '/nutrition/photo', params: { date, meal, mode: 'package', barcode: step.barcode } })} />
          <Button title="Search foods" icon="search" variant="secondary" onPress={() => router.replace({ pathname: '/nutrition/add', params: { date, meal } })} />
          <Button title="Enter by hand" icon="create-outline" variant="secondary" onPress={() => setStep({ id: 'new', barcode: step.barcode, title: 'Enter this product by hand', intro: 'Enter the nutrition information from the label.' })} />
          <Button title="Scan another" icon="scan-outline" variant="ghost" onPress={() => setStep({ id: 'scan' })} />
        </Card>
      ) : null}

      {step.id === 'new' ? (
        <>
          <ManualProductForm barcode={step.barcode} title={step.title} intro={step.intro} onProduct={(product) => setStep({ id: 'product', product })} />
          <Button title="Scan another" icon="scan-outline" variant="ghost" onPress={() => setStep({ id: 'scan' })} />
        </>
      ) : null}

      {step.id === 'error' ? (
        <Card>
          <View accessibilityRole="alert" style={{ gap: 8, alignItems: 'center' }}>
            <Icon name="cloud-offline-outline" size={30} color={t.muted} />
            <Text v="bodyStrong" style={{ textAlign: 'center' }}>{step.problem.message}</Text>
          </View>
          {step.problem.kind !== 'invalid' && step.problem.kind !== 'pro' ? (
            <Button title="Try again" icon="refresh" variant="secondary" onPress={() => { setStep({ id: 'lookup', code: step.code }); setLookupNonce((n) => n + 1); }} />
          ) : null}
          <Button title="Photograph the package" icon="camera" variant="secondary" onPress={() => router.push({ pathname: '/nutrition/photo', params: { date, meal, mode: 'package', barcode: step.code } })} />
          <Button title="Search foods" icon="search" variant="secondary" onPress={() => router.replace({ pathname: '/nutrition/add', params: { date, meal } })} />
          {step.problem.offerManual ? (
            <Button
              title="Enter nutrition by hand"
              icon="create-outline"
              onPress={() => setStep({ id: 'new', barcode: step.code, title: 'Enter this product by hand', intro: 'Enter the nutrition information from the label. It is saved to your own products.' })}
            />
          ) : null}
          <Button title="Scan another" icon="scan-outline" variant="ghost" onPress={() => setStep({ id: 'scan' })} />
        </Card>
      ) : null}

      {/* Always available: type the digits printed under the barcode. */}
      {step.id === 'scan' || step.id === 'error' ? (
        <Card>
          <Text v="heading">Enter barcode manually</Text>
          <Field
            label="Digits under the barcode"
            value={manualCode}
            onChangeText={(v) => { setManualCode(v.replace(/[^0-9\s-]/g, '')); setManualTried(false); }}
            keyboardType="number-pad"
            maxLength={17}
            returnKeyType="search"
            onSubmitEditing={submitManual}
            placeholder="e.g. 3017620422003"
            accessibilityLabel="Barcode digits"
            error={manual.status === 'invalid' || (manualTried && manual.status === 'typing') ? manual.message : manualTried && manual.status === 'empty' ? 'Enter the digits printed under the barcode.' : null}
            hint={manual.status === 'valid' ? undefined : manual.status === 'typing' ? manual.message : '8, 12 or 13 digits'}
            right={manual.status === 'valid' ? <Ionicons name="checkmark-circle" size={22} color={t.success} accessibilityLabel="Valid barcode" /> : undefined}
          />
          <Button title="Look up" icon="search" onPress={submitManual} disabled={manual.status !== 'valid'} />
        </Card>
      ) : null}

      {step.id === 'product' ? (
        <ProductSheet
          key={step.product.barcode}
          product={step.product}
          date={date}
          meal={meal}
          onClose={() => setStep({ id: 'scan' })}
          onLogged={logged}
          onSaved={(name) => { notify(`${name} saved to your scanned products`, 'success'); setStep({ id: 'scan' }); }}
        />
      ) : null}
    </Screen>
  );
}

/* ------------------------------ camera panel ------------------------------ */

const ScannerPanel: React.FC<{ onCode: (c: NormalizedBarcode) => void }> = ({ onCode }) => {
  const t = useTheme();
  const [permission, requestPermission, refreshPermission] = useCameraPermissions();
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [torch, setTorch] = useState(false);
  const [hint, setHint] = useState('');
  const [cameraError, setCameraError] = useState(false);
  const [mountKey, setMountKey] = useState(0);
  const guard = useRef(new DuplicateGuard(1500));
  const handled = useRef(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The camera exists only while this screen is focused and the app is in the foreground.
  useFocusEffect(useCallback(() => {
    setFocused(true);
    handled.current = false;
    guard.current.reset();
    return () => { setFocused(false); setTorch(false); };
  }, []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      setAppActive(s === 'active');
      if (s === 'active') void refreshPermission();
    });
    return () => sub.remove();
  }, [refreshPermission]);
  useEffect(() => () => { if (hintTimer.current) clearTimeout(hintTimer.current); }, []);

  const showHint = (msg: string) => {
    setHint(msg);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(''), 3500);
  };

  const onScanned = (e: { type: string; data: string }) => {
    if (handled.current) return;
    if (!guard.current.accept(`${e.type}:${e.data}`, Date.now())) return;
    const code = normalizeBarcode(e.data, e.type);
    if (!code) { showHint('That is not a valid food barcode. Hold steady and try again.'); return; }
    handled.current = true;
    success();
    onCode(code);
  };

  const explain = (
    <Text v="small" tone="muted">
      The camera is used only to read the barcode. Nothing is recorded or uploaded; only the number is sent to look up the product.
    </Text>
  );

  if (!permission) {
    return <Card><View style={{ height: 120 }}><Loading label="Checking camera access…" /></View></Card>;
  }

  if (!permission.granted) {
    const blocked = !permission.canAskAgain && permission.status === 'denied';
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name={blocked ? 'videocam-off-outline' : 'camera-outline'} size={24} color={t.accentText} />
          <Text v="heading" style={{ flex: 1 }}>{blocked ? 'Camera access is off' : 'Scan with your camera'}</Text>
        </View>
        {explain}
        {blocked ? (
          <>
            <Text v="small" tone="soft">Camera access is turned off for REPWISE. You can switch it on in Settings, or type the barcode below.</Text>
            <Button title="Open Settings" icon="settings-outline" onPress={() => { void Linking.openSettings(); }} />
          </>
        ) : (
          <>
            {permission.status === 'denied' ? <Text v="small" tone="soft">Camera access was declined. You can allow it now, or type the barcode below.</Text> : null}
            <Button title="Allow camera" icon="camera" onPress={() => { void requestPermission(); }} />
          </>
        )}
      </Card>
    );
  }

  const active = focused && appActive;
  return (
    <View style={{ gap: 10 }}>
      <View
        style={{ height: 300, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000', borderWidth: 1, borderColor: t.border }}
        accessible
        accessibilityLabel="Camera viewfinder. Point the camera at a food barcode."
      >
        {active && !cameraError ? (
          <CameraView
            key={mountKey}
            style={{ flex: 1 }}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
            onBarcodeScanned={onScanned}
            onMountError={() => setCameraError(true)}
          />
        ) : null}
        {active && !cameraError ? (
          <>
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: '80%', height: '48%', borderRadius: 14, borderWidth: 2, borderColor: t.accent }} />
            </View>
            <Pressable
              onPress={() => { tap(); setTorch((v) => !v); }}
              accessibilityRole="button"
              accessibilityLabel={torch ? 'Turn torch off' : 'Turn torch on'}
              accessibilityState={{ selected: torch }}
              style={({ pressed }) => ({ position: 'absolute', top: 10, right: 10, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: torch ? t.accent : 'rgba(0,0,0,0.55)', opacity: pressed ? 0.7 : 1 })}
            >
              <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={22} color={torch ? t.onAccent : '#fff'} />
            </Pressable>
            <View pointerEvents="none" style={{ position: 'absolute', left: 12, right: 12, bottom: 10, alignItems: 'center' }}>
              <Text v="small" style={{ color: '#fff', textAlign: 'center', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' }}>
                {hint || 'Point at the barcode'}
              </Text>
            </View>
          </>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 10 }}>
            {cameraError ? (
              <>
                <Icon name="alert-circle-outline" size={28} color="#fff" />
                <Text v="small" style={{ color: '#fff', textAlign: 'center' }}>The camera could not start. Another app may be using it.</Text>
                <Button title="Try again" icon="refresh" small variant="secondary" onPress={() => { setCameraError(false); setMountKey((k) => k + 1); }} />
              </>
            ) : (
              <Text v="small" style={{ color: '#9a9a9a' }}>Camera paused</Text>
            )}
          </View>
        )}
      </View>
      {explain}
    </View>
  );
};

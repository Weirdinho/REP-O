/**
 * App-wide state for the REPWISE mobile app. Mirrors the website's AppContext, backed by the
 * same REST API: nothing is stored locally except the sign-in token and display preferences.
 */
import { AccessibilityInfo, AppState, useColorScheme } from 'react-native';
import { changeCount, dropAnswers, forgetAfter, keepAnswers, loadAnswers } from '@shared/utils/answers';
import { UNDO_MS, onRemovals, pendingRemovals, removeLater, sendRemovals, undoRemoval } from '@shared/utils/removals';
import { clearSnapshot, isUnreachable, loadSnapshot, saveAccount, saveLibrary, type AccountSnapshot, type SnapshotStore } from '@shared/utils/offlineSnapshot';
import { setUnits } from '@shared/utils/units';
import { syncPushRegistration, unregisterPush } from '@/lib/push';
import { identifyPurchaser } from '@/lib/purchases';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  api,
  ApiError,
  errorMessage,
  setAdminToken,
  setUnauthorizedHandler,
  setUserToken,
} from '@/lib/api';
import { loadPref, loadToken, saveToken, savePref, loadRaw, removeRaw, saveRawStrict } from '@/lib/storage';
import type {
  BodyMeasurement,
  ContentVideo,
  Exercise,
  PersonalRecord,
  PlatformSettings,
  PricingConfig,
  User,
  WorkoutPlan,
  WorkoutSession,
} from '@shared/types/repwise';

export interface ToastItem {
  id: string;
  title: string;
  tone: 'success' | 'info' | 'error';
  action?: { label: string; run: () => void };
  /** A deletion that can still be taken back; the message stays as long as that is possible. */
  removal?: string;
}

/** Something that was just taken off the screen. */
export interface RemovalWish {
  /** What to DELETE. */
  path: string;
  /** Addresses whose answers contain it. */
  affects: RegExp;
  /** Puts it back on the screen: after Undo, or when the server refused. */
  restore: () => void;
  failedText: string;
  /** After the server confirmed. */
  done?: () => void;
}

export type BootState = 'loading' | 'ready' | 'offline';

export { DEFAULT_PRICING } from '@shared/data/pricing';
import { DEFAULT_PRICING } from '@shared/data/pricing';
import { DEFAULT_PLAN_LIMITS, type PlanLimits } from '@shared/data/planFeatures';

const DEFAULT_INTEGRATIONS: PlatformSettings['integrations'] = {
  geminiConfigured: false,
  stripeConfigured: false,
  paystackConfigured: false,
  ttsConfigured: false,
  videoRendererConfigured: false,
  googleAuthConfigured: false,
  emailConfigured: false,
  databaseMode: 'mongodb',
};

interface AppContextValue {
  boot: BootState;
  retryBoot: () => void;
  theme: 'dark' | 'light';
  themeChoice: ThemeChoice;
  setThemeChoice: (c: ThemeChoice) => void;
  toggleTheme: () => void;
  user: User | null;
  setUser: (u: User | null) => void;
  /** Store a freshly issued token (login, sign-up, Google) and load the account's data. */
  signIn: (token: string, user: User) => Promise<void>;
  signOut: () => Promise<void>;
  exercises: Exercise[];
  plans: WorkoutPlan[];
  setPlans: React.Dispatch<React.SetStateAction<WorkoutPlan[]>>;
  sessions: WorkoutSession[];
  setSessions: React.Dispatch<React.SetStateAction<WorkoutSession[]>>;
  personalRecords: PersonalRecord[];
  setPersonalRecords: React.Dispatch<React.SetStateAction<PersonalRecord[]>>;
  measurements: BodyMeasurement[];
  setMeasurements: React.Dispatch<React.SetStateAction<BodyMeasurement[]>>;
  videos: ContentVideo[];
  setVideos: React.Dispatch<React.SetStateAction<ContentVideo[]>>;
  favoriteVideoIds: string[];
  setFavoriteVideoIds: React.Dispatch<React.SetStateAction<string[]>>;
  pricing: PricingConfig;
  /** The Free and Pro limits the server enforces. */
  planLimits: PlanLimits;
  integrations: PlatformSettings['integrations'];
  featuredPlan: WorkoutPlan | null;
  /** Plan being trained right now (set while the active-workout screen is open). */
  activePlan: WorkoutPlan | null;
  setActivePlan: (p: WorkoutPlan | null) => void;
  toasts: ToastItem[];
  notify: (title: string, tone?: ToastItem['tone'], action?: ToastItem['action']) => void;
  dismissToast: (id: string) => void;
  /** Call after taking something off the screen: shows a message with Undo and tells the server when the time is over. */
  removeWithUndo: (title: string, r: RemovalWish) => void;
  /** updating: on screen is the copy from the last visit, newer data is on its way. offline: the server does not answer. */
  freshness: 'live' | 'updating' | 'offline';
  refreshPublic: () => Promise<void>;
  refreshUserData: () => Promise<void>;
  /** Re-read the signed-in user (e.g. after payment or profile change). */
  refreshUser: () => Promise<User | null>;
}

export type ThemeChoice = 'system' | 'dark' | 'light';

const deviceStore: SnapshotStore = { get: loadRaw, set: saveRawStrict, remove: async (k) => void (await removeRaw(k)) };

const Ctx = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [boot, setBoot] = useState<BootState>('loading');
  const [themeChoice, setChoice] = useState<ThemeChoice>('dark');
  const device = useColorScheme();
  const theme: 'dark' | 'light' = themeChoice === 'system' ? (device === 'light' ? 'light' : 'dark') : themeChoice;
  const [accountUser, setUser] = useState<User | null>(null);
  // True from the moment sign-out starts until the account is cleared, so the signed-in screens vanish at once.
  const [signingOut, setSigningOut] = useState(false);
  const user = signingOut ? null : accountUser;
  setUnits(user?.profile.units); // before any child renders, so every number on screen uses the account's units
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [personalRecords, setPersonalRecords] = useState<PersonalRecord[]>([]);
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [videos, setVideos] = useState<ContentVideo[]>([]);
  const [favoriteVideoIds, setFavoriteVideoIds] = useState<string[]>([]);
  const [pricing, setPricing] = useState<PricingConfig>(DEFAULT_PRICING);
  const [planLimits, setPlanLimits] = useState<PlanLimits>(DEFAULT_PLAN_LIMITS);
  const [integrations, setIntegrations] = useState(DEFAULT_INTEGRATIONS);
  const [featuredPlan, setFeaturedPlan] = useState<WorkoutPlan | null>(null);
  const [activePlan, setActivePlan] = useState<WorkoutPlan | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [bootNonce, setBootNonce] = useState(0);

  const dismissToast = useCallback((id: string) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  const notify = useCallback((title: string, tone: ToastItem['tone'] = 'info', action?: ToastItem['action']) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.filter((t) => t.title !== title || t.removal).slice(-2), { id, title, tone, ...(action ? { action } : {}) }]); // said again, it replaces itself
    setTimeout(() => dismissToast(id), action ? 9000 : tone === 'error' ? 6000 : 3800);
  }, [dismissToast]);

  // ---- Deleting with a way back (@shared/utils/removals) ----
  const reader = useRef(false); // finding the Undo button takes longer with a screen reader
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((v) => { reader.current = v; }).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', (v) => { reader.current = v; });
    return () => sub.remove();
  }, []);
  const removeWithUndo = useCallback((title: string, r: RemovalWish) => {
    const id = removeLater({
      affects: r.affects,
      restore: r.restore,
      commit: async () => { await api(r.path, { method: 'DELETE' }); r.done?.(); },
      failed: (err) => notify(err instanceof ApiError && err.status ? err.message : r.failedText, 'error'),
    }, reader.current ? UNDO_MS * 3 : UNDO_MS);
    forgetAfter(r.path); // remembered answers still contain it
    setToasts((prev) => [...prev.slice(-2), { id, title, tone: 'info', removal: id, action: { label: 'Undo', run: () => { undoRemoval(id); } } }]);
    AccessibilityInfo.announceForAccessibility(`${title} Undo is available.`);
  }, [notify]);
  useEffect(() => onRemovals(() => { const left = pendingRemovals(); setToasts((prev) => (prev.some((t) => t.removal && !left.includes(t.removal)) ? prev.filter((t) => !t.removal || left.includes(t.removal)) : prev)); }), []);
  // Leaving the app must not lose a deletion: it may be closed without another chance to send it.
  useEffect(() => { const sub = AppState.addEventListener('change', (s) => { if (s !== 'active') void sendRemovals(true); }); return () => sub.remove(); }, []);

  const setThemeChoice = useCallback((c: ThemeChoice) => {
    setChoice(c);
    void savePref('theme', c);
  }, []);
  const toggleTheme = useCallback(() => setThemeChoice(theme === 'dark' ? 'light' : 'dark'), [theme, setThemeChoice]);

  const refreshPublic = useCallback(async () => {
    const [cfg, ex, content] = await Promise.all([
      api<{ pricing: PricingConfig; planLimits?: PlanLimits; integrations: PlatformSettings['integrations']; featuredPlan: WorkoutPlan | null }>(
        '/api/public/config',
      ),
      api<{ exercises: Exercise[] }>('/api/exercises'),
      api<{ videos: ContentVideo[]; favoriteIds: string[] }>('/api/content'),
    ]);
    setPricing(cfg.pricing);
    if (cfg.planLimits) setPlanLimits(cfg.planLimits);
    setIntegrations(cfg.integrations);
    setFeaturedPlan(cfg.featuredPlan);
    setExercises(ex.exercises);
    setVideos(content.videos);
    setFavoriteVideoIds(content.favoriteIds);
  }, []);

  // Keep this phone registered to whoever is signed in (only if permission was already granted; never prompts).
  useEffect(() => {
    if (user) void syncPushRegistration();
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loaded = useRef(false); // true once the account's data really came from the server
  const again = useRef(false), refreshRef = useRef<() => Promise<void>>(async () => undefined);
  const refreshUserData = useCallback(async () => {
    try {
      const before = changeCount();
      const [p, w, prog, content] = await Promise.all([
        api<{ plans: WorkoutPlan[] }>('/api/plans'),
        api<{ sessions: WorkoutSession[]; personalRecords: PersonalRecord[] }>('/api/workouts'),
        api<{ measurements: BodyMeasurement[] }>('/api/progress?sessions=0'),
        api<{ videos: ContentVideo[]; favoriteIds: string[] }>('/api/content'),
      ]);
      // Something was saved or deleted while these answers were on their way: they may not know about it, so ask once more.
      if (changeCount() !== before && !again.current) { again.current = true; try { await refreshRef.current(); } finally { again.current = false; } return; }
      setPlans(p.plans);
      setSessions(w.sessions);
      setPersonalRecords(w.personalRecords);
      setMeasurements(prog.measurements);
      loaded.current = true;
      setVideos(content.videos);
      setFavoriteVideoIds(content.favoriteIds);
    } catch (err) {
      notify(errorMessage(err, 'Some of your data could not be loaded.'), 'error', { label: 'Try again', run: () => void refreshRef.current() });
    }
  }, [notify]);
  refreshRef.current = refreshUserData;

  const refreshUser = useCallback(async () => {
    try {
      const me = await api<{ user: User | null }>('/api/auth/me');
      setUser(me.user);
      return me.user;
    } catch {
      return null;
    }
  }, []);

  const [stale, setStale] = useState(false), [updating, setUpdating] = useState(false);
  const accountId = accountUser?.id;
  useEffect(() => (accountId ? keepAnswers(deviceStore, accountId) : undefined), [accountId]);
  const clearAccount = useCallback(() => {
    setStale(false);
    setUpdating(false);
    void dropAnswers(deviceStore);
    loaded.current = false;
    void clearSnapshot(deviceStore);
    setUserToken(null);
    setAdminToken(null);
    setUser(null);
    setPlans([]);
    setSessions([]);
    setPersonalRecords([]);
    setMeasurements([]);
    setActivePlan(null);
    setFavoriteVideoIds([]);
  }, []);

  /** The sign-out still talking to the server, if any. A new sign-in waits for it so it cannot be wiped by the old one finishing late. */
  const pendingSignOut = useRef<Promise<void> | null>(null);
  const signOut = useCallback(async () => {
    setSigningOut(true);
    const run = (async () => {
      await sendRemovals(true);
      await unregisterPush(); // while the token still identifies the account
      try {
        await api('/api/auth/logout', { method: 'POST' });
      } catch {
        // the token is dropped locally either way
      }
      await saveToken(null);
      clearAccount();
      setSigningOut(false);
    })();
    pendingSignOut.current = run;
    await run;
    if (pendingSignOut.current === run) pendingSignOut.current = null;
    try {
      await refreshPublic();
    } catch {
      // ignore
    }
  }, [clearAccount, refreshPublic]);

  const signIn = useCallback(
    async (token: string, u: User) => {
      await pendingSignOut.current;
      await saveToken(token);
      setUserToken(token);
      setUser(u);
      await refreshUserData();
    },
    [refreshUserData],
  );

  // Tie store purchases made on this device to the signed-in account (no-op without store keys or in Expo Go).
  const purchaserId = user?.id ?? null;
  useEffect(() => {
    void identifyPurchaser(purchaserId);
  }, [purchaserId]);

  // A rejected token (expired, revoked, password changed elsewhere) signs the person out cleanly.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      void saveToken(null);
      clearAccount();
      notify('Your session has ended. Please sign in again.', 'info');
    });
    return () => setUnauthorizedHandler(null);
  }, [clearAccount, notify]);

  // ---- Opening without a connection: keep a copy on this phone, and go back to live data as soon as the server answers. ----
  useEffect(() => { if (exercises.length && !stale) void saveLibrary(deviceStore, exercises); }, [exercises, stale]);
  useEffect(() => {
    if (!user || !loaded.current || stale) return;
    // Soon after a change, and at once when the app is left: the next launch starts from this.
    const save = () => void saveAccount(deviceStore, { user, plans, sessions, personalRecords, measurements });
    let id: ReturnType<typeof setTimeout> | null = setTimeout(() => { id = null; save(); }, 300);
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'active' && id) { clearTimeout(id); id = null; save(); } });
    return () => { if (id) clearTimeout(id); sub.remove(); };
  }, [user, plans, sessions, personalRecords, measurements, stale]);
  useEffect(() => {
    if (!stale) return;
    let busy = false;
    const retry = async () => {
      if (busy) return;
      busy = true;
      try {
        const me = await api<{ user: User | null }>('/api/auth/me');
        if (me.user) {
          setUser(me.user);
          await Promise.all([refreshPublic(), refreshUserData()]);
          setStale(false);
          notify('Back online. Everything is up to date.', 'success');
        } else {
          await saveToken(null);
          clearAccount();
          notify('Your session has ended. Please sign in again.', 'info');
        }
      } catch {
        // still offline
      } finally {
        busy = false;
      }
    };
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void retry(); });
    const id = setInterval(retry, 30_000);
    return () => { sub.remove(); clearInterval(id); };
  }, [stale, notify, clearAccount, refreshPublic, refreshUserData]);

  const bootRan = useRef(0);
  useEffect(() => {
    if (bootRan.current === bootNonce + 1) return;
    bootRan.current = bootNonce + 1;
    let cancelled = false;
    const showSaved = (saved: AccountSnapshot & { exercises: Exercise[] }) => {
      setExercises(saved.exercises);
      setPlans(saved.plans);
      setSessions(saved.sessions);
      setPersonalRecords(saved.personalRecords);
      setMeasurements(saved.measurements);
      setUser(saved.user);
    };
    (async () => {
      let early = false;
      setBoot('loading');
      const savedTheme = await loadPref('theme');
      if (!cancelled && (savedTheme === 'light' || savedTheme === 'system')) setChoice(savedTheme);
      try {
        const token = await loadToken();
        if (token) setUserToken(token);
        // Somebody who was here before sees their last visit at once; the answers below replace it. A server that has to wake up is not waited for.
        const last = token ? await loadSnapshot(deviceStore) : null;
        if (last && !cancelled) {
          await loadAnswers(deviceStore, last.user.id);
          showSaved(last);
          setUpdating(true);
          setBoot('ready');
          early = true;
        }
        // Asked for at the same time, so the slowest answer decides, not the sum of all of them.
        const publicData = refreshPublic();
        publicData.catch(() => undefined);
        if (token) {
          try {
            const me = await api<{ user: User | null }>('/api/auth/me');
            if (me.user) {
              if (!cancelled) setUser(me.user);
              if (!early) await loadAnswers(deviceStore, me.user.id);
              await Promise.all([publicData, refreshUserData()]);
              if (!cancelled) setUpdating(false);
            } else {
              // Expired, or signed out from another device.
              await saveToken(null);
              if (!cancelled) clearAccount(); // nothing of the last visit stays
              if (!cancelled) notify('Your session has ended. Please sign in again.', 'info');
            }
          } catch (err) {
            if (isUnreachable(err)) throw err; // no connection, or the server is down: the sign-in stays
            await saveToken(null);
            if (!cancelled) clearAccount();
          }
        }
        await publicData;
        if (!cancelled) setBoot('ready');
      } catch {
        if (cancelled) return;
        if (!early) return setBoot('offline'); // no saved copy either
        setUpdating(false);
        setStale(true);
        notify('You are offline. This is your data from the last visit; workouts you finish now are saved and sent later.', 'info');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bootNonce, notify, refreshPublic, refreshUserData, clearAccount]);

  const retryBoot = useCallback(() => setBootNonce((n) => n + 1), []);

  const value = useMemo<AppContextValue>(
    () => ({
      boot,
      retryBoot,
      theme,
      themeChoice,
      setThemeChoice,
      toggleTheme,
      user,
      setUser,
      signIn,
      signOut,
      exercises,
      plans,
      setPlans,
      sessions,
      setSessions,
      personalRecords,
      setPersonalRecords,
      measurements,
      setMeasurements,
      videos,
      setVideos,
      favoriteVideoIds,
      setFavoriteVideoIds,
      pricing,
      planLimits,
      integrations,
      featuredPlan,
      activePlan,
      setActivePlan,
      toasts,
      notify,
      dismissToast,
      removeWithUndo,
      freshness: stale ? 'offline' : updating ? 'updating' : 'live',
      refreshPublic,
      refreshUserData,
      refreshUser,
    }),
    [
      boot, retryBoot, theme, themeChoice, setThemeChoice, toggleTheme, user, signIn, signOut, exercises, plans, sessions, personalRecords,
      measurements, videos, favoriteVideoIds, pricing, planLimits, integrations, featuredPlan, activePlan, toasts, notify, dismissToast, removeWithUndo, stale, updating,
      refreshPublic, refreshUserData, refreshUser,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

/**
 * The copy of the last visit is good enough to look at, not to train or edit from: a plan may have been changed on another device. False until the
 * newer data is there, the server turns out not to answer, or `ms` have passed. Once true it stays true.
 */
export function useSettled(ms: number): boolean {
  const { freshness } = useApp();
  const [settled, setSettled] = useState(freshness !== 'updating');
  useEffect(() => { if (freshness !== 'updating') setSettled(true); }, [freshness]);
  useEffect(() => { const id = setTimeout(() => setSettled(true), ms); return () => clearTimeout(id); }, [ms]);
  return settled || freshness !== 'updating';
}

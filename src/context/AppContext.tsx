import { clearSnapshot, isUnreachable, loadSnapshot, saveAccount, saveLibrary, type AccountSnapshot } from '../utils/offlineSnapshot';
import { changeCount, dropAnswers, forgetAfter, keepAnswers, loadAnswers } from '../utils/answers';
import { glide, type Glide } from '../utils/glide';
import { backTo, closeView, goTo, goToView, leaveStep, pathOf, placeOf, restoreScroll, samePlace, startHistory, startOver, type Place } from '../utils/navHistory';
import { UNDO_MS, onRemovals, pendingRemovals, removeLater, sendRemovals, undoRemoval } from '../utils/removals';
import { idbStore } from '../utils/idbStore';
import { setUnits } from '../utils/units';
import { isMobileApp, signedOutView } from '../utils/launch';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, setMemoryUserToken, trackSignOut } from '../utils/api';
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
} from '../types/repwise';
import { DEFAULT_PRICING } from '../data/pricing';
import { DEFAULT_PLAN_LIMITS, type PlanFeatureId, type PlanLimits } from '../data/planFeatures';

export type ConsumerTab =
  | 'home'
  | 'explore'
  | 'workouts'
  | 'exercises'
  | 'progress'
  | 'coach'
  | 'nutrition'
  | 'learn'
  | 'profile'
  | 'pricing'
  | 'cardio'
  | 'community'
  | 'notifications';

export type AppView =
  | 'welcome'
  | 'appwelcome'
  | 'auth'
  | 'onboarding'
  | 'consumer'
  | 'offline'
  | 'admin';

export interface ToastItem {
  id: string;
  title: string;
  tone: 'success' | 'info' | 'error';
  action?: { label: string; run: () => void };
  /** A deletion that can still be taken back; the message stays as long as that is possible. */
  removal?: string;
}

export interface AuthIntent {
  /** Where the Back button on the auth screens returns to. Unset in the mobile app, where sign-in is the first screen. */
  from?: 'welcome' | 'appwelcome';
  mode: 'login' | 'signup';
  startTrial: boolean;
}

const RETURNING_KEY = 'repwise_returning';
export function isReturning(): boolean {
  try {
    return localStorage.getItem(RETURNING_KEY) === '1';
  } catch {
    return false; // storage blocked: treated as a first visit
  }
}
function setReturning(on: boolean): void {
  try {
    if (on) localStorage.setItem(RETURNING_KEY, '1');
    else localStorage.removeItem(RETURNING_KEY);
  } catch {
    // storage blocked: only a small speed-up is lost
  }
}

/** A shared Explore link (?reel=) waiting for the visitor to sign in. */
const PENDING_REEL_KEY = 'repwise_pending_reel';

export function readPendingReel(): string | undefined {
  try {
    return sessionStorage.getItem(PENDING_REEL_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function writePendingReel(id: string | null): void {
  try {
    if (id) sessionStorage.setItem(PENDING_REEL_KEY, id);
    else sessionStorage.removeItem(PENDING_REEL_KEY);
  } catch {
    // ignore storage errors
  }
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

interface AppContextValue {
  authIntent: AuthIntent;
  openAuth: (mode?: AuthIntent['mode'], startTrial?: boolean) => void;
  featuredPlan: WorkoutPlan | null;
  openPendingReel: () => boolean;
  markWorkoutSaved: () => void;
  theme: 'dark' | 'light';
  themeChoice: ThemeChoice;
  setThemeChoice: (c: ThemeChoice) => void;
  toggleTheme: () => void;
  view: AppView;
  setView: (v: AppView) => void;
  /**
   * Screens with unsaved edits register a guard. Navigating elsewhere calls guard(proceed); if it returns true the
   * navigation is held until the guard calls proceed (after the user confirms). Pass null to remove it.
   */
  registerLeaveGuard: (guard: ((proceed: () => void) => boolean) | null) => void;
  consumerTab: ConsumerTab;
  /** Where the person is going while that page's code is still loading; otherwise the same as consumerTab. */
  headingTo: ConsumerTab;
  setConsumerTab: (t: ConsumerTab) => void;
  /** Optional destination inside a screen (set by notification deep links and cross-links). Read it on mount, then call clearTabIntent. */
  tabIntent: { section?: string; id?: string } | null;
  openTab: (tab: ConsumerTab, intent?: { section?: string; id?: string }) => void;
  clearTabIntent: () => void;
  user: User | null;
  setUser: (u: User | null) => void;
  loadingAuth: boolean;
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
  /** Explains a Pro feature in a sheet over the current screen. Call it from a tap only. */
  openPro: (feature: PlanFeatureId) => void;
  closePro: () => void;
  proFeature: PlanFeatureId | null;
  integrations: PlatformSettings['integrations'];
  activeWorkoutPlan: WorkoutPlan | null;
  startWorkoutPlan: (plan: WorkoutPlan) => void;
  closeActiveWorkout: () => void;
  /** The screen of a running workout says what Back does there: it asks, and nothing is lost. */
  registerBackAsk: (ask: (() => void) | null) => void;
  selectedExerciseId: string | null;
  openExerciseDetail: (id: string) => void;
  /** From an exercise or a video back to its list, at the place where the person was. */
  closeDetail: () => void;
  selectedVideoId: string | null;
  openVideoDetail: (id: string) => void;
  notify: (title: string, tone?: ToastItem['tone'], action?: ToastItem['action']) => void;
  /** Call after taking something off the screen: shows a message with Undo and tells the server when the time is over. */
  removeWithUndo: (title: string, r: RemovalWish) => void;
  /** updating: on screen is the copy from the last visit, newer data is on its way. offline: the server does not answer. */
  freshness: 'live' | 'updating' | 'offline';
  refreshUserData: () => Promise<void>;
  logout: () => Promise<void>;
}

export type ThemeChoice = 'system' | 'dark' | 'light';

/** Exported for the pre-rendered public pages (src/prerender.tsx), which have no browser to run the provider in. */
export const AppContext = createContext<AppContextValue | null>(null);

/** Apart from the rest: messages come and go often. */
const ToastContext = createContext<{ toasts: ToastItem[]; dismissToast: (id: string) => void }>({ toasts: [], dismissToast: () => undefined });
export const useToasts = () => useContext(ToastContext);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => {
    try {
      const saved = localStorage.getItem('repwise_theme');
      return saved === 'light' || saved === 'system' ? saved : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [deviceDark, setDeviceDark] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true);
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-color-scheme: dark)');
    const on = () => setDeviceDark(m.matches);
    m?.addEventListener?.('change', on);
    return () => m?.removeEventListener?.('change', on);
  }, []);
  const theme: 'dark' | 'light' = themeChoice === 'system' ? (deviceDark ? 'dark' : 'light') : themeChoice;

  const [view, setView] = useState<AppView>(signedOutView);
  const viewRef = useRef<AppView>(view);
  viewRef.current = view;
  // The address decides where the app opens; after a reload that is where the person was.
  const firstPlace = useRef<Place>(placeOf(window.location.pathname) ?? { tab: 'home' });
  const [consumerTab, setTab] = useState<ConsumerTab>(firstPlace.current.tab as ConsumerTab);
  const [heading, setHeading] = useState<ConsumerTab | null>(null);
  const [arrival, setArrival] = useState<{ y: number } | null>(null);
  const backAsk = useRef<(() => void) | null>(null);
  const registerBackAsk = useCallback((ask: (() => void) | null) => { backAsk.current = ask; }, []);
  const [tabIntent, setTabIntent] = useState<{ section?: string; id?: string } | null>(null);
  const [authIntent, setAuthIntent] = useState<AuthIntent>({ mode: 'login', startTrial: false });
  const [featuredPlan, setFeaturedPlan] = useState<WorkoutPlan | null>(null);
  const workoutInProgress = useRef(false);
  const leaveGuard = useRef<((proceed: () => void) => boolean) | null>(null);
  const registerLeaveGuard = useCallback((g: ((proceed: () => void) => boolean) | null) => {
    leaveGuard.current = g;
  }, []);
  /** True when a screen with unsaved edits is holding this navigation. */
  const held = (go: () => void): boolean => {
    const g = leaveGuard.current;
    if (!g) return false;
    return g(() => {
      leaveGuard.current = null;
      go();
    });
  };
  const [user, setUser] = useState<User | null>(null);
  const userRef = useRef<User | null>(null);
  userRef.current = user;
  setUnits(user?.profile.units); // before any child renders, so every number on screen uses the account's units
  const [loadingAuth, setLoadingAuth] = useState(true);

  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [personalRecords, setPersonalRecords] = useState<PersonalRecord[]>([]);
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [videos, setVideos] = useState<ContentVideo[]>([]);
  const [favoriteVideoIds, setFavoriteVideoIds] = useState<string[]>([]);
  const [pricing, setPricing] = useState<PricingConfig>(DEFAULT_PRICING);
  const [planLimits, setPlanLimits] = useState<PlanLimits>(DEFAULT_PLAN_LIMITS);
  const [proFeature, setProFeature] = useState<PlanFeatureId | null>(null);
  const openPro = useCallback((f: PlanFeatureId) => setProFeature(f), []);
  const closePro = useCallback(() => setProFeature(null), []);
  const [integrations, setIntegrations] = useState<PlatformSettings['integrations']>({
    geminiConfigured: false,
    stripeConfigured: false,
    paystackConfigured: false,
    ttsConfigured: false,
    videoRendererConfigured: false,
    googleAuthConfigured: false,
    emailConfigured: false,
    databaseMode: 'mongodb',
  });

  const [activeWorkoutPlan, setActiveWorkoutPlan] = useState<WorkoutPlan | null>(null);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(firstPlace.current.tab === 'exercises' ? firstPlace.current.id ?? null : null);
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(firstPlace.current.tab === 'explore' ? firstPlace.current.id ?? null : null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('repwise_theme', themeChoice);
    } catch {
      // ignore storage errors
    }
  }, [theme, themeChoice]);
  // The phone colours its own bars after the page, so they follow the theme. The signed-out screens are always dark.
  const darkScreen = theme === 'dark' || view === 'appwelcome' || view === 'auth' || view === 'offline' || view === 'admin';
  useEffect(() => {
    const colour = darkScreen ? '#0B0D0C' : '#F6F7F4';
    document.documentElement.style.backgroundColor = colour;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colour);
  }, [darkScreen]);

  const toggleTheme = useCallback(() => {
    setThemeChoice(theme === 'dark' ? 'light' : 'dark');
  }, [theme]);

  const dismissToast = useCallback((id: string) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);
  const notify = useCallback((title: string, tone: ToastItem['tone'] = 'info', action?: ToastItem['action']) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.filter((t) => t.title !== title || t.removal).slice(-3), { id, title, tone, ...(action ? { action } : {}) }]); // said again, it replaces itself
    // A message with a button needs time to be read and reached.
    setTimeout(() => dismissToast(id), action ? 9000 : tone === 'error' ? 6000 : 3800);
  }, [dismissToast]);

  // ---- Deleting with a way back (utils/removals) ----
  const removeWithUndo = useCallback((title: string, r: RemovalWish) => {
    const id = removeLater({
      affects: r.affects,
      restore: r.restore,
      commit: async ({ leaving }) => { await apiRequest(r.path, { method: 'DELETE', keepalive: leaving }); r.done?.(); },
      failed: (err) => notify(err instanceof Error && (err as { status?: number }).status ? err.message : r.failedText, 'error'),
    }, UNDO_MS);
    forgetAfter(r.path); // remembered answers still contain it
    setToasts((prev) => [...prev.slice(-3), { id, title, tone: 'info', removal: id, action: { label: 'Undo', run: () => { undoRemoval(id); } } }]);
  }, [notify]);
  useEffect(() => onRemovals(() => { const left = pendingRemovals(); setToasts((prev) => (prev.some((t) => t.removal && !left.includes(t.removal)) ? prev.filter((t) => !t.removal || left.includes(t.removal)) : prev)); }), []);
  useEffect(() => {
    // Leaving the page must not lose a deletion. On a phone this is often the last thing an app gets to do.
    const leave = () => { if (document.visibilityState === 'hidden') void sendRemovals(true); };
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('pagehide', leave);
    return () => { document.removeEventListener('visibilitychange', leave); window.removeEventListener('pagehide', leave); };
  }, []);

  const refreshPublic = useCallback(async (quiet = false) => {
    try {
      const [cfg, exRes, contentRes] = await Promise.all([
        apiRequest<{
          pricing: PricingConfig;
          planLimits?: PlanLimits;
          integrations: PlatformSettings['integrations'];
          featuredPlan: WorkoutPlan | null;
        }>('/api/public/config'),
        apiRequest<{ exercises: Exercise[] }>('/api/exercises'),
        apiRequest<{ videos: ContentVideo[]; favoriteIds: string[] }>('/api/content'),
      ]);
      setPricing(cfg.pricing);
      if (cfg.planLimits) setPlanLimits(cfg.planLimits);
      setIntegrations(cfg.integrations);
      setExercises(exRes.exercises);
      setVideos(contentRes.videos);
      setFavoriteVideoIds(contentRes.favoriteIds);
      setFeaturedPlan(cfg.featuredPlan);
    } catch {
      if (!quiet) notify('Could not reach REPWISE. Check your connection and refresh.', 'error');
    }
  }, [notify]);

  // Remembers that this device has a signed-in account: the next launch loads the dashboard early and can tell "session expired" from "new here".
  useEffect(() => { if (user) setReturning(true); }, [user]);

  const again = useRef(false), refreshRef = useRef<() => Promise<void>>(async () => undefined);
  const loaded = useRef(false); // true once the account's data really came from the server
  const refreshUserData = useCallback(async () => {
    try {
      const before = changeCount();
      const [plansRes, workoutsRes, progRes, contentRes] = await Promise.all([
        apiRequest<{ plans: WorkoutPlan[] }>('/api/plans'),
        apiRequest<{ sessions: WorkoutSession[]; personalRecords: PersonalRecord[] }>('/api/workouts'),
        apiRequest<{ measurements: BodyMeasurement[] }>('/api/progress?sessions=0'),
        apiRequest<{ videos: ContentVideo[]; favoriteIds: string[] }>('/api/content'),
      ]);
      // Something was saved or deleted while these answers were on their way: they may not know about it, so ask once more.
      if (changeCount() !== before && !again.current) { again.current = true; try { await refreshRef.current(); } finally { again.current = false; } return; }
      setPlans(plansRes.plans);
      setSessions(workoutsRes.sessions);
      setPersonalRecords(workoutsRes.personalRecords);
      setMeasurements(progRes.measurements);
      loaded.current = true;
      setVideos(contentRes.videos);
      setFavoriteVideoIds(contentRes.favoriteIds);
    } catch {
      notify('Some of your data could not be loaded.', 'error', { label: 'Try again', run: () => void refreshRef.current() });
    }
  }, [notify]);
  refreshRef.current = refreshUserData;

  const openAuth = useCallback((mode: AuthIntent['mode'] = 'login', startTrial = false) => {
    setAuthIntent({ mode, startTrial, from: viewRef.current === 'welcome' ? 'welcome' : isMobileApp() ? undefined : 'appwelcome' });
    if (viewRef.current === 'welcome' || viewRef.current === 'appwelcome') goToView('auth');
    setView('auth');
  }, []);

  const openPendingReel = useCallback(() => {
    const id = readPendingReel();
    if (!id) return false;
    writePendingReel(null);
    setSelectedVideoId(id);
    setTab('explore');
    setView('consumer');
    startOver(pathOf({ tab: 'explore', id }));
    return true;
  }, []);

  const logout = useCallback(async () => {
    // Start the server sign-out first (it needs the current session), then clear everything on screen straight away
    // so the dashboard is never visible while the request is in flight.
    const signOut = () => apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    const serverSignOut = pendingRemovals().length ? sendRemovals(true).then(signOut) : signOut();
    trackSignOut(serverSignOut);
    setStale(false);
    setUpdating(false);
    void dropAnswers(idbStore);
    loaded.current = false;
    void clearSnapshot(idbStore);
    setMemoryUserToken(null);
    setUser(null);
    setPlans([]);
    setSessions([]);
    setPersonalRecords([]);
    setMeasurements([]);
    setActiveWorkoutPlan(null);
    setFavoriteVideoIds([]);
    setSelectedExerciseId(null);
    setSelectedVideoId(null);
    workoutInProgress.current = false;
    setTab('home');
    setProFeature(null);
    setReturning(false);
    firstPlace.current = { tab: 'home' };
    startOver('/app');
    setAuthIntent({ mode: 'login', startTrial: false, from: isMobileApp() ? undefined : 'appwelcome' });
    setView(isMobileApp() ? 'auth' : 'appwelcome');
    await serverSignOut;
  }, []);

  // ---- Opening without a connection: keep a copy on this device, and go back to live data as soon as the server answers. ----
  const [stale, setStale] = useState(false);
  const [updating, setUpdating] = useState(false);
  const userId = user?.id;
  useEffect(() => (userId ? keepAnswers(idbStore, userId) : undefined), [userId]);
  useEffect(() => { if (exercises.length && !stale) void saveLibrary(idbStore, exercises); }, [exercises, stale]);
  useEffect(() => {
    if (!user || !loaded.current || stale) return;
    // Soon after a change, and at once when the page is left: the next launch starts from this.
    const save = () => void saveAccount(idbStore, { user, plans, sessions, personalRecords, measurements });
    let id: number | null = window.setTimeout(() => { id = null; save(); }, 300);
    const leave = () => { if (id !== null) { window.clearTimeout(id); id = null; save(); } };
    window.addEventListener('pagehide', leave);
    return () => { if (id !== null) window.clearTimeout(id); window.removeEventListener('pagehide', leave); };
  }, [user, plans, sessions, personalRecords, measurements, stale]);
  useEffect(() => {
    if (!stale) return;
    let busy = false;
    const retry = async () => {
      if (busy) return;
      busy = true;
      try {
        const me = await apiRequest<{ user: User | null }>('/api/auth/me');
        if (!me.user) {
          notify('Your session has ended. Please sign in again.', 'info');
          await logout();
          return;
        }
        setUser(me.user);
        await Promise.all([refreshPublic(true), refreshUserData()]);
        setStale(false);
        notify('Back online. Everything is up to date.', 'success');
      } catch {
        // still offline
      } finally {
        busy = false;
      }
    };
    window.addEventListener('online', retry);
    const id = setInterval(retry, 30_000);
    return () => { window.removeEventListener('online', retry); clearInterval(id); };
  }, [stale, notify, logout, refreshPublic, refreshUserData]);

  const initialised = useRef(false);

  useEffect(() => {
    // Runs once: it consumes one-off query parameters (payment return, shared link).
    if (initialised.current) return;
    initialised.current = true;

    const showSaved = (saved: AccountSnapshot & { exercises: Exercise[] }) => {
      setExercises(saved.exercises);
      setPlans(saved.plans);
      setSessions(saved.sessions);
      setPersonalRecords(saved.personalRecords);
      setMeasurements(saved.measurements);
      setUser(saved.user);
    };
    async function init() {
      const params = new URLSearchParams(window.location.search);
      const reel = params.get('reel');
      if (reel) writePendingReel(reel);
      const checkout = params.get('checkout');
      const reference = params.get('reference');
      const verified = params.get('verified');
      const authError = params.get('auth_error');
      if (reel || checkout || verified || authError) {
        window.history.replaceState(null, '', window.location.pathname);
      }

      const admin = window.location.pathname.startsWith('/admin');
      // Somebody who was here before sees their last visit at once; the answers below replace it. A server that has to wake up is not waited for.
      let answered = false;
      const shown = isReturning() && !admin && !checkout ? loadSnapshot(idbStore).then(async (saved) => {
        if (!saved || answered) return false;
        await loadAnswers(idbStore, saved.user.id);
        if (answered) return false;
        showSaved(saved);
        setUpdating(true);
        setView('consumer');
        setLoadingAuth(false);
        return true;
      }) : Promise.resolve(false);

      // Asked for at the same time, so the slowest answer decides, not the sum of all of them.
      const meRequest = apiRequest<{ user: User | null }>('/api/auth/me');
      const publicData = refreshPublic(true);
      try {
        const me = await meRequest;
        answered = true;
        const early = await shown;
        if (!me.user) { void clearSnapshot(idbStore); void dropAnswers(idbStore); }
        if (me.user) {
          setUser(me.user);
          if (!early) await loadAnswers(idbStore, me.user.id);
          await Promise.all([publicData, refreshUserData()]);
          setUpdating(false);
        } else {
          if (early) await logout(); // the session has ended: nothing of the last visit stays on the screen
          await publicData;
          if (isReturning() && isMobileApp() || early) notify('Your session has ended. Please sign in again.', 'info');
          setReturning(false);
          if (early) return;
        }

        if (window.location.pathname.startsWith('/admin')) {
          setView('admin');
          return;
        }

        if (verified) {
          notify(
            verified === '1' ? 'Email verified.' : 'That verification link is invalid or has expired.',
            verified === '1' ? 'success' : 'error'
          );
        }
        if (authError) notify('Google Sign-In could not be completed.', 'error');
        if (checkout === 'cancelled') notify('Checkout cancelled. You have not been charged.', 'info');

        if (me.user) {
          setView(me.user.profile.onboardingCompleted ? 'consumer' : 'onboarding');
          if (checkout === 'success' && reference) {
            setTab('pricing');
            startOver(pathOf({ tab: 'pricing' }));
            try {
              const res = await apiRequest<{ paid: boolean; user: User }>('/api/subscriptions/verify', {
                method: 'POST',
                body: JSON.stringify({ reference }),
              });
              setUser(res.user);
              notify(
                res.paid ? 'Payment confirmed. REPWISE Pro is active.' : 'Payment is still processing.',
                res.paid ? 'success' : 'info'
              );
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Could not confirm the payment yet.', 'error');
            }
          } else if (me.user.profile.onboardingCompleted) {
            openPendingReel();
          }
        } else if (readPendingReel()) {
          notify('Sign in or create a free account to watch this breakdown.', 'info');
          openAuth('signup');
        } else {
          setView(signedOutView());
        }
      } catch (err) {
        answered = true;
        const early = await shown;
        const saved = !early && isUnreachable(err) && !admin ? await loadSnapshot(idbStore) : null;
        if (early || saved) {
          if (saved) { await loadAnswers(idbStore, saved.user.id); showSaved(saved); setView('consumer'); }
          setUpdating(false);
          setStale(true);
          notify('You are offline. This is your data from the last visit; workouts you finish now are saved and sent later.', 'info');
        } else if (isUnreachable(err)) {
          // Someone who is signed in must not be shown the sign-in form just because the server did not answer.
          if (isReturning() && isMobileApp()) setView('offline');
          else notify('Could not reach REPWISE. Check your connection and refresh.', 'error');
        }
      } finally {
        setLoadingAuth(false);
      }
    }
    init();
  }, [notify, openAuth, openPendingReel, refreshPublic, refreshUserData, logout]);

  // Pick up catalogue, content and pricing changes made in the admin portal.
  const previousView = useRef(view);
  useEffect(() => {
    if (previousView.current === 'admin' && view !== 'admin') refreshPublic();
    previousView.current = view;
  }, [view, refreshPublic]);

  // ---- Going places. Each has its own address and its own step in the browser's history (utils/navHistory). ----
  const placeNow = useRef<Place>(firstPlace.current);
  const inWorkout = useRef(false);
  inWorkout.current = !!activeWorkoutPlan;
  const show = useCallback((p: Place, y: number, kind: Glide, intent?: { section?: string; id?: string }) => {
    placeNow.current = p;
    setHeading(p.tab as ConsumerTab);
    glide(kind, () => {
      setActiveWorkoutPlan(null);
      setSelectedExerciseId(p.tab === 'exercises' ? p.id ?? null : null);
      setSelectedVideoId(p.tab === 'explore' ? p.id ?? null : null);
      setTabIntent(intent ?? null);
      setTab(p.tab as ConsumerTab);
      setView('consumer');
      setArrival({ y });
    });
  }, []);
  // In the same moment as the new page, so it is never seen at the scroll position of the old one.
  useLayoutEffect(() => { if (arrival) { setHeading(null); restoreScroll(arrival.y); } }, [arrival]);
  const open = useCallback((p: Place, o: { kind?: Glide; intent?: { section?: string; id?: string }; replace?: boolean } = {}) => {
    if (held(() => open(p, o))) return;
    if (workoutInProgress.current) {
      notify('Finish or close your workout to switch screens.', 'info');
      return;
    }
    const again = samePlace(placeNow.current, p) && !inWorkout.current;
    if (!again) goTo(p, o.replace ? 'replace' : 'push');
    if (again && !o.intent) window.scrollTo({ top: 0, behavior: 'smooth' }); // pressing where you already are goes to the top, as in any phone app
    else show(p, 0, o.kind ?? 'tab', o.intent);
  }, [notify, show]);

  useEffect(() => {
    if (loadingAuth || view === 'admin') return;
    return startHistory({
      // Somebody who is signed out has no places to go back to, only the screens before sign-in.
      show: (p, y, back) => userRef.current && show(p, y, p.id || placeNow.current.id ? (back ? 'out' : 'in') : 'tab'),
      showView: (v) => { if (!userRef.current) setView(v === 'auth' ? 'auth' : signedOutView()); },
      hold: (leave) => {
        if (workoutInProgress.current) { backAsk.current?.(); return true; }
        return held(leave);
      },
    });
  }, [loadingAuth, view === 'admin', show]); // eslint-disable-line react-hooks/exhaustive-deps

  const setConsumerTab = useCallback((tab: ConsumerTab) => open({ tab }), [open]);
  const openTab = useCallback((tab: ConsumerTab, intent?: { section?: string; id?: string }) => open({ tab }, { intent }), [open]);
  const clearTabIntent = useCallback(() => setTabIntent(null), []);

  const markWorkoutSaved = useCallback(() => {
    workoutInProgress.current = false;
  }, []);

  const startWorkoutPlan = useCallback((plan: WorkoutPlan) => {
    workoutInProgress.current = true;
    goTo({ tab: 'workouts' });
    placeNow.current = { tab: 'workouts' };
    glide('in', () => {
      setActiveWorkoutPlan(plan);
      setSelectedExerciseId(null);
      setSelectedVideoId(null);
      setTab('workouts');
      setView('consumer');
      setArrival({ y: 0 });
    });
  }, []);

  const closeActiveWorkout = useCallback(() => {
    workoutInProgress.current = false;
    leaveStep();
    glide('out', () => { setActiveWorkoutPlan(null); setArrival({ y: 0 }); });
  }, []);

  const openExerciseDetail = useCallback((id: string) => open({ tab: 'exercises', id }, { kind: 'in' }), [open]);
  const openVideoDetail = useCallback((id: string) => open({ tab: 'explore', id }, { kind: 'in' }), [open]);
  const closeDetail = useCallback(() => {
    const list = { tab: placeNow.current.tab };
    if (!backTo(list)) open(list, { kind: 'out', replace: true });
  }, [open]);

  const changeView = useCallback((v: AppView) => {
    if (held(() => changeView(v))) return;
    if ((v === 'welcome' || v === 'appwelcome') && viewRef.current === 'auth' && closeView()) return;
    if (v === 'consumer' && viewRef.current !== 'consumer') {
      const p = firstPlace.current;
      startOver(pathOf(p));
      show(p, 0, 'tab');
      return;
    }
    setView(v);
  }, [show]);

  // Only rebuilt when something in it changed, so that a message appearing does not redraw the page behind it.
  const value = useMemo<AppContextValue>(() => ({
    theme,
    themeChoice,
    setThemeChoice,
    toggleTheme,
    view,
    setView: changeView,
    registerLeaveGuard,
    consumerTab,
    headingTo: heading ?? consumerTab,
    setConsumerTab,
    tabIntent,
    openTab,
    clearTabIntent,
    authIntent,
    openAuth,
    featuredPlan,
    openPendingReel,
    markWorkoutSaved,
    user,
    setUser,
    loadingAuth,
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
    openPro,
    closePro,
    proFeature,
    integrations,
    activeWorkoutPlan,
    startWorkoutPlan,
    closeActiveWorkout,
    registerBackAsk,
    selectedExerciseId,
    openExerciseDetail,
    closeDetail,
    selectedVideoId,
    openVideoDetail,
    notify,
    removeWithUndo,
    freshness: stale ? 'offline' : updating ? 'updating' : 'live',
    refreshUserData,
    logout,
  }), [theme, themeChoice, toggleTheme, view, changeView, registerLeaveGuard, consumerTab, heading, setConsumerTab, tabIntent, openTab, clearTabIntent, authIntent, openAuth, featuredPlan, openPendingReel, markWorkoutSaved, user, loadingAuth, exercises, plans, sessions, personalRecords, measurements, videos, favoriteVideoIds, pricing, planLimits, openPro, closePro, proFeature, integrations, activeWorkoutPlan, startWorkoutPlan, closeActiveWorkout, registerBackAsk, selectedExerciseId, openExerciseDetail, closeDetail, selectedVideoId, openVideoDetail, notify, removeWithUndo, stale, updating, refreshUserData, logout]);
  const messages = useMemo(() => ({ toasts, dismissToast }), [toasts, dismissToast]);

  return (
    <AppContext.Provider value={value}>
      <ToastContext.Provider value={messages}>{children}</ToastContext.Provider>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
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

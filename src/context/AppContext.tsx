import { clearSnapshot, isUnreachable, loadSnapshot, saveAccount, saveLibrary } from '../utils/offlineSnapshot';
import { idbStore } from '../utils/idbStore';
import { setUnits } from '../utils/units';
import { isMobileApp, signedOutView } from '../utils/launch';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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
  selectedExerciseId: string | null;
  openExerciseDetail: (id: string) => void;
  selectedVideoId: string | null;
  openVideoDetail: (id: string) => void;
  toasts: ToastItem[];
  notify: (title: string, tone?: ToastItem['tone']) => void;
  refreshUserData: () => Promise<void>;
  logout: () => Promise<void>;
}

export type ThemeChoice = 'system' | 'dark' | 'light';

const AppContext = createContext<AppContextValue | null>(null);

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
  const [consumerTab, setTab] = useState<ConsumerTab>('home');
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
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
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

  const notify = useCallback((title: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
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

  const loaded = useRef(false); // true once the account's data really came from the server
  const refreshUserData = useCallback(async () => {
    try {
      const [plansRes, workoutsRes, progRes, contentRes] = await Promise.all([
        apiRequest<{ plans: WorkoutPlan[] }>('/api/plans'),
        apiRequest<{ sessions: WorkoutSession[]; personalRecords: PersonalRecord[] }>('/api/workouts'),
        apiRequest<{ measurements: BodyMeasurement[] }>('/api/progress?sessions=0'),
        apiRequest<{ videos: ContentVideo[]; favoriteIds: string[] }>('/api/content'),
      ]);
      setPlans(plansRes.plans);
      setSessions(workoutsRes.sessions);
      setPersonalRecords(workoutsRes.personalRecords);
      setMeasurements(progRes.measurements);
      loaded.current = true;
      setVideos(contentRes.videos);
      setFavoriteVideoIds(contentRes.favoriteIds);
    } catch {
      notify('Some of your data could not be loaded. Please refresh.', 'error');
    }
  }, [notify]);

  const openAuth = useCallback((mode: AuthIntent['mode'] = 'login', startTrial = false) => {
    setAuthIntent({ mode, startTrial, from: viewRef.current === 'welcome' ? 'welcome' : isMobileApp() ? undefined : 'appwelcome' });
    setView('auth');
  }, []);

  const openPendingReel = useCallback(() => {
    const id = readPendingReel();
    if (!id) return false;
    writePendingReel(null);
    setSelectedVideoId(id);
    setTab('explore');
    setView('consumer');
    return true;
  }, []);

  const logout = useCallback(async () => {
    // Start the server sign-out first (it needs the current session), then clear everything on screen straight away
    // so the dashboard is never visible while the request is in flight.
    const serverSignOut = apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    trackSignOut(serverSignOut);
    setStale(false);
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
    try {
      window.history.replaceState(null, '', '/app');
    } catch {
      // history unavailable: the view state alone is enough
    }
    setAuthIntent({ mode: 'login', startTrial: false, from: isMobileApp() ? undefined : 'appwelcome' });
    setView(isMobileApp() ? 'auth' : 'appwelcome');
    await serverSignOut;
  }, []);

  // ---- Opening without a connection: keep a copy on this device, and go back to live data as soon as the server answers. ----
  const [stale, setStale] = useState(false);
  useEffect(() => { if (exercises.length && !stale) void saveLibrary(idbStore, exercises); }, [exercises, stale]);
  useEffect(() => {
    if (!user || !loaded.current || stale) return;
    const id = setTimeout(() => void saveAccount(idbStore, { user, plans, sessions, personalRecords, measurements }), 1500);
    return () => clearTimeout(id);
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

      // Asked for at the same time, so the slowest answer decides, not the sum of all of them.
      const meRequest = apiRequest<{ user: User | null }>('/api/auth/me');
      const publicData = refreshPublic(true);
      try {
        const me = await meRequest;
        if (!me.user) void clearSnapshot(idbStore);
        if (me.user) {
          setUser(me.user);
          await Promise.all([publicData, refreshUserData()]);
        } else {
          await publicData;
          if (isReturning() && isMobileApp()) notify('Your session has ended. Please sign in again.', 'info');
          setReturning(false);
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
        const saved = isUnreachable(err) && !window.location.pathname.startsWith('/admin') ? await loadSnapshot(idbStore) : null;
        if (saved) {
          setExercises(saved.exercises);
          setPlans(saved.plans);
          setSessions(saved.sessions);
          setPersonalRecords(saved.personalRecords);
          setMeasurements(saved.measurements);
          setUser(saved.user);
          setStale(true);
          setView('consumer');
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
  }, [notify, openAuth, openPendingReel, refreshPublic, refreshUserData]);

  // Pick up catalogue, content and pricing changes made in the admin portal.
  const previousView = useRef(view);
  useEffect(() => {
    if (previousView.current === 'admin' && view !== 'admin') refreshPublic();
    previousView.current = view;
  }, [view, refreshPublic]);

  const setConsumerTab = useCallback(
    (tab: ConsumerTab) => {
      if (held(() => setConsumerTab(tab))) return;
      if (workoutInProgress.current) {
        notify('Finish or close your workout to switch screens.', 'info');
        return;
      }
      setActiveWorkoutPlan(null);
      setSelectedExerciseId(null);
      setSelectedVideoId(null);
      setTabIntent(null);
      setTab(tab);
    },
    [notify]
  );

  const openTab = useCallback(
    (tab: ConsumerTab, intent?: { section?: string; id?: string }) => {
      if (held(() => openTab(tab, intent))) return;
      if (workoutInProgress.current) {
        notify('Finish or close your workout to switch screens.', 'info');
        return;
      }
      setActiveWorkoutPlan(null);
      setSelectedExerciseId(null);
      setSelectedVideoId(null);
      setTabIntent(intent ?? null);
      setTab(tab);
    },
    [notify]
  );
  const clearTabIntent = useCallback(() => setTabIntent(null), []);

  const markWorkoutSaved = useCallback(() => {
    workoutInProgress.current = false;
  }, []);

  const startWorkoutPlan = useCallback((plan: WorkoutPlan) => {
    workoutInProgress.current = true;
    setActiveWorkoutPlan(plan);
    setTab('workouts');
    setView('consumer');
  }, []);

  const closeActiveWorkout = useCallback(() => {
    workoutInProgress.current = false;
    setActiveWorkoutPlan(null);
  }, []);

  const openExerciseDetail = useCallback((id: string) => {
    setSelectedExerciseId(id);
    setTab('exercises');
    setView('consumer');
  }, []);

  const openVideoDetail = useCallback((id: string) => {
    setSelectedVideoId(id);
    setTab('explore');
    setView('consumer');
  }, []);

  return (
    <AppContext.Provider
      value={{
        theme,
        themeChoice,
        setThemeChoice,
        toggleTheme,
        view,
        setView: (v: AppView) => {
          if (!held(() => setView(v))) setView(v);
        },
        registerLeaveGuard,
        consumerTab,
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
        selectedExerciseId,
        openExerciseDetail,
        selectedVideoId,
        openVideoDetail,
        toasts,
        notify,
        refreshUserData,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

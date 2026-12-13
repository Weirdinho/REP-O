import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setMemoryUserToken } from '../utils/api';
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
import { DEFAULT_PRICING } from '../data/seedData';

export type ConsumerTab =
  | 'home'
  | 'explore'
  | 'workouts'
  | 'exercises'
  | 'progress'
  | 'coach'
  | 'profile'
  | 'pricing';

export type AppView =
  | 'welcome'
  | 'auth'
  | 'onboarding'
  | 'consumer'
  | 'admin';

export interface ToastItem {
  id: string;
  title: string;
  tone: 'success' | 'info' | 'error';
}

interface AppContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  view: AppView;
  setView: (v: AppView) => void;
  consumerTab: ConsumerTab;
  setConsumerTab: (t: ConsumerTab) => void;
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
  loginDemo: () => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('repwise_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [view, setView] = useState<AppView>('welcome');
  const [consumerTab, setConsumerTab] = useState<ConsumerTab>('home');
  const [user, setUser] = useState<User | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [plans, setPlans] = useState<WorkoutPlan[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [personalRecords, setPersonalRecords] = useState<PersonalRecord[]>([]);
  const [measurements, setMeasurements] = useState<BodyMeasurement[]>([]);
  const [videos, setVideos] = useState<ContentVideo[]>([]);
  const [favoriteVideoIds, setFavoriteVideoIds] = useState<string[]>([]);
  const [pricing, setPricing] = useState<PricingConfig>(DEFAULT_PRICING);
  const [integrations, setIntegrations] = useState<PlatformSettings['integrations']>({
    geminiConfigured: false,
    stripeConfigured: false,
    paystackConfigured: false,
    ttsConfigured: false,
    videoRendererConfigured: false,
    googleAuthConfigured: false,
    databaseMode: 'sqlite-local',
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
      localStorage.setItem('repwise_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const notify = useCallback((title: string, tone: ToastItem['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const refreshPublic = useCallback(async () => {
    try {
      const [cfg, exRes, contentRes] = await Promise.all([
        apiRequest<{ pricing: PricingConfig; integrations: PlatformSettings['integrations'] }>('/api/public/config'),
        apiRequest<{ exercises: Exercise[] }>('/api/exercises'),
        apiRequest<{ videos: ContentVideo[]; favoriteIds: string[] }>('/api/content'),
      ]);
      setPricing(cfg.pricing);
      setIntegrations(cfg.integrations);
      setExercises(exRes.exercises);
      setVideos(contentRes.videos);
      setFavoriteVideoIds(contentRes.favoriteIds);
    } catch {
      // ignore initial transient errors
    }
  }, []);

  const refreshUserData = useCallback(async () => {
    try {
      const [plansRes, workoutsRes, progRes, contentRes] = await Promise.all([
        apiRequest<{ plans: WorkoutPlan[] }>('/api/plans'),
        apiRequest<{ sessions: WorkoutSession[]; personalRecords: PersonalRecord[] }>('/api/workouts'),
        apiRequest<{ measurements: BodyMeasurement[] }>('/api/progress'),
        apiRequest<{ videos: ContentVideo[]; favoriteIds: string[] }>('/api/content'),
      ]);
      setPlans(plansRes.plans);
      setSessions(workoutsRes.sessions);
      setPersonalRecords(workoutsRes.personalRecords);
      setMeasurements(progRes.measurements);
      setVideos(contentRes.videos);
      setFavoriteVideoIds(contentRes.favoriteIds);
    } catch {
      // handled per view
    }
  }, []);

  const loginDemo = useCallback(async () => {
    const res = await apiRequest<{ user: User; token: string }>('/api/auth/demo', { method: 'POST' });
    setMemoryUserToken(res.token);
    setUser(res.user);
    await refreshUserData();
    setView(res.user.profile.onboardingCompleted ? 'consumer' : 'onboarding');
    setConsumerTab('home');
  }, [refreshUserData]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setMemoryUserToken(null);
    setUser(null);
    setPlans([]);
    setSessions([]);
    setPersonalRecords([]);
    setMeasurements([]);
    setActiveWorkoutPlan(null);
    setView('welcome');
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      await refreshPublic();
      try {
        const params = new URLSearchParams(window.location.search);
        if (window.location.pathname.startsWith('/admin')) {
          if (active) setView('admin');
          return;
        }
        const me = await apiRequest<{ user: User | null }>('/api/auth/me');
        if (!active) return;
        if (me.user) {
          setUser(me.user);
          await refreshUserData();
          setView(me.user.profile.onboardingCompleted ? 'consumer' : 'onboarding');
        } else if (params.get('autostart') === '1') {
          await loginDemo();
        }
      } catch {
        // stay on welcome
      } finally {
        if (active) setLoadingAuth(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [loginDemo, refreshPublic, refreshUserData]);

  const startWorkoutPlan = useCallback((plan: WorkoutPlan) => {
    setActiveWorkoutPlan(plan);
    setConsumerTab('workouts');
    setView('consumer');
  }, []);

  const closeActiveWorkout = useCallback(() => {
    setActiveWorkoutPlan(null);
  }, []);

  const openExerciseDetail = useCallback((id: string) => {
    setSelectedExerciseId(id);
    setConsumerTab('exercises');
    setView('consumer');
  }, []);

  const openVideoDetail = useCallback((id: string) => {
    setSelectedVideoId(id);
    setConsumerTab('explore');
    setView('consumer');
  }, []);

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        view,
        setView,
        consumerTab,
        setConsumerTab,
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
        loginDemo,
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

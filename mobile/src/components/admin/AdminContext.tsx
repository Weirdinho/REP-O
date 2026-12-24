/** Shared admin session + overview data for all admin screens. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, errorMessage, getAdminToken, setAdminToken } from '@/lib/api';
import type {
  ContentProject,
  ContentVideo,
  Exercise,
  PaymentRecord,
  PlatformSettings,
  User,
  WorkoutPlan,
} from '@shared/types/repwise';

export interface AdminOverview {
  adminRole: 'admin' | 'content_manager';
  stats: {
    totalUsers: number;
    activeUsers: number;
    proSubscribers: number;
    mrrUsd: number;
    totalWorkouts: number;
    totalContentViews: number;
    conversionRatePct: number;
  };
  popularExercises: Array<{ name: string; sessions: number }>;
  growthTrend: Array<{ label: string; value: number }>;
  programs: WorkoutPlan[];
  users: User[];
  exercises: Exercise[];
  videos: ContentVideo[];
  projects: ContentProject[];
  payments: PaymentRecord[];
  settings: PlatformSettings;
}

interface ClaimState {
  envConfigured: boolean;
  claimed: boolean;
}

interface Ctx {
  phase: 'checking' | 'gate' | 'ready';
  needsClaim: boolean;
  overview: AdminOverview | null;
  loadError: string | null;
  setOverview: React.Dispatch<React.SetStateAction<AdminOverview | null>>;
  reload: () => Promise<void>;
  signIn: (passcode: string, role: 'admin' | 'content_manager') => Promise<void>;
  lock: () => Promise<void>;
}

const AdminCtx = createContext<Ctx | null>(null);

export function useAdmin(): Ctx {
  const v = useContext(AdminCtx);
  if (!v) throw new Error('useAdmin must be used inside AdminProvider');
  return v;
}

export const AdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [phase, setPhase] = useState<Ctx['phase']>('checking');
  const [claim, setClaim] = useState<ClaimState>({ envConfigured: false, claimed: false });
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const data = await api<AdminOverview>('/api/admin/overview', { admin: true });
      setOverview(data);
      setLoadError(null);
      setPhase('ready');
    } catch (err) {
      setLoadError(errorMessage(err));
      setOverview(null);
      setPhase('gate');
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const st = await api<ClaimState & { authenticated: boolean }>('/api/admin/status', { admin: true });
        if (!active) return;
        setClaim({ envConfigured: st.envConfigured, claimed: st.claimed });
        if (getAdminToken() && st.authenticated) await reload();
        else setPhase('gate');
      } catch (err) {
        if (!active) return;
        setLoadError(errorMessage(err));
        setPhase('gate');
      }
    })();
    return () => {
      active = false;
    };
  }, [reload]);

  const needsClaim = !claim.envConfigured && !claim.claimed;

  const signIn = useCallback(
    async (passcode: string, role: 'admin' | 'content_manager') => {
      const res = await api<{ token: string }>(needsClaim ? '/api/admin/claim' : '/api/admin/login', {
        method: 'POST',
        body: { passcode, role },
      });
      setAdminToken(res.token);
      if (needsClaim) setClaim({ envConfigured: false, claimed: true });
      await reload();
    },
    [needsClaim, reload],
  );

  const lock = useCallback(async () => {
    await api('/api/admin/logout', { method: 'POST', body: {}, admin: true }).catch(() => {});
    setAdminToken(null);
    setOverview(null);
    setPhase('gate');
  }, []);

  const value = useMemo(
    () => ({ phase, needsClaim, overview, loadError, setOverview, reload, signIn, lock }),
    [phase, needsClaim, overview, loadError, reload, signIn, lock],
  );
  return <AdminCtx.Provider value={value}>{children}</AdminCtx.Provider>;
};

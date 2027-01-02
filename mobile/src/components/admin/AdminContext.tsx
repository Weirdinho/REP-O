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

interface AdminStatus { signedIn: boolean; allowed: boolean; authenticated: boolean; canClaim?: boolean }
/** What the server answers on the way in. It decides every step; this only shows it. */
export type AdminAnswer =
  | { step: 'done'; token: string; recoveryCodes?: string[]; recoveryLeft?: number }
  | { step: 'code' }
  | { step: 'setup'; secret: string; link: string; setupToken: string };
type Role = 'admin' | 'content_manager';

interface Ctx {
  phase: 'checking' | 'gate' | 'ready';
  /** False for an account without the role. */
  allowed: boolean;
  needsClaim: boolean;
  overview: AdminOverview | null;
  loadError: string | null;
  setOverview: React.Dispatch<React.SetStateAction<AdminOverview | null>>;
  reload: () => Promise<void>;
  signIn: (input: { passcode: string; role: Role; code?: string }) => Promise<AdminAnswer>;
  confirmSecondStep: (setupToken: string, code: string) => Promise<AdminAnswer>;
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
  const [status, setStatus] = useState<AdminStatus>({ signedIn: true, allowed: true, authenticated: false });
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
        const st = await api<AdminStatus>('/api/admin/status', { admin: Boolean(getAdminToken()) });
        if (!active) return;
        setStatus(st);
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

  const needsClaim = Boolean(status.canClaim), allowed = status.allowed;

  // The account's own session goes along with these, so the server knows whose passcode this is. Opening the area waits until the recovery codes were seen.
  const take = useCallback((a: AdminAnswer) => { if (a.step === 'done') setAdminToken(a.token); return a; }, []);
  const signIn = useCallback(
    async ({ passcode, role, code }: { passcode: string; role: Role; code?: string }) => {
      const a = take(await api<AdminAnswer>(needsClaim ? '/api/admin/claim' : '/api/admin/login', { method: 'POST', body: { passcode, role, ...(code ? { code } : {}) } }));
      if (needsClaim) setStatus((p) => ({ ...p, canClaim: false }));
      return a;
    },
    [needsClaim, take],
  );
  const confirmSecondStep = useCallback(async (setupToken: string, code: string) => take(await api<AdminAnswer>('/api/admin/second-step', { method: 'POST', body: { setupToken, code } })), [take]);

  const lock = useCallback(async () => {
    await api('/api/admin/logout', { method: 'POST', body: {}, admin: true }).catch(() => {});
    setAdminToken(null);
    setOverview(null);
    setPhase('gate');
  }, []);

  const value = useMemo(
    () => ({ phase, allowed, needsClaim, overview, loadError, setOverview, reload, signIn, confirmSecondStep, lock }),
    [phase, allowed, needsClaim, overview, loadError, reload, signIn, confirmSecondStep, lock],
  );
  return <AdminCtx.Provider value={value}>{children}</AdminCtx.Provider>;
};

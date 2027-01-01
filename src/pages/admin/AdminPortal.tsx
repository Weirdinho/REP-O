import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CreditCard,
  Dumbbell,
  Film,
  LayoutDashboard,
  Layers,
  LogOut,
  Plus,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiRequest, setMemoryAdminToken } from '../../utils/api';
import { BrandLogo } from '../../components/BrandLogo';
import { ActivityBarChart, TrendLineChart } from '../../components/Charts';
import { AdminAIStudio } from './AdminAIStudio';
import { AdminXpLedger } from './AdminXpLedger';
import type {
  ContentProject,
  ContentVideo,
  Exercise,
  MuscleGroup,
  PaymentRecord,
  PlatformSettings,
  User,
  WorkoutPlan,
} from '../../types/repwise';

type AdminSection =
  | 'dashboard'
  | 'users'
  | 'exercises'
  | 'programs'
  | 'content'
  | 'studio'
  | 'analytics'
  | 'subscriptions'
  | 'xp'
  | 'settings';

interface AdminOverviewData {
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

export const AdminPortal: React.FC = () => {
  const { setVideos, notify } = useApp();
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [statusLoading, setStatusLoading] = useState(true);
  const [claimState, setClaimState] = useState<{ envConfigured: boolean; claimed: boolean; authenticated: boolean }>({
    envConfigured: false,
    claimed: false,
    authenticated: false,
  });
  const [passcode, setPasscode] = useState('');
  const [roleChoice, setRoleChoice] = useState<'admin' | 'content_manager'>('admin');
  const [authError, setAuthError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);

  // Add Exercise Modal state
  const [newExName, setNewExName] = useState('');
  const [newExMuscle, setNewExMuscle] = useState<MuscleGroup>('Chest');
  const [newExEquip, setNewExEquip] = useState('Dumbbells');

  // Platform settings editor
  const [settingsDraft, setSettingsDraft] = useState<PlatformSettings | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiRequest<AdminOverviewData>('/api/admin/overview', { adminAuth: true });
      setOverview(data);
      setSettingsDraft(data.settings);
      setClaimState((prev) => ({ ...prev, authenticated: true }));
    } catch {
      setClaimState((prev) => ({ ...prev, authenticated: false }));
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<{ envConfigured: boolean; claimed: boolean; authenticated: boolean }>('/api/admin/status', {
      adminAuth: true,
    })
      .then(async (st) => {
        if (!active) return;
        setClaimState(st);
        if (st.authenticated) {
          await loadOverview();
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadOverview]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const needsClaim = !claimState.envConfigured && !claimState.claimed;
    try {
      const endpoint = needsClaim ? '/api/admin/claim' : '/api/admin/login';
      const res = await apiRequest<{ ok: boolean; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode, role: roleChoice }),
      });
      setMemoryAdminToken(res.token);
      setPasscode('');
      await loadOverview();
      notify(needsClaim ? 'Admin passcode claimed and signed in.' : 'Signed in to REPWISE Admin.', 'success');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed.');
    }
  };

  const handleAdminLogout = async () => {
    await apiRequest('/api/admin/logout', { method: 'POST', adminAuth: true }).catch(() => {});
    setMemoryAdminToken(null);
    setOverview(null);
    setClaimState((p) => ({ ...p, authenticated: false }));
  };

  const handleToggleUserTier = async (u: User) => {
    try {
      const res = await apiRequest<{ user: User }>(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        adminAuth: true,
        body: JSON.stringify({ planTier: u.planTier === 'pro' ? 'free' : 'pro' }),
      });
      setOverview((prev) =>
        prev ? { ...prev, users: prev.users.map((item) => (item.id === u.id ? res.user : item)) } : prev
      );
      notify(`Updated ${u.name} to ${res.user.planTier.toUpperCase()}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action not permitted.', 'error');
    }
  };

  const handleAddExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExName.trim()) return;
    try {
      const res = await apiRequest<{ exercise: Exercise }>('/api/admin/exercises', {
        method: 'POST',
        adminAuth: true,
        body: JSON.stringify({ name: newExName, muscleGroup: newExMuscle, equipment: newExEquip }),
      });
      setOverview((prev) => (prev ? { ...prev, exercises: [res.exercise, ...prev.exercises] } : prev));
      setNewExName('');
      notify('Exercise added to catalog.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not add exercise.', 'error');
    }
  };

  const handleDeleteExercise = async (id: string) => {
    try {
      await apiRequest(`/api/admin/exercises/${id}`, { method: 'DELETE', adminAuth: true });
      setOverview((prev) =>
        prev ? { ...prev, exercises: prev.exercises.filter((e) => e.id !== id) } : prev
      );
      notify('Exercise removed.', 'info');
    } catch {
      notify('Failed to remove exercise.', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    try {
      const res = await apiRequest<{ settings: PlatformSettings }>('/api/admin/settings', {
        method: 'PUT',
        adminAuth: true,
        body: JSON.stringify(settingsDraft),
      });
      setOverview((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      notify('Platform pricing and settings updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Only full admins can save settings.', 'error');
    }
  };

  if (statusLoading) {
    return (
      <div className="min-h-screen bg-[#0B0D0C] text-[#F4F6F2] flex items-center justify-center text-sm text-[#929B94]">
        Checking administrative access...
      </div>
    );
  }

  // Protected Admin Gate (First-Run Claim OR Passcode Login)
  if (!claimState.authenticated || !overview) {
    const needsClaim = !claimState.envConfigured && !claimState.claimed;
    return (
      <div className="min-h-screen bg-[#0B0D0C] text-[#F4F6F2] flex flex-col justify-center px-4 py-10">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <BrandLogo />
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#151917] p-7 space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#B7F36B] text-[#0B0D0C]">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold">
                  {needsClaim ? 'Claim REPWISE Admin Access' : 'Admin & Content Studio Sign In'}
                </h1>
                <p className="text-xs text-[#929B94]">
                  {needsClaim
                    ? 'First-run setup: choose an administrator passcode (min. 8 characters).'
                    : 'Enter your administrator passcode to unlock dashboard & AI studio.'}
                </p>
              </div>
            </div>

            {authError && (
              <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                {authError}
              </div>
            )}

            <form onSubmit={handleAdminAuth} className="space-y-4">
              {!needsClaim && (
                <div className="space-y-1.5">
                  <span className="text-xs text-[#929B94]">Session Role</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRoleChoice('admin')}
                      className={`min-h-[38px] rounded-xl text-xs font-semibold ${
                        roleChoice === 'admin'
                          ? 'bg-[#B7F36B] text-[#0B0D0C]'
                          : 'border border-white/12 text-[#929B94]'
                      }`}
                    >
                      Administrator
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoleChoice('content_manager')}
                      className={`min-h-[38px] rounded-xl text-xs font-semibold ${
                        roleChoice === 'content_manager'
                          ? 'bg-[#B7F36B] text-[#0B0D0C]'
                          : 'border border-white/12 text-[#929B94]'
                      }`}
                    >
                      Content Manager
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="admin-passcode" className="text-xs text-[#929B94]">
                  {needsClaim ? 'Create Admin Passcode' : 'Admin Passcode'}
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  minLength={8}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full min-h-[44px] rounded-xl border border-white/12 bg-transparent px-3.5 text-sm focus:border-[#B7F36B] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#B7F36B] text-sm font-semibold text-[#0B0D0C]"
              >
                {needsClaim ? 'Claim Admin & Enter Studio' : 'Unlock Admin Portal'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'studio', label: 'AI Studio', icon: Sparkles },
    { id: 'content', label: 'Content', icon: Film },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'exercises', label: 'Exercises', icon: Dumbbell },
    { id: 'programs', label: 'Programs', icon: Layers },
    { id: 'subscriptions', label: 'Subscriptions', icon: CreditCard },
    ...(overview.adminRole === 'admin' ? [{ id: 'xp' as const, label: 'XP ledger', icon: Zap }] : []),
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-[100dvh] bg-[#0B0D0C] pb-[var(--sab)] pl-[var(--sal)] pr-[var(--sar)] pt-[var(--sat)] text-[#F4F6F2] flex flex-col lg:flex-row">
      {/* Admin Sidebar */}
      <aside className="lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#101311] p-4 flex flex-col justify-between">
        <div className="space-y-4">
          <div className="flex items-center justify-between px-2">
            <BrandLogo />
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-[#B7F36B]/30 bg-[#B7F36B]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#B7F36B]">
                {overview.adminRole === 'content_manager' ? 'Content Mgr' : 'Admin'}
              </span>
              <button
                type="button"
                onClick={handleAdminLogout}
                aria-label="Lock admin session"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/12 px-2.5 text-xs font-semibold text-[#F4F6F2] transition hover:border-red-400/50 hover:text-red-400 lg:hidden"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Lock</span>
              </button>
            </div>
          </div>

          <nav
            className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0"
            aria-label="Admin navigation"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={(e) => {
                    setSection(item.id);
                    e.currentTarget.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 lg:border-transparent lg:py-2.5 ${
                    active
                      ? 'border-[#B7F36B] bg-[#B7F36B] text-[#0B0D0C]'
                      : 'border-white/10 text-[#929B94] hover:bg-white/5 hover:text-[#F4F6F2]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:flex flex-col gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={handleAdminLogout}
            className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-[#929B94] hover:text-red-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Lock Admin Session</span>
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <main className="flex-1 min-w-0 p-5 sm:p-8">
        <div className="mx-auto max-w-6xl space-y-6">
          {section === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs text-[#929B94]">REPWISE Platform Operations</p>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold">Executive Overview</h1>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('studio')}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Open AI Content Studio</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-[#151917] p-5">
                  <p className="text-xs text-[#929B94]">Registered / Active Users</p>
                  <p className="font-mono-tabular text-2xl font-bold mt-1">
                    {overview.stats.totalUsers} / {overview.stats.activeUsers}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#151917] p-5">
                  <p className="text-xs text-[#929B94]">Pro Subscribers · MRR</p>
                  <p className="font-mono-tabular text-2xl font-bold mt-1 text-[#B7F36B]">
                    {overview.stats.proSubscribers} · ${overview.stats.mrrUsd}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#151917] p-5">
                  <p className="text-xs text-[#929B94]">Logged Workout Sessions</p>
                  <p className="font-mono-tabular text-2xl font-bold mt-1">{overview.stats.totalWorkouts}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#151917] p-5">
                  <p className="text-xs text-[#929B94]">Content Views · Conversion</p>
                  <p className="font-mono-tabular text-2xl font-bold mt-1">
                    {overview.stats.totalContentViews.toLocaleString()} · {overview.stats.conversionRatePct}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold">Content-to-Athlete Growth Trajectory</h2>
                  <TrendLineChart data={overview.growthTrend} unit=" users" />
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-4">
                  <h2 className="font-display text-lg font-bold">Most Logged Exercises</h2>
                  <div className="divide-y divide-white/8 text-xs">
                    {overview.popularExercises.length === 0 && (
                      <p className="py-3 text-[#929B94]">No workouts have been logged yet.</p>
                    )}
                    {overview.popularExercises.map((pe) => (
                      <div key={pe.name} className="py-3 flex items-center justify-between">
                        <span className="font-medium">{pe.name}</span>
                        <span className="font-mono-tabular font-bold text-[#B7F36B]">
                          {pe.sessions} {pe.sessions === 1 ? 'session' : 'sessions'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {section === 'xp' && overview.adminRole === 'admin' && <AdminXpLedger />}

          {section === 'studio' && (
            <AdminAIStudio
              projects={overview.projects}
              setProjects={(updater) =>
                setOverview((prev) =>
                  prev
                    ? {
                        ...prev,
                        projects: typeof updater === 'function' ? updater(prev.projects) : updater,
                      }
                    : prev
                )
              }
              exercises={overview.exercises}
              integrations={overview.settings.integrations}
              onPublished={(video) => {
                setVideos((prev) => [video, ...prev.filter((v) => v.id !== video.id)]);
                setOverview((prev) =>
                  prev ? { ...prev, videos: [video, ...prev.videos.filter((v) => v.id !== video.id)] } : prev
                );
              }}
            />
          )}

          {section === 'users' && (
            <div className="rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-4">
              <h1 className="font-display text-2xl font-bold">User Management</h1>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[#929B94]">
                      <th className="py-2.5">Athlete</th>
                      <th className="py-2.5">Email</th>
                      <th className="py-2.5">Goal</th>
                      <th className="py-2.5">Plan</th>
                      <th className="py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {overview.users.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-3 text-[#929B94]">
                          {overview.adminRole === 'content_manager'
                            ? 'Athlete records are visible to full administrators only.'
                            : 'No registered athletes yet.'}
                        </td>
                      </tr>
                    )}
                    {overview.users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 font-semibold">{u.name}</td>
                        <td className="py-3 text-[#929B94]">{u.email}</td>
                        <td className="py-3">{u.profile.goal}</td>
                        <td className="py-3 font-mono-tabular text-[#B7F36B]">{u.planTier.toUpperCase()}</td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleToggleUserTier(u)}
                            className="rounded-lg border border-white/15 px-3 py-1.5 text-[11px] font-semibold hover:bg-white/5"
                          >
                            Switch to {u.planTier === 'pro' ? 'Free' : 'Pro'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'exercises' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddExercise}
                className="rounded-2xl border border-white/10 bg-[#151917] p-5 flex flex-wrap items-end gap-3"
              >
                <div className="flex-1 min-w-[200px] space-y-1">
                  <label htmlFor="adm-ex-name" className="text-xs text-[#929B94]">
                    New Exercise Name
                  </label>
                  <input
                    id="adm-ex-name"
                    type="text"
                    required
                    value={newExName}
                    onChange={(e) => setNewExName(e.target.value)}
                    placeholder="e.g., Cable Face Pull"
                    className="w-full rounded-xl border border-white/12 bg-transparent px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-ex-muscle" className="text-xs text-[#929B94]">
                    Muscle Group
                  </label>
                  <select
                    id="adm-ex-muscle"
                    value={newExMuscle}
                    onChange={(e) => setNewExMuscle(e.target.value as MuscleGroup)}
                    className="rounded-xl border border-white/12 bg-[#101311] px-3 py-2 text-sm"
                  >
                    {['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Abs & Core', 'Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Full Body'].map(
                      (m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="adm-ex-eq" className="text-xs text-[#929B94]">
                    Equipment
                  </label>
                  <input
                    id="adm-ex-eq"
                    type="text"
                    value={newExEquip}
                    onChange={(e) => setNewExEquip(e.target.value)}
                    className="rounded-xl border border-white/12 bg-transparent px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Exercise</span>
                </button>
              </form>

              <div className="rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-3">
                <h2 className="font-display text-lg font-bold">Catalog ({overview.exercises.length})</h2>
                <div className="divide-y divide-white/8 text-xs">
                  {overview.exercises.map((ex) => (
                    <div key={ex.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-sm">{ex.name}</p>
                        <p className="text-[#929B94]">
                          {ex.muscleGroup} · {ex.equipment} · {ex.difficulty} · {ex.location}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteExercise(ex.id)}
                        aria-label={`Delete ${ex.name}`}
                        className="p-2 text-[#929B94] hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {section === 'programs' && (
            <div className="rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-4">
              <h1 className="font-display text-2xl font-bold">Workout Program Templates</h1>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {overview.programs.map((p) => (
                  <div key={p.id} className="rounded-xl border border-white/10 p-4 space-y-2">
                    <p className="text-xs text-[#B7F36B]">{p.split} · {p.goal}</p>
                    <h2 className="font-display text-base font-bold">{p.title}</h2>
                    <p className="font-mono-tabular text-xs text-[#929B94]">
                      {p.exercises.length} exercises · {p.durationMin} min · {p.scheduledDays.join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'content' && (
            <div className="rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-2xl font-bold">Published Explore Content</h1>
                <button
                  type="button"
                  onClick={() => setSection('studio')}
                  className="rounded-xl bg-[#B7F36B] px-4 py-2 text-xs font-semibold text-[#0B0D0C]"
                >
                  Create New Video
                </button>
              </div>
              <div className="divide-y divide-white/8 text-xs">
                {overview.videos.length === 0 && (
                  <p className="py-3.5 text-[#929B94]">No videos published yet.</p>
                )}
                {overview.videos.map((v) => (
                  <div key={v.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-sm">{v.title}</p>
                      <p className="text-[#929B94]">
                        {v.category} · {v.creator} · {v.durationSec}s
                      </p>
                    </div>
                    <div className="font-mono-tabular text-right">
                      <div>{v.views.toLocaleString()} views · {v.completionRate}% completion</div>
                      <div className="text-[#B7F36B]">{v.appConversions} app conversions</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'analytics' && (
            <div className="space-y-5">
              <h1 className="font-display text-2xl font-bold">Content Acquisition & Conversion Analytics</h1>
              <div className="rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-4">
                <p className="text-xs text-[#929B94]">Views by published educational reel</p>
                <ActivityBarChart
                  data={overview.videos.slice(0, 7).map((v) => ({
                    label: v.title.split(' ').slice(0, 2).join(' '),
                    value: v.views,
                    highlight: true,
                  }))}
                  unit=" views"
                />
              </div>
            </div>
          )}

          {section === 'subscriptions' && (
            <div className="rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-4">
              <h1 className="font-display text-2xl font-bold">Subscriptions & Payment Ledger</h1>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[#929B94]">
                      <th className="py-2.5">Member</th>
                      <th className="py-2.5">Plan</th>
                      <th className="py-2.5">Provider</th>
                      <th className="py-2.5 text-right">Amount</th>
                      <th className="py-2.5 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {overview.payments.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-3 text-[#929B94]">No payments recorded yet.</td>
                      </tr>
                    )}
                    {overview.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 font-semibold">{p.userName}</td>
                        <td className="py-3">{p.planLabel}</td>
                        <td className="py-3 uppercase">{p.provider}</td>
                        <td className="py-3 font-mono-tabular text-right">
                          {p.currency === 'NGN' ? `₦${p.amount.toLocaleString()}` : `$${p.amount}`}
                        </td>
                        <td className="py-3 font-mono-tabular text-right text-[#929B94]">
                          {p.createdAt.slice(0, 10)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'settings' && settingsDraft && (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              <div className="rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-5">
                <h1 className="font-display text-2xl font-bold">Platform Pricing & Configuration</h1>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <label className="text-xs text-[#929B94]">USD Monthly ($)</label>
                    <input
                      type="number"
                      value={settingsDraft.pricing.usdMonthly}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          pricing: { ...settingsDraft.pricing, usdMonthly: Number(e.target.value) },
                        })
                      }
                      className="w-full rounded-xl border border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-[#929B94]">USD Yearly ($)</label>
                    <input
                      type="number"
                      value={settingsDraft.pricing.usdYearly}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          pricing: { ...settingsDraft.pricing, usdYearly: Number(e.target.value) },
                        })
                      }
                      className="w-full rounded-xl border border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-[#929B94]">NGN Monthly (₦)</label>
                    <input
                      type="number"
                      value={settingsDraft.pricing.ngnMonthly}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          pricing: { ...settingsDraft.pricing, ngnMonthly: Number(e.target.value) },
                        })
                      }
                      className="w-full rounded-xl border border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs text-[#929B94]">NGN Yearly (₦)</label>
                    <input
                      type="number"
                      value={settingsDraft.pricing.ngnYearly}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          pricing: { ...settingsDraft.pricing, ngnYearly: Number(e.target.value) },
                        })
                      }
                      className="w-full rounded-xl border border-white/12 bg-transparent px-3 py-2 font-mono-tabular text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-[#B7F36B] px-5 text-xs font-semibold text-[#0B0D0C]"
                >
                  Save Settings
                </button>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#151917] p-6 space-y-3">
                <h2 className="font-display text-lg font-bold">Connected Services & Environment Status</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  {[
                    ['Gemini AI (Planner, Coach, Studio)', settingsDraft.integrations.geminiConfigured],
                    ['Stripe Payments (USD)', settingsDraft.integrations.stripeConfigured],
                    ['Paystack Payments (NGN)', settingsDraft.integrations.paystackConfigured],
                    ['AI Voice Synthesis (TTS)', settingsDraft.integrations.ttsConfigured],
                    ['Server MP4 Video Renderer', settingsDraft.integrations.videoRendererConfigured],
                    ['Google Sign-In OAuth', settingsDraft.integrations.googleAuthConfigured],
                    ['Email Delivery', settingsDraft.integrations.emailConfigured],
                  ].map(([label, ok]) => (
                    <div key={String(label)} className="flex items-center justify-between rounded-xl border border-white/10 p-3">
                      <span>{label}</span>
                      <span className={ok ? 'text-[#B7F36B] font-semibold' : 'text-[#929B94]'}>
                        {ok ? 'Connected' : /TTS|MP4/.test(String(label)) ? 'Not Available Yet' : 'Requires Env Setup'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};

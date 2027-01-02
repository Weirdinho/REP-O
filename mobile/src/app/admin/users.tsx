import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import type { User } from '@shared/types/repwise';
import { useAdmin } from '@/components/admin/AdminContext';
import { Badge, Button, Card, EmptyState, ErrorBanner, Field, Screen, Segmented, Sheet, Text } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/state/AppContext';

export default function AdminUsers() {
  const { overview, setOverview, reload } = useAdmin();
  const { notify } = useApp();
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const users = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (overview?.users ?? []).filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [overview, query]);
  if (!overview) return null;

  const patch = async (u: User, body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ user: User }>(`/api/admin/users/${u.id}`, { method: 'PATCH', admin: true, body });
      setOverview((p) => (p ? { ...p, users: p.users.map((x) => (x.id === u.id ? res.user : x)) } : p));
      setSel(res.user);
      notify(msg.replace('{name}', u.name), 'success');
    } catch (err) {
      setError(errorMessage(err, 'Action not permitted.'));
    } finally {
      setBusy(false);
    }
  };

  /** For somebody who lost their authenticator and recovery codes. */
  const resetSecondStep = async (u: User) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/users/${u.id}/second-step`, { method: 'DELETE', admin: true });
      notify(`${u.name} sets up a new second step the next time.`, 'success');
    } catch (err) {
      setError(errorMessage(err, 'Action not permitted.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen onRefresh={reload} edges={[]}>
      <Text v="title">User Management</Text>
      <Field placeholder="Search name or email" value={query} onChangeText={setQuery} autoCapitalize="none" />
      {users.length === 0 && (
        <EmptyState
          icon="people-outline"
          title={overview.adminRole === 'content_manager' ? 'Restricted' : 'No athletes found'}
          body={overview.adminRole === 'content_manager' ? 'Athlete records are visible to full administrators only.' : 'No registered athletes match.'}
        />
      )}
      {users.map((u) => (
        <Card key={u.id} onPress={() => { setError(null); setSel(u); }} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text v="bodyStrong" style={{ flex: 1 }}>{u.name}</Text>
            <Badge label={u.planTier} tone={u.planTier === 'pro' ? 'accent' : 'muted'} />
          </View>
          <Text v="small" tone="muted">{u.email}</Text>
          <Text v="small" tone="soft">{u.profile?.goal} · {u.role}</Text>
        </Card>
      ))}
      <Sheet visible={!!sel} onClose={() => setSel(null)} title={sel?.name}>
        {sel && (
          <>
            <Text tone="muted">{sel.email}</Text>
            <Text v="small" tone="soft">
              {sel.subscriptionStatus} · joined {sel.createdAt.slice(0, 10)} · {sel.emailVerified ? 'email verified' : 'email unverified'}
            </Text>
            <ErrorBanner message={error} />
            <Text v="caption" tone="soft">Plan</Text>
            <Segmented
              options={[{ value: 'free', label: 'Free' }, { value: 'pro', label: 'Pro' }]}
              value={sel.planTier}
              onChange={(v) => v !== sel.planTier && void patch(sel, { planTier: v }, `Updated {name} to ${v.toUpperCase()}.`)}
            />
            <Text v="caption" tone="soft">Role</Text>
            <Segmented
              options={[{ value: 'consumer', label: 'Athlete' }, { value: 'content_manager', label: 'Content' }, { value: 'admin', label: 'Admin' }]}
              value={sel.role}
              onChange={(v) => v !== sel.role && void patch(sel, { role: v }, `Updated {name}'s role.`)}
            />
            {sel.role !== 'consumer' && (
              <Button title="Reset second step" variant="secondary" loading={busy} onPress={() => void resetSecondStep(sel)} />
            )}
            {!sel.emailVerified && (
              <Button title="Mark email verified" variant="secondary" loading={busy} onPress={() => void patch(sel, { emailVerified: true }, 'Email marked verified.')} />
            )}
          </>
        )}
      </Sheet>
    </Screen>
  );
}

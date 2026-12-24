import React from 'react';
import { View } from 'react-native';
import { useAdmin } from '@/components/admin/AdminContext';
import { Badge, Card, EmptyState, Screen, Text } from '@/components/ui';

export default function AdminPayments() {
  const { overview, reload } = useAdmin();
  if (!overview) return null;
  return (
    <Screen onRefresh={reload} edges={[]}>
      <Text v="title">Subscriptions & Payment Ledger</Text>
      {overview.payments.length === 0 && (
        <EmptyState icon="card-outline" title="No payments recorded yet" body={overview.adminRole === 'content_manager' ? 'Payment records are visible to full administrators only.' : undefined} />
      )}
      {overview.payments.map((p) => (
        <Card key={p.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text v="bodyStrong">{p.userName}</Text>
            <Text v="mono">{p.currency === 'NGN' ? `₦${p.amount.toLocaleString()}` : `$${p.amount}`}</Text>
          </View>
          <Text v="small" tone="muted">{p.planLabel} · {p.provider.toUpperCase()} · {p.createdAt.slice(0, 10)}</Text>
          <Badge label={p.status} tone={p.status === 'succeeded' ? 'accent' : 'muted'} />
        </Card>
      ))}
    </Screen>
  );
}

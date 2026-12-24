/** Shared chrome for the sign-in / sign-up / forgot-password screens. */
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { BrandMark, Card, ErrorBanner, IconButton, Row, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme';

export const AuthShell: React.FC<{
  title: string;
  subtitle: string;
  error?: string | null;
  info?: string | null;
  children: React.ReactNode;
  onBack?: () => void;
}> = ({ title, subtitle, error, info, children, onBack }) => {
  const t = useTheme();
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/welcome')));
  return (
    <Screen keyboard edges={['top', 'bottom']} contentStyle={{ gap: 20, paddingTop: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 2 }}>
          <IconButton name="chevron-back" label="Back" onPress={back} style={{ marginLeft: -8 }} />
          <Text v="caption" tone="muted">Back</Text>
        </Row>
        <BrandMark size={26} />
      </Row>
      <Card style={{ padding: 20, gap: 16 }}>
        <View style={{ gap: 6 }}>
          <Text v="title" accessibilityRole="header">{title}</Text>
          <Text v="small" tone="muted">{subtitle}</Text>
        </View>
        {error ? <ErrorBanner message={error} /> : null}
        {info ? (
          <View style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: t.accent, backgroundColor: 'rgba(183,243,107,0.10)' }}>
            <Text v="small">{info}</Text>
          </View>
        ) : null}
        {children}
      </Card>
    </Screen>
  );
};

/** Shared chrome for the sign-in / sign-up / forgot-password screens. */
import React from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { BrandMark, ErrorBanner, IconButton, Row, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme';

export const AuthShell: React.FC<{
  title: string;
  subtitle: string;
  error?: string | null;
  info?: string | null;
  children: React.ReactNode;
  onBack?: () => void;
  /** Shown as a progress bar, e.g. { current: 1, total: 2, label: 'Account' } for sign-up. */
  step?: { current: number; total: number; label: string; next: string };
}> = ({ title, subtitle, error, info, children, onBack, step }) => {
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
      {step ? (
        <View accessible accessibilityLabel={`Step ${step.current} of ${step.total}: ${step.label}`} style={{ gap: 6 }}>
          <Row style={{ gap: 6 }}>
            {Array.from({ length: step.total }).map((_, i) => (
              <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < step.current ? t.accent : 'rgba(255,255,255,0.15)' }} />
            ))}
          </Row>
          <Text v="caption" tone="muted">Step {step.current} of {step.total} · {step.label}  →  {step.next}</Text>
        </View>
      ) : null}
      <View style={{ gap: 16, paddingTop: 8 }}>
        <View style={{ gap: 6 }}>
          <Text v="display" accessibilityRole="header" style={{ fontSize: 30, lineHeight: 34 }}>{title}</Text>
          <Text v="small" tone="muted">{subtitle}</Text>
        </View>
        {error ? <ErrorBanner message={error} /> : null}
        {info ? (
          <View style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: t.accent, backgroundColor: 'rgba(183,243,107,0.10)' }}>
            <Text v="small">{info}</Text>
          </View>
        ) : null}
        {children}
      </View>
    </Screen>
  );
};

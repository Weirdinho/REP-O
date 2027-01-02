/** Shared UI kit for the REPWISE mobile app. Styled with the same tokens as the website. */
import { BottomSheet } from '@/components/BottomSheet';
import { AvatarArt } from '@/components/AvatarArt';
import { resolveAvatarId } from '@shared/data/avatars.ts';
import React, { useEffect, useRef } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text as RNText, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { holdRemoval } from '@shared/utils/removals';
import { fonts, radius, useTheme } from '@/theme';

/** Corners that run into the sides without a visible start, as iOS draws them itself. Android ignores it. */
export const corners = { borderCurve: 'continuous' } as const;

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const Icon: React.FC<{ name: IconName; size?: number; color?: string }> = ({ name, size = 20, color }) => {
  const t = useTheme();
  return <Ionicons name={name} size={size} color={color ?? t.text} />;
};

export function tap(): void {
  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
}
export function success(): void {
  if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

type Variant = 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'small' | 'caption' | 'mono' | 'label';
const textStyles: Record<Variant, TextStyle> = {
  display: { fontFamily: fonts.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  title: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 27, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  heading: { fontFamily: fonts.displayBold, fontSize: 17, lineHeight: 22, fontVariant: ['tabular-nums'] },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  caption: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 16 },
  mono: { fontFamily: fonts.mono, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.bodyBold, fontSize: 11, lineHeight: 14, letterSpacing: 1.1, textTransform: 'uppercase' },
};

export const Text: React.FC<
  React.ComponentProps<typeof RNText> & { v?: Variant; tone?: 'text' | 'muted' | 'soft' | 'accent' | 'danger' | 'onAccent' }
> = ({ v = 'body', tone = 'text', style, ...rest }) => {
  const t = useTheme();
  const color =
    tone === 'muted' ? t.muted : tone === 'soft' ? t.soft : tone === 'accent' ? t.accentText : tone === 'danger' ? t.danger : tone === 'onAccent' ? t.onAccent : t.text;
  // Headings break into lines of similar length where the system can do that (Android); iOS avoids a single word on the last line by itself.
  const balance = v === 'display' || v === 'title' || v === 'heading' ? ({ textBreakStrategy: 'balanced', lineBreakStrategyIOS: 'standard' } as const) : undefined;
  return <RNText {...balance} {...rest} style={[textStyles[v], { color }, style]} />;
};

export const BrandMark: React.FC<{ size?: number; word?: boolean }> = ({ size = 28, word = true }) => {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <Rect width="32" height="32" rx="8" fill={t.isDark ? '#151917' : '#111412'} />
        <Circle cx="16" cy="8.5" r="2.2" fill="#F4F6F2" />
        <Path d="M16 11.2V19.2" stroke="#F4F6F2" strokeWidth="2.2" strokeLinecap="round" />
        <Path d="M8.5 13.5L16 12.2L23.5 13.5" stroke="#B7F36B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M16 19.2L11.5 25.5" stroke="#F4F6F2" strokeWidth="2.2" strokeLinecap="round" />
        <Path d="M16 19.2L20.5 25.5" stroke="#F4F6F2" strokeWidth="2.2" strokeLinecap="round" />
      </Svg>
      {word && <Text v="heading" style={{ fontSize: size * 0.68, letterSpacing: 0.5 }}>REPWISE</Text>}
    </View>
  );
};

/** Screen wrapper: safe areas, background, optional scrolling with pull-to-refresh. */
export const Screen: React.FC<{
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Array<'top' | 'bottom'>;
  onRefresh?: () => Promise<void> | void;
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
  footer?: React.ReactNode;
}> = ({ children, scroll = true, edges = ['top'], onRefresh, contentStyle, keyboard, footer }) => {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = React.useState(false);
  const pad = {
    paddingTop: edges.includes('top') ? insets.top : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
  };
  const body = scroll ? (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={[{ padding: 16, paddingBottom: footer ? 32 : 96, gap: 16 }, contentStyle]} // room for the last control to scroll clear of the AI Coach button
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      showsVerticalScrollIndicator={false}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            tintColor={t.accentText}
            colors={[t.accent]}
            progressBackgroundColor={t.surface}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                await onRefresh();
              } finally {
                setRefreshing(false);
              }
            }}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1, padding: 16, gap: 16 }, contentStyle]}>{children}</View>
  );
  const inner = (
    <View style={[{ flex: 1, backgroundColor: t.bg }, pad]}>
      {body}
      {footer}
    </View>
  );
  // "padding" on both platforms: Android draws edge to edge, so the window does not shrink for the keyboard by itself.
  return keyboard ? (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
      {inner}
    </KeyboardAvoidingView>
  ) : (
    inner
  );
};

export const Card: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; alt?: boolean }> = ({
  children,
  style,
  onPress,
  alt,
}) => {
  const t = useTheme();
  const s: StyleProp<ViewStyle> = [
    corners,
    { backgroundColor: alt ? t.surfaceAlt : t.surface, borderColor: t.border, borderWidth: StyleSheet.hairlineWidth * 1.5, borderRadius: radius.lg, padding: 16, gap: 10 },
    style,
  ];
  if (onPress)
    return (
      <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [s, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        {children}
      </Pressable>
    );
  return <View style={s}>{children}</View>;
};

export const Button: React.FC<{
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ title, onPress, variant = 'primary', loading, disabled, icon, small, style }) => {
  const t = useTheme();
  const bg = variant === 'primary' ? t.accent : variant === 'danger' ? 'transparent' : variant === 'secondary' ? t.surface : 'transparent';
  const fg = variant === 'primary' ? t.onAccent : variant === 'danger' ? t.danger : t.text;
  const border = variant === 'secondary' ? t.border : variant === 'danger' ? t.danger : 'transparent';
  const off = disabled || loading;
  return (
    <Pressable
      onPress={() => { tap(); onPress(); }}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      hitSlop={small ? 4 : 0}
      style={({ pressed }) => [
        corners,
        {
          minHeight: small ? 40 : 50,
          borderRadius: radius.md,
          paddingHorizontal: small ? 14 : 20,
          backgroundColor: bg,
          borderColor: border,
          borderWidth: border === 'transparent' ? 0 : 1,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          opacity: off ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <RNText style={{ color: fg, fontFamily: fonts.bodyBold, fontSize: small ? 13 : 15 }}>{title}</RNText>
    </Pressable>
  );
};

export const IconButton: React.FC<{ name: IconName; onPress: () => void; label: string; size?: number; color?: string; style?: StyleProp<ViewStyle> }> = ({
  name, onPress, label, size = 22, color, style,
}) => {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => { tap(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }, style]}
    >
      <Ionicons name={name} size={size} color={color ?? t.text} />
    </Pressable>
  );
};

export const Field: React.FC<
  TextInputProps & { label?: string; error?: string | null; hint?: string; right?: React.ReactNode }
> = ({ label, error, hint, right, style, ...rest }) => {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text v="caption" tone="soft">{label}</Text> : null}
      <View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={t.muted}
          selectionColor={t.accentText}
          {...rest}
          style={[
            corners,
            {
              minHeight: 50,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: error ? t.danger : t.border,
              backgroundColor: t.surfaceAlt,
              color: t.text,
              paddingHorizontal: 14,
              paddingRight: right ? 48 : 14,
              paddingVertical: rest.multiline ? 12 : 0,
              fontFamily: fonts.body,
              fontSize: 15,
              textAlignVertical: rest.multiline ? 'top' : 'center',
            },
            style,
          ]}
        />
        {right ? <View style={{ position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center' }}>{right}</View> : null}
      </View>
      {error ? <Text v="small" tone="danger">{error}</Text> : hint ? <Text v="small" tone="muted">{hint}</Text> : null}
    </View>
  );
};

export const Chip: React.FC<{ label: string; selected?: boolean; onPress?: () => void; icon?: IconName }> = ({ label, selected, onPress, icon }) => {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress ? () => { tap(); onPress(); } : undefined}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      hitSlop={{ top: 5, bottom: 5 }}
      style={({ pressed }) => ({
        minHeight: 36,
        paddingHorizontal: 14,
        borderRadius: radius.pill,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: selected ? t.accent : t.surface,
        borderWidth: 1,
        borderColor: selected ? t.accent : t.border,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      {icon ? <Ionicons name={icon} size={14} color={selected ? t.onAccent : t.muted} /> : null}
      <RNText style={{ color: selected ? t.onAccent : t.soft, fontFamily: fonts.bodySemi, fontSize: 13 }}>{label}</RNText>
    </Pressable>
  );
};

export const ChipRow: React.FC<{ children: React.ReactNode; wrap?: boolean }> = ({ children, wrap }) =>
  wrap ? (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
  ) : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
      {children}
    </ScrollView>
  );

export const Segmented: React.FC<{ options: Array<{ value: string; label: string }>; value: string; onChange: (v: string) => void }> = ({
  options, value, onChange,
}) => {
  const t = useTheme();
  return (
    <View style={{ ...corners, flexDirection: 'row', backgroundColor: t.surfaceAlt, borderRadius: radius.md, padding: 3, borderWidth: 1, borderColor: t.border }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => { tap(); onChange(o.value); }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 4, bottom: 4 }}
            style={{ ...corners, flex: 1, minHeight: 38, borderRadius: radius.sm + 1, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.accent : 'transparent' }}
          >
            <RNText style={{ color: on ? t.onAccent : t.muted, fontFamily: fonts.bodyBold, fontSize: 13 }}>{o.label}</RNText>
          </Pressable>
        );
      })}
    </View>
  );
};

export const Badge: React.FC<{ label: string; tone?: 'accent' | 'muted' | 'danger' }> = ({ label, tone = 'accent' }) => {
  const t = useTheme();
  const bg = tone === 'accent' ? t.accent : tone === 'danger' ? t.danger : t.surfaceAlt;
  const fg = tone === 'muted' ? t.muted : tone === 'danger' ? '#fff' : t.onAccent;
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3, borderWidth: tone === 'muted' ? 1 : 0, borderColor: t.border }}>
      <RNText style={{ color: fg, fontFamily: fonts.bodyBold, fontSize: 10.5, letterSpacing: 0.6, textTransform: 'uppercase' }}>{label}</RNText>
    </View>
  );
};

export const Row: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle> }> = ({ children, style }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>{children}</View>
);

export const Stat: React.FC<{ label: string; value: string; sub?: string; style?: StyleProp<ViewStyle> }> = ({ label, value, sub, style }) => (
  <Card style={[{ flex: 1, padding: 14, gap: 4 }, style]}>
    <Text v="label" tone="muted">{label}</Text>
    <Text v="title" style={{ fontFamily: fonts.mono, fontSize: 24 }}>{value}</Text>
    {sub ? <Text v="small" tone="muted">{sub}</Text> : null}
  </Card>
);

export const SectionHeader: React.FC<{ title: string; action?: { label: string; onPress: () => void } }> = ({ title, action }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
    <Text v="heading">{title}</Text>
    {action ? (
      <Pressable onPress={action.onPress} hitSlop={8} accessibilityRole="button">
        <Text v="caption" tone="accent">{action.label}</Text>
      </Pressable>
    ) : null}
  </View>
);

export const Divider: React.FC = () => {
  const t = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border }} />;
};

/** Placeholder block that breathes. Size it like the content it stands in for so nothing jumps. */
export const Skeleton: React.FC<{ width?: number | `${number}%`; height?: number; style?: StyleProp<ViewStyle> }> = ({ width = '100%', height = 14, style }) => {
  const t = useTheme();
  const v = React.useRef(new Animated.Value(0.5)).current;
  React.useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((off) => { if (live && !off) loop.start(); }).catch(() => undefined);
    return () => { live = false; loop.stop(); };
  }, [v]);
  return <Animated.View style={[{ width, height, borderRadius: 8, backgroundColor: t.surfaceAlt, opacity: v }, style]} />;
};
export const SkeletonCard: React.FC<{ lines?: number; label?: string }> = ({ lines = 2, label = 'Loading' }) => (
  <Card>
    <View accessible accessibilityLabel={label} style={{ gap: 12 }}>
      <Skeleton width="45%" height={20} />
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} width={i === lines - 1 ? '65%' : '100%'} />)}
    </View>
  </Card>
);

/** Rows of a list: a picture or icon, two lines, and a value at the end. */
export const SkeletonRows: React.FC<{ rows?: number; label: string; picture?: boolean }> = ({ rows = 4, label, picture = true }) => (
  <Card>
    <View accessible accessibilityLabel={label} accessibilityState={{ busy: true }} style={{ gap: 16 }}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {picture ? <Skeleton width={40} height={40} style={{ borderRadius: radius.md }} /> : null}
          <View style={{ flex: 1, gap: 8 }}><Skeleton width={(['55%', '70%', '40%'] as const)[i % 3]} /><Skeleton width="35%" height={11} /></View>
          <Skeleton width={44} />
        </View>
      ))}
    </View>
  </Card>
);
/** A chart: a title and bars of different heights. */
export const SkeletonChart: React.FC<{ label: string }> = ({ label }) => (
  <Card>
    <View accessible accessibilityLabel={label} accessibilityState={{ busy: true }} style={{ gap: 16 }}>
      <Skeleton width="45%" height={20} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, height: 120 }}>{[54, 84, 46, 103, 72, 89, 62, 110].map((h, i) => <View key={i} style={{ flex: 1 }}><Skeleton height={h} style={{ borderRadius: 6 }} /></View>)}</View>
    </View>
  </Card>
);
/** Several cards under each other. */
export const SkeletonCards: React.FC<{ cards?: number; lines?: number; label: string }> = ({ cards = 3, lines = 2, label }) => (
  <View style={{ gap: 12 }}>{Array.from({ length: cards }, (_, i) => <SkeletonCard key={i} lines={lines} label={i ? undefined : label} />)}</View>
);

export const Loading: React.FC<{ label?: string }> = ({ label }) => {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: t.bg }}>
      <ActivityIndicator color={t.accentText} size="large" />
      {label ? <Text v="small" tone="muted">{label}</Text> : null}
    </View>
  );
};

export const EmptyState: React.FC<{ icon?: IconName; title: string; body?: string; action?: { label: string; onPress: () => void } }> = ({
  icon = 'barbell-outline', title, body, action,
}) => {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: 28, gap: 10 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.surfaceAlt, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border }}>
        <Ionicons name={icon} size={26} color={t.muted} />
      </View>
      <Text v="heading" style={{ textAlign: 'center' }}>{title}</Text>
      {body ? <Text v="small" tone="muted" style={{ textAlign: 'center' }}>{body}</Text> : null}
      {action ? <Button title={action.label} onPress={action.onPress} small style={{ marginTop: 6 }} /> : null}
    </View>
  );
};

export const ErrorBanner: React.FC<{ message: string | null; onRetry?: () => void }> = ({ message, onRetry }) => {
  const t = useTheme();
  if (!message) return null;
  return (
    <View style={{ ...corners, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: t.danger, backgroundColor: t.isDark ? 'rgba(255,122,122,0.08)' : 'rgba(192,57,43,0.06)' }}>
      <Ionicons name="alert-circle-outline" size={20} color={t.danger} />
      <Text v="small" style={{ flex: 1 }}>{message}</Text>
      {onRetry ? <Button title="Retry" onPress={onRetry} variant="ghost" small /> : null}
    </View>
  );
};

/** Bottom sheet with an optional title. */
export const Sheet: React.FC<{ visible: boolean; onClose: () => void; title?: string; footer?: React.ReactNode; children: React.ReactNode }> = ({ visible, onClose, title, footer, children }) => (
  <BottomSheet visible={visible} onClose={onClose} footer={footer} header={title ? <Text v="title" accessibilityRole="header">{title}</Text> : undefined}>{children}</BottomSheet>
);

/** Simple confirm dialog built on Sheet (consistent on both platforms). */
export const ConfirmSheet: React.FC<{
  visible: boolean; title: string; body?: string; confirmLabel: string; cancelLabel?: string; destructive?: boolean; loading?: boolean;
  onConfirm: () => void; onClose: () => void;
}> = ({ visible, title, body, confirmLabel, cancelLabel = 'Cancel', destructive, loading, onConfirm, onClose }) => (
  <Sheet visible={visible} onClose={onClose} title={title}>
    {body ? <Text tone="soft">{body}</Text> : null}
    <Button title={confirmLabel} onPress={onConfirm} variant={destructive ? 'danger' : 'primary'} loading={loading} />
    <Button title={cancelLabel} onPress={onClose} variant="ghost" />
  </Sheet>
);

export const ProgressBar: React.FC<{ value: number }> = ({ value }) => {
  const t = useTheme();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: t.surfaceAlt, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', backgroundColor: t.accent }} />
    </View>
  );
};

/** With `seed` (the account id) this shows the gallery avatar; without it, an initials badge. */
export const Avatar: React.FC<{ name: string; uri?: string; avatarId?: string | null; seed?: string; size?: number }> = ({ name, avatarId, seed, size = 44 }) => {
  const t = useTheme();
  if (seed !== undefined) return <AvatarArt id={resolveAvatarId(avatarId, seed)} size={size} />;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'R';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
      <RNText style={{ color: t.onAccent, fontFamily: fonts.displayBold, fontSize: size * 0.38 }}>{initials}</RNText>
    </View>
  );
};

export const ListRow: React.FC<{ icon?: IconName; /** Instead of the icon, for example a picture. */ left?: React.ReactNode; title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; destructive?: boolean }> = ({
  icon, left, title, subtitle, right, onPress, destructive,
}) => {
  const t = useTheme();
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6 }}>
      {left ?? (icon ? <Ionicons name={icon} size={20} color={destructive ? t.danger : t.muted} /> : null)}
      <View style={{ flex: 1 }}>
        <Text v="bodyStrong" tone={destructive ? 'danger' : 'text'}>{title}</Text>
        {subtitle ? <Text v="small" tone="muted">{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={t.muted} /> : null)}
    </View>
  );
  return onPress ? (
    <Pressable onPress={() => { tap(); onPress(); }} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>{content}</Pressable>
  ) : content;
};

export const Header: React.FC<{ title: string; subtitle?: string; onBack?: () => void; right?: React.ReactNode }> = ({ title, subtitle, onBack, right }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
    {onBack ? <IconButton name="chevron-back" label="Back" onPress={onBack} style={{ marginLeft: -8 }} /> : null}
    <View style={{ flex: 1 }}>
      <Text v="title" numberOfLines={1}>{title}</Text>
      {subtitle ? <Text v="small" tone="muted" numberOfLines={1}>{subtitle}</Text> : null}
    </View>
    {right}
  </View>
);

type ToastData = { id: string; title: string; tone: 'success' | 'info' | 'error'; action?: { label: string; run: () => void }; removal?: string };
/**
 * Messages above everything, driven by AppContext.notify. Plain ones come from the top, where they cover no control. One with a button (Undo, Try
 * again) stands at the bottom, within reach of a thumb, above the tab bar and beside the corner where the AI Coach button rests.
 */
export const ToastHost: React.FC<{ toasts: ToastData[]; onDismiss: (id: string) => void }> = ({ toasts, onDismiss }) => {
  const insets = useSafeAreaInsets();
  const show = (list: ToastData[], from: number) => list.map((x) => <ToastItem key={x.id} toast={x} from={from} onDismiss={onDismiss} />);
  return (
    <>
      <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 8, gap: 8 }}>{show(toasts.filter((x) => !x.action), -12)}</View>
      <View pointerEvents="box-none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 16, right: 80, bottom: insets.bottom + 56 + 12, gap: 8 }}>{show(toasts.filter((x) => x.action), 12)}</View>
    </>
  );
};
const ToastItem: React.FC<{ toast: ToastData; from: number; onDismiss: (id: string) => void }> = ({ toast: x, from, onDismiss }) => {
  const t = useTheme();
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [a]);
  const border = x.tone === 'error' ? t.danger : x.tone === 'success' ? t.accent : t.border;
  return (
    <Animated.View style={[corners, { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }], backgroundColor: t.surface, borderColor: border, borderWidth: 1, borderRadius: radius.md, paddingLeft: 14, paddingRight: x.action ? 4 : 14, paddingVertical: x.action ? 2 : 12, flexDirection: 'row', gap: 10, alignItems: 'center' }]}>
      {x.removal ? null : <Ionicons name={x.tone === 'error' ? 'alert-circle' : x.tone === 'success' ? 'checkmark-circle' : 'information-circle'} size={20} color={x.tone === 'error' ? '#FF7A7A' : t.accentText} />}
      <RNText style={{ color: t.text, fontFamily: fonts.bodySemi, fontSize: 13.5, flex: 1, paddingVertical: x.action ? 10 : 0 }}>{x.title}</RNText>
      {x.action ? (
        <Pressable
          onPressIn={() => { if (x.removal) holdRemoval(x.removal, true); }}
          onPressOut={() => { if (x.removal) holdRemoval(x.removal, false); }}
          onPress={() => { tap(); x.action!.run(); onDismiss(x.id); }}
          accessibilityRole="button"
          style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 14, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
        >
          <RNText style={{ color: t.accentText, fontFamily: fonts.bodyBold, fontSize: 14 }}>{x.action.label}</RNText>
        </Pressable>
      ) : null}
    </Animated.View>
  );
};

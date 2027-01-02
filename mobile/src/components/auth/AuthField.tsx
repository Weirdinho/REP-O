import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import { Icon, Text, tap, type IconName } from '@/components/ui';
import { fonts, useTheme } from '@/theme';

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  value: string;
  icon?: IconName;
  error?: string | null;
  /** Quiet confirmation shown under the field, e.g. "Passwords match". */
  ok?: string;
  /** Makes this a password field; fields sharing the same object show and hide together. */
  reveal?: { shown: boolean; toggle: () => void };
  hideToggle?: boolean;
  mono?: boolean;
  ref?: React.Ref<TextInputInstance>;
};

/** One field on the signed-out screens (same design as the website's AuthField): the label rests in the box and lifts when in use. */
export function AuthField({ label, value, icon, error, ok, reveal, hideToggle, mono, ref, onFocus, onBlur, ...rest }: Props) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const lifted = focused || value.length > 0;
  const lift = useRef(new Animated.Value(lifted ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(lift, { toValue: lifted ? 1 : 0, duration: 150, useNativeDriver: true }).start();
  }, [lift, lifted]);

  const left = icon ? 50 : 16;
  const line = error ? '#FF8A80' : focused ? t.accent : 'rgba(255,255,255,0.10)';
  return (
    <View style={{ gap: 6 }}>
      <View style={{ height: 60, borderCurve: 'continuous', borderRadius: 16, borderWidth: 1.5, borderColor: line, backgroundColor: 'rgba(23,27,25,0.94)', justifyContent: 'center' }}>
        {icon ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 16 }}>
            <Icon name={icon} size={20} color={error ? '#FF8A80' : focused ? t.accent : t.muted} />
          </View>
        ) : null}
        <Animated.Text
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no"
          style={{
            position: 'absolute', left, top: 17, fontFamily: fonts.body, fontSize: 16, lineHeight: 22, color: '#A3ACA5', transformOrigin: 'left top',
            transform: [
              { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -9] }) },
              { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.76] }) },
            ],
          }}
        >
          {label}
        </Animated.Text>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? undefined}
          selectionColor={t.accent}
          keyboardAppearance="dark"
          {...rest}
          {...(reveal ? { secureTextEntry: !reveal.shown, autoCapitalize: 'none' as const, autoCorrect: false } : {})}
          value={value}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={{
            height: 57, paddingTop: 20, paddingBottom: 4, paddingLeft: left, paddingRight: reveal && !hideToggle ? 56 : 16,
            color: t.text, fontFamily: mono ? fonts.mono : fonts.bodySemi, fontSize: 16, letterSpacing: mono ? 6 : 0,
            ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
          }}
        />
        {reveal && !hideToggle ? (
          <Pressable
            onPress={() => { tap(); reveal.toggle(); }}
            accessibilityRole="button"
            accessibilityLabel={reveal.shown ? 'Hide password' : 'Show password'}
            style={({ pressed }) => ({ position: 'absolute', right: 5, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
          >
            <Icon name={reveal.shown ? 'eye-off-outline' : 'eye-outline'} size={21} color="#A3ACA5" />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text v="small" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ color: '#FFB4AC', paddingLeft: 4 }}>{error}</Text>
      ) : ok ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4 }}>
          <Icon name="checkmark" size={15} color={t.accent} />
          <Text v="small" tone="accent">{ok}</Text>
        </View>
      ) : null}
    </View>
  );
}

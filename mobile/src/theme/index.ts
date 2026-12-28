import { createContext, useContext } from 'react';
import { useApp } from '@/state/AppContext';

export interface Palette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  soft: string;
  border: string;
  accent: string;
  onAccent: string;
  /** Lime used as text/icon colour: lime on dark, near-black on light (matches the website). */
  accentText: string;
  danger: string;
  success: string;
  overlay: string;
  isDark: boolean;
}

export const darkPalette: Palette = {
  bg: '#0B0D0C',
  surface: '#151917',
  surfaceAlt: '#101311',
  text: '#F4F6F2',
  muted: '#929B94',
  soft: '#C8CFC9',
  border: 'rgba(255,255,255,0.12)',
  accent: '#B7F36B',
  onAccent: '#0B0D0C',
  accentText: '#B7F36B',
  danger: '#FF7A7A',
  success: '#B7F36B',
  overlay: 'rgba(0,0,0,0.6)',
  isDark: true,
};

export const lightPalette: Palette = {
  bg: '#F6F7F4',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF0EB',
  text: '#111412',
  muted: '#5A635C',
  soft: '#3A423C',
  border: 'rgba(0,0,0,0.12)',
  accent: '#B7F36B',
  onAccent: '#0B0D0C',
  accentText: '#111412',
  danger: '#C0392B',
  success: '#2E7D32',
  overlay: 'rgba(0,0,0,0.4)',
  isDark: false,
};

export const fonts = {
  display: 'Archivo_800ExtraBold',
  displayBold: 'Archivo_700Bold',
  body: 'Manrope_500Medium',
  bodySemi: 'Manrope_600SemiBold',
  bodyBold: 'Manrope_700Bold',
  mono: 'JetBrainsMono_500Medium',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** The logged-out screens are always dark, whatever the saved theme is. */
export const ForceDarkContext = createContext(false);

export function useTheme(): Palette {
  const { theme } = useApp();
  const forceDark = useContext(ForceDarkContext);
  return theme === 'light' && !forceDark ? lightPalette : darkPalette;
}

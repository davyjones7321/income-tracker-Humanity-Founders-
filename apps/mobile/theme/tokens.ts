import { Platform } from 'react-native';
import type { TextStyle, ViewStyle } from 'react-native';

/**
 * "Tactile Calm Fintech" tokens.
 * Warm paper canvas, white cards, bioluminescent teal, soft lavender and amber.
 */
export const colors = {
  paper: '#FFFCF8',
  paperDeep: '#FBF6EE',
  surface: 'rgba(255, 255, 255, 0.22)',
  surfaceMuted: 'rgba(255, 255, 255, 0.14)',
  surfaceSunken: 'rgba(255, 255, 255, 0.10)',
  border: 'rgba(30, 41, 59, 0.12)',
  borderStrong: 'rgba(30, 41, 59, 0.22)',
  overlay: 'rgba(30, 41, 59, 0.45)',

  teal: '#00C9B7',
  tealDeep: '#00786C',
  tealSoft: '#8FE9DF',
  tealTint: 'rgba(0, 201, 183, 0.13)',

  lavender: '#8B5CF6',
  lavenderSoft: '#B69CFF',
  lavenderTint: 'rgba(139, 92, 246, 0.12)',

  amber: '#F59E0B',
  amberSoft: '#FFD966',
  amberTint: 'rgba(245, 158, 11, 0.12)',

  coral: '#EF4444',
  coralSoft: '#FF829E',
  coralTint: 'rgba(239, 68, 68, 0.12)',

  ink: '#1E293B',
  inkMuted: '#64748B',
  inkFaint: '#94A3B8',
  white: '#FFFFFF',

  success: '#0EA5A0',
  warning: '#F59E0B',
  danger: '#EF4444',
} as const;

export const gradients = {
  ambient: [colors.tealTint, colors.paper, colors.lavenderTint] as const,
  teal: [colors.teal, '#19E0CD'] as const,
  lavender: [colors.lavender, colors.lavenderSoft] as const,
  amber: [colors.amber, colors.amberSoft] as const,
  coral: [colors.coral, colors.coralSoft] as const,
  halo: ['rgba(0,201,183,0.28)', 'rgba(139,92,246,0.16)', 'rgba(255,252,248,0)'] as const,
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 44,
} as const;

export const radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

export const layout = {
  screenPadding: 22,
  maxContentWidth: 560,
  tabBarHeight: 68,
} as const;

export const fontFamily = Platform.select({
  web: '"Plus Jakarta Sans", "Nunito", "Segoe UI", system-ui, -apple-system, sans-serif',
  ios: 'Avenir Next',
  android: 'sans-serif',
  default: 'System',
});

export const typography = {
  display: {
    fontFamily,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.8,
    color: colors.ink,
  } as TextStyle,
  hero: {
    fontFamily,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: colors.ink,
  } as TextStyle,
  title: {
    fontFamily,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: colors.ink,
  } as TextStyle,
  heading: {
    fontFamily,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.ink,
  } as TextStyle,
  body: {
    fontFamily,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    color: colors.ink,
  } as TextStyle,
  bodyMuted: {
    fontFamily,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    color: colors.inkMuted,
  } as TextStyle,
  label: {
    fontFamily,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    letterSpacing: 0.2,
    color: colors.inkMuted,
  } as TextStyle,
  caption: {
    fontFamily,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.inkMuted,
  } as TextStyle,
  mono: {
    fontFamily,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: colors.ink,
  } as TextStyle,
  money: {
    fontFamily,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
    color: colors.ink,
  } as TextStyle,
};

const webShadow = (value: string): ViewStyle => ({ boxShadow: value } as ViewStyle);

export const shadows = {
  card: Platform.select<ViewStyle>({
    web: webShadow('0 12px 32px rgba(30, 41, 59, 0.07), 0 2px 6px rgba(30, 41, 59, 0.04)'),
    default: {
      shadowColor: '#1E293B',
      shadowOpacity: 0.08,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 9 },
      elevation: 3,
    },
  }) as ViewStyle,
  lifted: Platform.select<ViewStyle>({
    web: webShadow('0 22px 60px rgba(0, 120, 108, 0.16), 0 6px 16px rgba(30, 41, 59, 0.06)'),
    default: {
      shadowColor: '#00786C',
      shadowOpacity: 0.16,
      shadowRadius: 28,
      shadowOffset: { width: 0, height: 16 },
      elevation: 8,
    },
  }) as ViewStyle,
  glowTeal: Platform.select<ViewStyle>({
    web: webShadow('0 0 0 6px rgba(0, 201, 183, 0.12)'),
    default: { shadowColor: colors.teal, shadowOpacity: 0.24, shadowRadius: 14, elevation: 2 },
  }) as ViewStyle,
};

export type Tone = 'positive' | 'info' | 'warning' | 'alert' | 'neutral';

export const toneStyles: Record<Tone, { bg: string; fg: string; border: string; dot: string }> = {
  positive: { bg: colors.tealTint, fg: colors.tealDeep, border: 'rgba(0, 201, 183, 0.30)', dot: colors.teal },
  info: { bg: colors.lavenderTint, fg: colors.lavender, border: 'rgba(139, 92, 246, 0.28)', dot: colors.lavender },
  warning: { bg: colors.amberTint, fg: '#A16207', border: 'rgba(245, 158, 11, 0.30)', dot: colors.amber },
  alert: { bg: colors.coralTint, fg: '#B91C1C', border: 'rgba(239, 68, 68, 0.30)', dot: colors.coral },
  neutral: { bg: colors.surfaceMuted, fg: colors.inkMuted, border: colors.border, dot: colors.inkFaint },
};

export const motion = {
  quick: 160,
  base: 260,
  slow: 480,
  spring: { damping: 16, stiffness: 180, mass: 0.9 },
} as const;

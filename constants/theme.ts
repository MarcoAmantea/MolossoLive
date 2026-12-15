import type { TextStyle, ViewStyle } from 'react-native';

export const colors = {
  background: '#0A0A0A',
  card: '#161616',
  border: '#2A2A2A',
  primary: '#D32F2F',
  primaryBright: '#FF1744',
  gold: '#FFD700',
  text: '#FFFFFF',
  textSecondary: '#A0A0A0',
  onPrimary: '#FFFFFF',
} as const;

export const gradients = {
  card: ['#1D1D1D', colors.card, '#141414'],
  action: [colors.primary, '#AE1924'],
  stadium: ['#420D15', '#1A0B0E', colors.background],
  metallic: ['#FFF4C2', colors.gold, '#BC811A'],
} as const;

export const spacing = {
  xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48,
} as const;

export const radii = { sm: 8, md: 14, lg: 22, pill: 999 } as const;

export const typography = {
  display: { fontSize: 44, fontWeight: '900', letterSpacing: -2, fontStyle: 'italic' },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -0.6 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  eyebrow: { fontSize: 12, lineHeight: 18, fontWeight: '800', letterSpacing: 3 },
  score: { fontSize: 48, fontWeight: '900', fontVariant: ['tabular-nums'] },
} as const satisfies Record<string, TextStyle>;

export const surfaces = {
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.xl,
  },
  action: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
} as const satisfies Record<string, ViewStyle>;

export const theme = {
  colors, gradients, spacing, radii, typography, surfaces,
  icons: { sm: 16, md: 20, lg: 26 },
  opacity: { pressed: 0.78, disabled: 0.5 },
  motion: { fast: 140, standard: 260 },
} as const;

export type Theme = typeof theme;
export default theme;

export const colors = {
  background: '#F2F3F5',
  surface: '#FFFFFF',
  darkCard: '#0A0D12',
  lightCard: '#FFFFFF',
  neutral: '#E7E8E6',
  accent: '#FF692E',
  accentPressed: '#D4521B',
  secondary: '#FF692E',
  tertiary: '#E4571E',
  accentDark: '#0A0D12',
  textPrimary: '#181D27',
  textSecondary: '#6E6E73',
  textOnDark: '#FFFFFF',
  textMutedOnDark: '#9E9E9E',
  border: '#E7E8E6',
  borderDark: '#1F242D',
  error: '#DC2626',
  errorBg: '#FEE2E2',
  success: '#16A34A',
} as const;

export const radii = {
  none: 0,
  sm: 10,
  md: 14,
  card: 24,
  xl: 28,
  button: 9999,
  input: 14,
  pill: 9999,
} as const;

export const spacing = {
  xs: 8,
  sm: 16,
  md: 24,
  lg: 40,
  xl: 120,
  cardPadding: 24,
  screenPadding: 20,
  gap: 16,
} as const;

export const fonts = {
  display: 'PlayfairDisplay_700Bold',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

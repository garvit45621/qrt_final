import { Easing } from 'react-native-reanimated';

export const MOTION = {
  cardDurationMs: 500,
  cardOffsetX: 40,
  cardEasing: Easing.bezier(0.25, 0.46, 0.45, 0.94),
  topBarDurationMs: 500,
  topBarOffsetY: -12,
  topBarEasing: Easing.bezier(0.4, 0, 0.6, 1),
} as const;

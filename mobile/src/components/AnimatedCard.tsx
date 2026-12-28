import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { MOTION } from '../theme/motion';
import { colors, radii, spacing } from '../theme/tokens';

interface AnimatedCardProps {
  children: React.ReactNode;
  variant?: 'light' | 'dark';
  delayMs?: number;
  style?: StyleProp<ViewStyle>;
}

export function AnimatedCard({
  children,
  variant = 'light',
  delayMs = 0,
  style,
}: AnimatedCardProps) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 1 : 0);
  const translateX = useSharedValue(reducedMotion ? 0 : MOTION.cardOffsetX);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 1;
      translateX.value = 0;
      return;
    }

    const timer = setTimeout(() => {
      opacity.value = withTiming(1, {
        duration: MOTION.cardDurationMs,
        easing: MOTION.cardEasing,
      });
      translateX.value = withTiming(0, {
        duration: MOTION.cardDurationMs,
        easing: MOTION.cardEasing,
      });
    }, delayMs);

    return () => clearTimeout(timer);
  }, [delayMs, opacity, reducedMotion, translateX]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <Animated.View
      style={[
        styles.card,
        variant === 'dark' ? styles.darkCard : styles.lightCard,
        animatedStyle,
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.card,
    padding: spacing.cardPadding,
  },
  lightCard: {
    backgroundColor: colors.lightCard,
  },
  darkCard: {
    backgroundColor: colors.darkCard,
  },
});

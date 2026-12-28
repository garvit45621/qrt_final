import React, { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts } from '../theme/tokens';

interface SplashOverlayProps {
  onFinish: () => void;
}

export function SplashOverlay({ onFinish }: SplashOverlayProps) {
  const reducedMotion = useReducedMotion();
  const badgeScale = useSharedValue(reducedMotion ? 1 : 0.6);
  const badgeOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const iconOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const titleTranslateY = useSharedValue(reducedMotion ? 0 : 12);
  const titleOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const containerOpacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      const t = setTimeout(onFinish, 350);
      return () => clearTimeout(t);
    }

    // Piece 1: outer badge
    badgeOpacity.value = withTiming(1, { duration: 220 });
    badgeScale.value = withTiming(1, {
      duration: 280,
      easing: Easing.out(Easing.back(1.2)),
    });

    // Piece 2: shield icon
    iconOpacity.value = withDelay(160, withTiming(1, { duration: 200 }));

    // Piece 3: brand title
    titleOpacity.value = withDelay(320, withTiming(1, { duration: 240 }));
    titleTranslateY.value = withDelay(
      320,
      withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) })
    );

    // Fade out overlay (~600ms assembly + brief hold)
    containerOpacity.value = withDelay(
      650,
      withTiming(0, { duration: 250, easing: Easing.in(Easing.ease) })
    );

    const timer = setTimeout(onFinish, 920);
    return () => clearTimeout(timer);
  }, [
    badgeOpacity,
    badgeScale,
    containerOpacity,
    iconOpacity,
    onFinish,
    reducedMotion,
    titleOpacity,
    titleTranslateY,
  ]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badgeOpacity.value,
    transform: [{ scale: badgeScale.value }],
  }));

  const iconStyle = useAnimatedStyle(() => ({
    opacity: iconOpacity.value,
  }));

  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleOpacity.value,
    transform: [{ translateY: titleTranslateY.value }],
  }));

  return (
    <Animated.View style={[styles.overlay, containerStyle]} pointerEvents="none">
      <Animated.View style={[styles.logoCircle, badgeStyle]}>
        <Animated.View style={iconStyle}>
          <Ionicons name="shield-checkmark" size={44} color={colors.textOnDark} />
        </Animated.View>
      </Animated.View>
      <Animated.View style={titleStyle}>
        <Text style={styles.brand}>Suraksha</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    zIndex: 50,
  },
  logoCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    fontFamily: fonts.display,
    fontSize: 32,
    color: colors.textPrimary,
    letterSpacing: 0.4,
  },
});

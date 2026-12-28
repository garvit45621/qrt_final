import React, { useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { MOTION } from '../theme/motion';
import { colors, fonts, radii, spacing } from '../theme/tokens';

interface TopBarProps {
  title?: string;
  subtitle?: string;
  onMenuPress?: () => void;
  rightSlot?: React.ReactNode;
}

export function TopBar({
  title = 'Suraksha',
  subtitle,
  onMenuPress,
  rightSlot,
}: TopBarProps) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 1 : 0);
  const translateY = useSharedValue(reducedMotion ? 0 : MOTION.topBarOffsetY);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }

    opacity.value = withTiming(1, {
      duration: MOTION.topBarDurationMs,
      easing: MOTION.topBarEasing,
    });
    translateY.value = withTiming(0, {
      duration: MOTION.topBarDurationMs,
      easing: MOTION.topBarEasing,
    });
  }, [opacity, reducedMotion, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View style={[styles.outer, animatedStyle]}>
      <View style={styles.pill}>
        <View style={styles.brandRow}>
          <Image
            source={require('../../assets/suraksha-logo.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />
          <View>
            <Text style={styles.title}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
        </View>

        {rightSlot ? (
          <View>{rightSlot}</View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Menu"
            onPress={onMenuPress}
            style={({ pressed }) => [styles.menuBtn, pressed && styles.pressed]}
          >
            <Ionicons name="menu" size={20} color={colors.textOnDark} />
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outer: {
    paddingHorizontal: spacing.screenPadding,
    paddingTop: 8,
    paddingBottom: 6,
    backgroundColor: colors.background,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.lightCard,
    borderRadius: radii.pill,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoImage: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 20,
    color: colors.textPrimary,
    letterSpacing: 0.2,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textSecondary,
  },
  menuBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.darkCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.85,
  },
});

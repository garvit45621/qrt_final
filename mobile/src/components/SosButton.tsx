import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { colors, fonts } from '../theme/tokens';

interface SosButtonProps {
  countdown: number | null;
  isActive: boolean;
  isSending: boolean;
  onTrigger: () => void;
  onCancelCountdown: () => void;
}

export function SosButton({
  countdown,
  isActive,
  isSending,
  onTrigger,
  onCancelCountdown,
}: SosButtonProps) {
  const reducedMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion || isActive || countdown !== null) {
      pulse.value = 1;
      return;
    }

    pulse.value = withRepeat(
      withTiming(1.06, {
        duration: 1400,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true
    );
  }, [countdown, isActive, pulse, reducedMotion]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  if (countdown !== null) {
    return (
      <View style={styles.wrapper}>
        <View style={[styles.circle, styles.countdownCircle]}>
          <Text style={styles.countdownNumber}>{countdown}</Text>
          <Text style={styles.countdownLabel}>Sending SOS…</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onCancelCountdown}
          style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.wrapper}>
      <Animated.View style={[styles.pulseRing, pulseStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send SOS alert"
          disabled={isActive || isSending}
          onPress={onTrigger}
          style={({ pressed }) => [
            styles.circle,
            isActive ? styles.activeCircle : styles.idleCircle,
            pressed && !isActive && styles.pressed,
          ]}
        >
          <Ionicons
            name={isActive ? 'radio' : 'alert-circle'}
            size={42}
            color={colors.textOnDark}
          />
          <Text style={styles.sosTitle}>
            {isSending ? 'SENDING…' : isActive ? 'SOS ACTIVE' : 'SOS'}
          </Text>
          <Text style={styles.sosSub}>
            {isActive ? 'Sharing live location' : 'Tap for 3s countdown'}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 16,
  },
  pulseRing: {
    padding: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(194, 24, 91, 0.12)',
  },
  circle: {
    width: 196,
    height: 196,
    borderRadius: 98,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  idleCircle: {
    backgroundColor: colors.accent,
  },
  activeCircle: {
    backgroundColor: colors.secondary,
  },
  countdownCircle: {
    backgroundColor: colors.darkCard,
    borderWidth: 3,
    borderColor: colors.accent,
  },
  sosTitle: {
    fontFamily: fonts.bold,
    fontSize: 28,
    color: colors.textOnDark,
    letterSpacing: 1,
  },
  sosSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: 'rgba(248, 250, 252, 0.85)',
  },
  countdownNumber: {
    fontFamily: fonts.bold,
    fontSize: 54,
    color: colors.accent,
  },
  countdownLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textOnDark,
  },
  cancelBtn: {
    minWidth: 160,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: colors.lightCard,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  cancelText: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.textPrimary,
  },
  pressed: {
    opacity: 0.86,
  },
});

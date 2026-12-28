import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedCard } from './AnimatedCard';
import { PrimaryButton } from './PrimaryButton';
import { SosAlert, SosStatus } from '../types/sos';
import { colors, fonts, spacing } from '../theme/tokens';

const STATUS_STEPS: SosStatus[] = [
  'Sending',
  'Delivered',
  'Responder on the way',
  'Resolved',
];

interface SosStatusCardProps {
  alert: SosAlert | null;
  isSending: boolean;
  locationError: string | null;
  onResolve: () => void;
}

export function SosStatusCard({
  alert,
  isSending,
  locationError,
  onResolve,
}: SosStatusCardProps) {
  const currentStatus: SosStatus = isSending
    ? 'Sending'
    : alert?.status ?? 'Sending';
  const currentIndex = STATUS_STEPS.indexOf(currentStatus);

  return (
    <AnimatedCard variant="dark" delayMs={0} style={styles.card}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.eyebrow}>EMERGENCY STATUS</Text>
          <Text style={styles.statusHeading}>{currentStatus}</Text>
        </View>
        <View style={styles.badge}>
          <Ionicons name="shield-checkmark" size={18} color={colors.textOnDark} />
        </View>
      </View>

      <View style={styles.stepsList}>
        {STATUS_STEPS.map((step, index) => {
          const completed = index <= currentIndex;
          const isCurrent = index === currentIndex;
          return (
            <View key={step} style={styles.stepRow}>
              <View
                style={[
                  styles.dot,
                  completed ? styles.dotDone : styles.dotPending,
                  isCurrent && styles.dotCurrent,
                ]}
              />
              <Text
                style={[
                  styles.stepText,
                  completed ? styles.stepTextDone : styles.stepTextPending,
                ]}
              >
                {step}
              </Text>
            </View>
          );
        })}
      </View>

      {alert?.location ? (
        <Text style={styles.metaText}>
          Live location: {alert.location.latitude.toFixed(5)},{' '}
          {alert.location.longitude.toFixed(5)}
        </Text>
      ) : (
        <Text style={styles.metaText}>
          {locationError ?? 'Location unavailable — alert sent without GPS.'}
        </Text>
      )}

      {alert?.agnesTriage ? (
        <Text style={styles.metaText}>
          Agnes AI Triage: {alert.agnesTriage}
        </Text>
      ) : null}

      {alert && alert.status !== 'Resolved' ? (
        <View style={styles.cancelWrap}>
          <Text style={styles.waitingText}>
            Status updates automatically when QRT dispatches &amp; resolves.
          </Text>
          <PrimaryButton
            label="Cancel SOS"
            variant="secondary"
            onPress={onResolve}
            style={styles.resolveBtn}
          />
        </View>
      ) : null}
    </AnimatedCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eyebrow: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    letterSpacing: 1,
    color: colors.accent,
  },
  statusHeading: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.textOnDark,
    marginTop: 2,
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepsList: {
    gap: 10,
    marginTop: 4,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  dotDone: {
    backgroundColor: colors.accent,
  },
  dotPending: {
    backgroundColor: colors.borderDark,
  },
  dotCurrent: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textOnDark,
  },
  stepText: {
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  stepTextDone: {
    color: colors.textOnDark,
  },
  stepTextPending: {
    color: colors.textMutedOnDark,
  },
  metaText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMutedOnDark,
  },
  cancelWrap: {
    gap: 10,
    marginTop: 4,
  },
  waitingText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textMutedOnDark,
    marginTop: 4,
  },
  resolveBtn: {
    marginTop: 4,
  },
});

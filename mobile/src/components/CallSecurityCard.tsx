import React from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import * as SMS from 'expo-sms';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedCard } from './AnimatedCard';
import { PrimaryButton } from './PrimaryButton';
import { SosLocation } from '../types/sos';
import { colors, fonts, spacing } from '../theme/tokens';

const CAMPUS_SECURITY_PHONE = '+911800123456';

interface CallSecurityCardProps {
  isOffline: boolean;
  studentName: string;
  studentId: string;
  location: SosLocation | null;
}

export function CallSecurityCard({
  isOffline,
  studentName,
  studentId,
  location,
}: CallSecurityCardProps) {
  const handleCall = async () => {
    const url = `tel:${CAMPUS_SECURITY_PHONE}`;
    const supported = await Linking.canOpenURL(url);
    if (!supported) {
      Alert.alert(
        'Cannot place call',
        `Please dial Campus Security directly at ${CAMPUS_SECURITY_PHONE}.`
      );
      return;
    }
    await Linking.openURL(url);
  };

  const handleSmsFallback = async () => {
    const available = await SMS.isAvailableAsync();
    if (!available) {
      Alert.alert(
        'SMS unavailable',
        `Please call Campus Security at ${CAMPUS_SECURITY_PHONE}.`
      );
      return;
    }

    const locationText = location
      ? `https://maps.google.com/?q=${location.latitude},${location.longitude}`
      : 'Location unavailable';

    const message = `SOS! ${studentName} (${studentId}) needs urgent campus security help. Location: ${locationText}`;
    await SMS.sendSMSAsync([CAMPUS_SECURITY_PHONE], message);
  };

  return (
    <AnimatedCard variant="light" delayMs={120} style={styles.card}>
      <View style={styles.headerRow}>
        <Ionicons name="call" size={20} color={colors.accent} />
        <Text style={styles.title}>Campus Security</Text>
      </View>

      <Text style={styles.subtitle}>
        {isOffline
          ? 'No internet connection detected. You can call security directly or send a pre-filled emergency SMS.'
          : '24/7 campus control room. Direct voice line for urgent help.'}
      </Text>

      <View style={styles.actions}>
        <PrimaryButton
          label="Call Security"
          variant="secondary"
          onPress={handleCall}
        />
        {isOffline ? (
          <PrimaryButton
            label="Send Pre-filled SMS"
            variant="outline"
            onPress={handleSmsFallback}
          />
        ) : null}
      </View>
    </AnimatedCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.textPrimary,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  actions: {
    gap: 10,
  },
});

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafetyHazard } from '../services/mapApi';
import { colors, fonts, radii } from '../theme/tokens';

interface CampusMapProps {
  hazards: SafetyHazard[];
  getPinColor: (severity: SafetyHazard['severity']) => string;
}

export function CampusMap({ hazards }: CampusMapProps) {
  return (
    <View style={styles.webPlaceholder}>
      <Ionicons name="map-outline" size={36} color={colors.accent} />
      <Text style={styles.title}>Interactive Map (iOS / Android)</Text>
      <Text style={styles.subtitle}>
        Showing {hazards.length} security-verified campus markers below. Open on iOS or Android for the live map view.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  webPlaceholder: {
    height: 220,
    borderRadius: radii.card,
    backgroundColor: colors.lightCard,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 18,
    color: colors.textPrimary,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});

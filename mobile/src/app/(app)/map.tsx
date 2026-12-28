import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { CampusMap } from '../../components/CampusMap';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedCard } from '../../components/AnimatedCard';
import { TopBar } from '../../components/TopBar';
import { mapApi, SafetyHazard } from '../../services/mapApi';
import { colors, fonts, radii, spacing } from '../../theme/tokens';

const CAMPUS_REGION = {
  latitude: 13.1331,
  longitude: 77.5685,
  latitudeDelta: 0.0025,
  longitudeDelta: 0.0025,
};

export default function SafetyMapScreen() {
  const [hazards, setHazards] = useState<SafetyHazard[]>([]);
  const [filter, setFilter] = useState<'all' | 'safe' | 'medium' | 'high'>('all');

  useEffect(() => {
    void mapApi.getVerifiedHazards().then(setHazards);
  }, []);

  const filteredHazards =
    filter === 'all' ? hazards : hazards.filter((h) => h.severity === filter);

  const getPinColor = (severity: SafetyHazard['severity']) => {
    if (severity === 'high') return colors.accent;
    if (severity === 'medium') return colors.secondary;
    return colors.success;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopBar
        title="Safety Map"
        subtitle="Security-verified campus alerts"
        rightSlot={
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backText}>SOS</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content}>
        <CampusMap hazards={filteredHazards} getPinColor={getPinColor} />

        <View style={styles.filterRow}>
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'safe', label: 'Safe' },
              { key: 'medium', label: 'Caution' },
              { key: 'high', label: 'High Risk' },
            ] as const
          ).map((item) => {
            const active = filter === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setFilter(item.key);
                }}
                style={({ pressed }) => [
                  styles.filterPill,
                  active && styles.filterPillActive,
                  pressed && { transform: [{ scale: 0.95 }] },
                ]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>Verified BMSIT Campus Markers</Text>
        {filteredHazards.map((hazard, idx) => (
          <AnimatedCard
            key={hazard.id}
            variant={hazard.severity === 'high' ? 'dark' : 'light'}
            delayMs={40 + idx * 50}
          >
            <View style={styles.cardHeader}>
              <View
                style={[
                  styles.severityDot,
                  { backgroundColor: getPinColor(hazard.severity) },
                ]}
              />
              <Text
                style={[
                  styles.cardTitle,
                  hazard.severity === 'high' && styles.cardTitleDark,
                ]}
              >
                {hazard.title}
              </Text>
            </View>
            <Text
              style={[
                styles.cardDesc,
                hazard.severity === 'high' && styles.cardDescDark,
              ]}
            >
              {hazard.description}
            </Text>
            <Text style={styles.verifiedText}>{hazard.updatedAt}</Text>
          </AnimatedCard>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.screenPadding,
    gap: spacing.gap,
    paddingBottom: 40,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E5EA',
  },
  filterPillActive: {
    backgroundColor: '#FF692E',
    borderColor: '#FF692E',
  },
  filterText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textPrimary,
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  backBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.accent,
  },
  backText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textOnDark,
  },
  mapContainer: {
    height: 280,
    borderRadius: radii.card,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
  },
  map: {
    flex: 1,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.textPrimary,
    marginTop: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  severityDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  cardTitle: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  cardTitleDark: {
    color: colors.textOnDark,
  },
  cardDesc: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  cardDescDark: {
    color: colors.textMutedOnDark,
  },
  verifiedText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.accent,
  },
});

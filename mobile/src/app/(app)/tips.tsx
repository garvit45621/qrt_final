import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedCard } from '../../components/AnimatedCard';
import { TopBar } from '../../components/TopBar';
import {
  LANGUAGE_LABELS,
  SAFETY_TIPS,
  TipLanguage,
} from '../../data/safetyTips';
import { colors, fonts, radii, spacing } from '../../theme/tokens';

const LANGUAGES: TipLanguage[] = ['en', 'hi', 'kn'];

export default function SafetyTipsScreen() {
  const [lang, setLang] = useState<TipLanguage>('en');
  const tips = SAFETY_TIPS[lang];

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopBar
        title="Safety Tips"
        subtitle="English · हिन्दी · ಕನ್ನಡ"
        rightSlot={
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backText}>SOS</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.langRow}>
          {LANGUAGES.map((code) => {
            const active = code === lang;
            return (
              <Pressable
                key={code}
                onPress={() => setLang(code)}
                style={[styles.langPill, active && styles.langPillActive]}
              >
                <Text style={[styles.langText, active && styles.langTextActive]}>
                  {LANGUAGE_LABELS[code]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tips.map((tip, idx) => (
          <AnimatedCard
            key={`${lang}_${tip.id}`}
            variant={idx === 0 ? 'dark' : 'light'}
            delayMs={40 + idx * 50}
          >
            <Text style={[styles.tipTitle, idx === 0 && styles.tipTitleDark]}>
              {tip.title}
            </Text>
            <Text style={[styles.tipBody, idx === 0 && styles.tipBodyDark]}>
              {tip.body}
            </Text>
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
  langRow: {
    flexDirection: 'row',
    gap: 10,
  },
  langPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.lightCard,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langPillActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  langText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textPrimary,
  },
  langTextActive: {
    color: colors.textOnDark,
  },
  tipTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.textPrimary,
    marginBottom: 6,
  },
  tipTitleDark: {
    color: colors.textOnDark,
  },
  tipBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textSecondary,
  },
  tipBodyDark: {
    color: colors.textMutedOnDark,
  },
});

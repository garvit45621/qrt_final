import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Link, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedCard } from '../components/AnimatedCard';
import { PrimaryButton } from '../components/PrimaryButton';
import { TopBar } from '../components/TopBar';
import { useAuth } from '../context/AuthContext';
import { colors, fonts, radii, spacing } from '../theme/tokens';

export default function RegisterScreen() {
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRegister = async () => {
    setError(null);
    setLoading(true);
    try {
      await register({ name, studentId, phone });
      router.replace('/(app)');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopBar title="Suraksha" subtitle="Student Registration" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <AnimatedCard variant="dark" delayMs={50} style={styles.heroCard}>
            <Text style={styles.heroEyebrow}>NEW ACCOUNT</Text>
            <Text style={styles.heroTitle}>Create your profile</Text>
            <Text style={styles.heroSubtitle}>
              Your Student ID and phone number help campus security reach you fast.
            </Text>
          </AnimatedCard>

          <AnimatedCard variant="light" delayMs={130}>
            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>Full Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Ananya Sharma"
              placeholderTextColor={colors.textSecondary}
              style={styles.input}
            />

            <Text style={styles.label}>Student ID</Text>
            <TextInput
              value={studentId}
              onChangeText={setStudentId}
              placeholder="e.g. STU2026002"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="characters"
              style={styles.input}
            />

            <Text style={styles.label}>Phone Number</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="10-digit mobile number"
              placeholderTextColor={colors.textSecondary}
              keyboardType="phone-pad"
              style={styles.input}
            />

            <PrimaryButton
              label="Register"
              onPress={handleRegister}
              loading={loading}
              style={styles.submitButton}
            />

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>Already registered?</Text>
              <Link href="/login" style={styles.footerLink}>
                Sign in
              </Link>
            </View>
          </AnimatedCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.screenPadding,
    gap: spacing.gap,
  },
  heroCard: {
    gap: 6,
  },
  heroEyebrow: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    letterSpacing: 1,
    color: colors.accent,
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 26,
    color: colors.textOnDark,
  },
  heroSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMutedOnDark,
  },
  errorBox: {
    backgroundColor: colors.errorBg,
    borderRadius: radii.input,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.error,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    minHeight: 50,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  submitButton: {
    marginTop: 22,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
  },
  footerText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textSecondary,
  },
  footerLink: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.accent,
  },
});

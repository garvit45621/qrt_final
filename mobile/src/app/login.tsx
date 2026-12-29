import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Link, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../context/AuthContext';
import { qrtApi } from '../services/qrtApi';

const ORANGE = '#FF692E';
const DARK = '#0A0D12';
const PILL_BG = '#F2F3F5';
const QRT_UNITS = [
  'QRT-UNIT-01',
  'QRT-UNIT-02',
  'QRT-UNIT-03',
  'QRT-UNIT-04',
  'QRT-UNIT-05',
  'QRT-UNIT-06',
  'QRT-UNIT-07',
  'QRT-UNIT-08',
];

export default function LoginScreen() {
  const { login } = useAuth();
  const [loginMode, setLoginMode] = useState<'student' | 'qrt'>('student');
  const [studentId, setStudentId] = useState('STU2026001');
  const [phone, setPhone] = useState('9876543210');
  const [qrtId, setQrtId] = useState('QRT-UNIT-01');
  const [qrtPasskey, setQrtPasskey] = useState('qrt123');
  const [focusedField, setFocusedField] = useState<'studentId' | 'phone' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setError(null);
    setLoading(true);
    try {
      if (loginMode === 'qrt') {
        await qrtApi.login(qrtId, qrtPasskey);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace('/qrt');
        return;
      }
      await login({ studentId, phone });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace('/(app)');
    } catch (err) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Floating Pill Header */}
      <SafeAreaView edges={['top']} style={styles.stickyHeaderWrap} pointerEvents="box-none">
        <View style={styles.floatingHeader}>
          <View style={styles.brandRow}>
            <Image
              source={require('../../assets/suraksha-logo.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
            <Text style={styles.brandText}>SURAKSHA</Text>
          </View>
          <View style={styles.statusPill}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>Campus Portal</Text>
          </View>
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* UMANO Solid Orange Hero */}
          <View style={styles.heroSection}>
            <View style={styles.heroBadge}>
              <View style={styles.heroBadgeDot} />
              <Text style={styles.heroBadgeText}>STUDENT ACCESS</Text>
            </View>
            <Text style={styles.heroTitle}>Welcome{'\n'}back.</Text>
            <Text style={styles.heroSubtitle}>
              Sign in with your <Text style={styles.heroSubtitleBold}>Student ID</Text> and
              registered phone number.
            </Text>
          </View>

          {/* Dark Section with White Form Card */}
          <View style={styles.darkSection}>
            <View style={styles.formCard}>
              {error ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={18} color="#DC2626" />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Text style={styles.label}>Student ID</Text>
              <View
                style={[
                  styles.inputWrap,
                  focusedField === 'studentId' && styles.inputWrapFocused,
                ]}
              >
                <Ionicons
                  name="card-outline"
                  size={20}
                  color={focusedField === 'studentId' ? ORANGE : '#8E8E93'}
                />
                <TextInput
                  value={studentId}
                  onChangeText={setStudentId}
                  onFocus={() => setFocusedField('studentId')}
                  onBlur={() => setFocusedField(null)}
                  placeholder="e.g. STU2026001"
                  placeholderTextColor="#9E9E9E"
                  autoCapitalize="characters"
                  style={styles.input}
                />
                {studentId.length > 0 ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setStudentId('');
                    }}
                    hitSlop={8}
                  >
                    <Ionicons name="close-circle" size={18} color="#C7C7CC" />
                  </Pressable>
                ) : null}
              </View>

              <Text style={styles.label}>Phone Number</Text>
              <View
                style={[
                  styles.inputWrap,
                  focusedField === 'phone' && styles.inputWrapFocused,
                ]}
              >
                <Ionicons
                  name="call-outline"
                  size={20}
                  color={focusedField === 'phone' ? ORANGE : '#8E8E93'}
                />
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  onFocus={() => setFocusedField('phone')}
                  onBlur={() => setFocusedField(null)}
                  placeholder="10-digit mobile number"
                  placeholderTextColor="#9E9E9E"
                  keyboardType="phone-pad"
                  style={styles.input}
                />
                {phone.length > 0 ? (
                  <Pressable
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setPhone('');
                    }}
                    hitSlop={8}
                  >
                    <Ionicons name="close-circle" size={18} color="#C7C7CC" />
                  </Pressable>
                ) : null}
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                <Pressable
                  onPress={() => { setLoginMode('student'); setError(null); }}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 12,
                    alignItems: 'center',
                    backgroundColor: loginMode === 'student' ? ORANGE : '#F2F3F5',
                  }}
                >
                  <Text style={{ fontWeight: '700', fontSize: 13, color: loginMode === 'student' ? '#FFFFFF' : '#1F1B16' }}>
                    Student
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => { setLoginMode('qrt'); setError(null); }}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 12,
                    alignItems: 'center',
                    backgroundColor: loginMode === 'qrt' ? DARK : '#F2F3F5',
                  }}
                >
                  <Text style={{ fontWeight: '700', fontSize: 13, color: loginMode === 'qrt' ? '#FFFFFF' : '#1F1B16' }}>
                    QRT Responder
                  </Text>
                </Pressable>
              </View>

              {loginMode === 'qrt' ? (
                <View style={{ gap: 10, marginBottom: 14 }}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {QRT_UNITS.map((unit) => (
                      <Pressable
                        key={unit}
                        onPress={() => setQrtId(unit)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 999,
                          backgroundColor: qrtId === unit ? ORANGE : '#F2F3F5',
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: qrtId === unit ? '#FFFFFF' : '#1F1B16' }}>
                          {unit}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.inputWrap}>
                    <Ionicons name="shield-outline" size={20} color="#8E8E93" />
                    <TextInput
                      value={qrtId}
                      onChangeText={setQrtId}
                      placeholder="QRT Unit ID (e.g. QRT-UNIT-01)"
                      placeholderTextColor="#9E9E9E"
                      autoCapitalize="characters"
                      style={styles.input}
                    />
                  </View>
                  <View style={styles.inputWrap}>
                    <Ionicons name="lock-closed-outline" size={20} color="#8E8E93" />
                    <TextInput
                      value={qrtPasskey}
                      onChangeText={setQrtPasskey}
                      placeholder="QRT Passkey"
                      placeholderTextColor="#9E9E9E"
                      secureTextEntry
                      style={styles.input}
                    />
                  </View>
                </View>
              ) : null}

              <Pressable
                onPress={handleLogin}
                disabled={loading}
                style={({ pressed }) => [
                  styles.signInBtn,
                  pressed && !loading && styles.signInBtnPressed,
                  loading && styles.signInBtnDisabled,
                ]}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.signInBtnText}>Sign In  →</Text>
                )}
              </Pressable>

              <View style={styles.footerRow}>
                <Text style={styles.footerText}>New to Suraksha?</Text>
                <Link href="/register" style={styles.footerLink}>
                  Create account
                </Link>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: DARK,
  },
  flex: {
    flex: 1,
  },
  stickyHeaderWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 50,
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  floatingHeader: {
    backgroundColor: PILL_BG,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoImage: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
  },
  brandText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 18,
    letterSpacing: -0.5,
    color: DARK,
  },
  statusPill: {
    backgroundColor: DARK,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  statusText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: '#FFFFFF',
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroSection: {
    backgroundColor: ORANGE,
    paddingTop: 120,
    paddingBottom: 40,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(17, 17, 17, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(17, 17, 17, 0.14)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 14,
  },
  heroBadgeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: DARK,
  },
  heroBadgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    letterSpacing: 0.9,
    color: DARK,
  },
  heroTitle: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 44,
    lineHeight: 46,
    color: DARK,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 23,
    color: DARK,
    textAlign: 'center',
    marginTop: 12,
  },
  heroSubtitleBold: {
    fontFamily: 'Inter_700Bold',
  },
  darkSection: {
    flex: 1,
    backgroundColor: DARK,
    paddingHorizontal: 18,
    paddingTop: 28,
    paddingBottom: 48,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 22,
  },
  errorBox: {
    backgroundColor: '#FEE2E2',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    color: '#DC2626',
  },
  label: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13.5,
    color: DARK,
    marginBottom: 8,
    marginTop: 10,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E5E5EA',
    backgroundColor: '#F9F9FB',
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  inputWrapFocused: {
    borderColor: ORANGE,
    backgroundColor: '#FFFFFF',
  },
  input: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 15.5,
    color: DARK,
  },
  signInBtn: {
    backgroundColor: ORANGE,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  signInBtnPressed: {
    transform: [{ scale: 0.97 }],
    opacity: 0.92,
  },
  signInBtnDisabled: {
    opacity: 0.7,
  },
  signInBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    color: '#FFFFFF',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20,
  },
  footerText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: '#6E6E73',
  },
  footerLink: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: ORANGE,
  },
});

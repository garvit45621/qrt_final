import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeInUp,
  LinearTransition,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { MOTION } from '../theme/motion';
import { BuiltForFlashcards } from '../components/BuiltForFlashcards';

export const ONBOARDING_KEY = 'suraksha_onboarding_done';

const ORANGE = '#FF692E';
const ORANGE_LIGHT = '#FF692E';
const DARK = '#0A0D12';
const LIGHT_BG = '#FFFFFF';
const PILL_BG = '#F2F3F5';

const FAQ_ITEMS = [
  {
    q: 'How does Suraksha work?',
    a: 'Tap the SOS button—or shake your phone 3 times—to immediately send your live GPS coordinates and an emergency alert to your trusted contacts.',
  },
  {
    q: 'Does it work without internet?',
    a: 'Yes! Suraksha falls back to native SMS alerts so your emergency message still goes through even with weak or no data.',
  },
  {
    q: 'Who receives my SOS alerts?',
    a: 'Only the trusted contacts you add to your circle—such as family members, close friends, or campus security.',
  },
  {
    q: 'Is my location data private?',
    a: 'Your location is never tracked or shared in the background. It is only sent when you actively trigger an SOS alert.',
  },
] as const;

const SAFETY_FEATURES = [
  { icon: 'flash-outline' as const, label: 'One-tap & 3-shake SOS trigger' },
  { icon: 'location-outline' as const, label: 'Live GPS location sharing' },
  { icon: 'chatbubble-ellipses-outline' as const, label: 'Instant SMS to trusted contacts' },
  { icon: 'shield-checkmark-outline' as const, label: 'Campus security quick-dial' },
  { icon: 'cellular-outline' as const, label: 'Works offline via SMS' },
  { icon: 'lock-closed-outline' as const, label: 'Zero ads, privacy first' },
];

function SurakshaLogoMark({ size = 24 }: { size?: number }) {
  return (
    <Image
      source={require('../../assets/suraksha-logo.png')}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#FFFFFF',
      }}
      resizeMode="contain"
    />
  );
}

export default function OnboardingScreen() {
  const scrollRef = useRef<Animated.ScrollView>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [selectedFeature, setSelectedFeature] = useState<number>(0);
  const [activePreview, setActivePreview] = useState<'sos' | 'live' | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  const scrollY = useSharedValue(0);
  const floatY = useSharedValue(0);
  const pulseScale = useSharedValue(1);
  const radarScale = useSharedValue(0.8);
  const radarOpacity = useSharedValue(0.6);
  const orbDrift = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    floatY.value = withRepeat(
      withSequence(
        withTiming(-8, { duration: 2200, easing: MOTION.cardEasing }),
        withTiming(0, { duration: 2200, easing: MOTION.cardEasing })
      ),
      -1,
      true
    );
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.3, { duration: 1100 }),
        withTiming(1, { duration: 1100 })
      ),
      -1,
      true
    );
    radarScale.value = withRepeat(
      withSequence(
        withTiming(1.65, { duration: 1800, easing: MOTION.cardEasing }),
        withTiming(0.8, { duration: 0 })
      ),
      -1,
      false
    );
    radarOpacity.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 2200, easing: MOTION.cardEasing }),
        withTiming(0.32, { duration: 0 })
      ),
      -1,
      false
    );
    orbDrift.value = withRepeat(
      withSequence(
        withTiming(18, { duration: 3600, easing: MOTION.cardEasing }),
        withTiming(-18, { duration: 3600, easing: MOTION.cardEasing })
      ),
      -1,
      true
    );
    return () => {
      // Animations cleaned up by Reanimated
    };
  }, [floatY, orbDrift, pulseScale, radarOpacity, radarScale, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) return;
    const timer = setInterval(() => {
      setSelectedFeature((prev) => (prev + 1) % SAFETY_FEATURES.length);
    }, 1300);
    return () => clearInterval(timer);
  }, [reduceMotion]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const headerAnimatedStyle = useAnimatedStyle(() => {
    const scale = interpolate(scrollY.value, [0, 100], [1, 0.96], 'clamp');
    return {
      transform: [{ scale }],
    };
  });

  const phoneAnimatedStyle = useAnimatedStyle(() => {
    const parallaxY = interpolate(scrollY.value, [0, 280], [0, 28], 'clamp');
    const scale = interpolate(scrollY.value, [0, 280], [1, 0.93], 'clamp');
    const rotateXDeg = interpolate(scrollY.value, [0, 260], [0, 8], 'clamp');
    return {
      transform: [
        { perspective: 900 },
        { translateY: floatY.value + parallaxY },
        { rotateX: `${rotateXDeg}deg` },
        { scale },
      ],
    };
  });

  const radarRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: radarScale.value }],
    opacity: radarOpacity.value,
  }));

  const orbLeftStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: orbDrift.value }, { translateY: orbDrift.value * 0.6 }],
  }));

  const orbRightStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -orbDrift.value }, { translateY: -orbDrift.value * 0.5 }],
  }));

  const pulseDotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const handleFinishOnboarding = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await SecureStore.setItemAsync(ONBOARDING_KEY, 'true');
    router.replace('/login');
  };

  return (
    <View style={styles.container}>
      {/* Sticky Floating Pill Header */}
      <SafeAreaView edges={['top']} style={styles.stickyHeaderWrap} pointerEvents="box-none">
        <Animated.View style={[styles.floatingHeader, headerAnimatedStyle]}>
          <View style={styles.brandRow}>
            <SurakshaLogoMark size={24} />
            <Text style={styles.brandText}>SURAKSHA</Text>
          </View>
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setMenuOpen(true);
            }}
            style={({ pressed }) => [
              styles.menuButton,
              pressed && { transform: [{ scale: 0.92 }] },
            ]}
            accessibilityLabel="Open menu"
          >
            <View style={styles.menuLine} />
            <View style={styles.menuLine} />
            <View style={styles.menuLine} />
          </Pressable>
        </Animated.View>
      </SafeAreaView>

      <Animated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* 1. UMANO Solid Orange Hero Section */}
        <View style={styles.heroSection}>
          <Animated.View
            entering={reduceMotion ? undefined : FadeInDown.duration(450).easing(MOTION.cardEasing)}
            style={styles.heroBadge}
          >
            <Animated.View style={[styles.heroBadgeDot, pulseDotStyle]} />
            <Text style={styles.heroBadgeText}>CAMPUS SHIELD · ALWAYS ON</Text>
          </Animated.View>

          <Animated.Text
            entering={reduceMotion ? undefined : FadeInDown.delay(90).duration(500).easing(MOTION.cardEasing)}
            style={styles.heroTitle}
          >
            Campus safety,{'\n'}in focus.
          </Animated.Text>

          <Animated.Text
            entering={reduceMotion ? undefined : FadeInDown.delay(170).duration(500).easing(MOTION.cardEasing)}
            style={styles.heroSubtitle}
          >
            Your <Text style={styles.heroSubtitleBold}>Personal SOS</Text> companion on{'\n'}
            campus and beyond, one tap away.
          </Animated.Text>

          {/* Floating Phone Mockup */}
          <Animated.View
            entering={reduceMotion ? undefined : FadeInUp.delay(240).duration(600).easing(MOTION.cardEasing)}
            style={[styles.phoneBezel, phoneAnimatedStyle]}
          >
            <View style={styles.phoneScreen}>
              {/* Status Bar */}
              <View style={styles.phoneStatusBar}>
                <Text style={styles.phoneTime}>9:41</Text>
                <View style={styles.dynamicIsland} />
                <View style={styles.phoneStatusIcons}>
                  <Ionicons name="cellular" size={12} color={DARK} />
                  <Ionicons name="wifi" size={12} color={DARK} />
                  <Ionicons name="battery-full" size={14} color={DARK} />
                </View>
              </View>

              {/* Notification Card */}
              <Animated.View
                entering={reduceMotion ? undefined : FadeInDown.delay(420).springify().damping(14)}
                style={styles.notifCard}
              >
                <View style={styles.notifAppIcon}>
                  <SurakshaLogoMark size={22} />
                </View>
                <View style={styles.notifTextWrap}>
                  <Text style={styles.notifEyebrow}>Suraksha Alert</Text>
                  <Text style={styles.notifTitle}>SOS sent to 3 trusted contacts</Text>
                </View>
              </Animated.View>

              {/* Orange Preview Inside Phone */}
              <View style={styles.phonePreviewCard}>
                <View style={[StyleSheet.absoluteFill, { backgroundColor: ORANGE }]} />
                <View style={styles.playCircle}>
                  <Ionicons name="shield-checkmark" size={26} color="#FFFFFF" />
                </View>
                <Text style={styles.phonePreviewLabel}>Live GPS · Active</Text>
              </View>
            </View>
          </Animated.View>
        </View>

        {/* 2. White Statement Section (#FFFFFF) */}
        <View style={styles.statementSection}>
          <Text style={styles.statementText}>
            Emergencies don't wait. With SURAKSHA, help is one tap—or 3 shakes—away.
            Live GPS tracking. Instant SMS alerts. Always free.
          </Text>
        </View>

        {/* 3. How It Works Section (#E7E8E6) */}
        <View style={styles.howItWorksSection}>
          <Text style={styles.howItWorksEyebrow}>HOW IT WORKS</Text>
          <Text style={styles.howItWorksTitle}>Protection in 3 seconds.</Text>
          <View style={styles.stepsCol}>
            {[
              { num: '01', title: 'Tap, Shake 3×, or Speak', desc: 'Trigger SOS instantly—even without looking at your screen.' },
              { num: '02', title: 'Live GPS Locks In', desc: 'Your exact BMSIT campus coordinates attach automatically.' },
              { num: '03', title: 'Circle & Security Alerted', desc: 'Trusted contacts & campus security receive your alert.' },
            ].map((step) => (
              <View key={step.num} style={styles.stepCard}>
                <View style={styles.stepBadge}>
                  <Text style={styles.stepNum}>{step.num}</Text>
                </View>
                <View style={styles.stepTextWrap}>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepDesc}>{step.desc}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* 3. Dark Stories Section */}
        <View style={styles.darkSection}>
          <Text style={styles.storiesTitle}>Built for</Text>
          <Text style={styles.storiesSubtitle}>
            students, commuters, and families to stay connected when it matters most.
          </Text>

          <BuiltForFlashcards onAction={handleFinishOnboarding} />

          {/* 4. Interactive Feature Cards */}
          <Animated.View
            entering={reduceMotion ? undefined : FadeInUp.delay(240).duration(500).easing(MOTION.cardEasing)}
            style={styles.pricingCard}
          >
            <View style={styles.pricingHeader}>
              <Text style={styles.pricingTitle}>Campus Safety</Text>
              <Text style={styles.pricingPriceTeal}>Always Free</Text>
            </View>

            <View style={styles.featureList}>
              {SAFETY_FEATURES.map((item, idx) => {
                const isSelected = selectedFeature === idx;
                return (
                  <Pressable
                    key={item.label}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setSelectedFeature(idx);
                    }}
                    style={({ pressed }) => [
                      styles.featureRow,
                      isSelected && styles.featureRowSelected,
                      pressed && { transform: [{ scale: 0.98 }] },
                    ]}
                  >
                    <Ionicons
                      name={isSelected ? 'checkmark-circle' : item.icon}
                      size={20}
                      color={ORANGE}
                    />
                    <Text
                      style={[
                        styles.featureText,
                        isSelected && styles.featureTextSelected,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              style={({ pressed }) => [styles.tealCtaBtn, pressed && styles.ctaPressed]}
              onPress={handleFinishOnboarding}
            >
              <Text style={styles.tealCtaText}>Activate Suraksha  →</Text>
            </Pressable>
          </Animated.View>

          {/* Trusted Circle Card */}
          <Animated.View
            entering={reduceMotion ? undefined : FadeInUp.delay(300).duration(500).easing(MOTION.cardEasing)}
          >
            <Pressable
              onPress={handleFinishOnboarding}
              style={({ pressed }) => [styles.missionCard, pressed && styles.cardPressedScale]}
            >
              <LinearGradient
                colors={['#FF7A42', ORANGE]}
                style={styles.missionVisual}
              >
                <View style={styles.missionPhoneSilhouette}>
                  <SurakshaLogoMark size={46} />
                </View>
              </LinearGradient>
              <View style={styles.missionBody}>
                <View style={styles.pricingHeader}>
                  <Text style={styles.pricingTitle}>Trusted Circle</Text>
                  <Text style={styles.pricingPriceDark}>Up to 5 contacts</Text>
                </View>
                <Text style={styles.missionSubtitle}>
                  Add family &amp; friends for instant emergency alerts
                </Text>
              </View>
            </Pressable>
          </Animated.View>

          {/* 5. Frequently Asked Questions */}
          <View style={styles.faqSection}>
            <Text style={styles.faqHeading}>Frequently asked{'\n'}questions</Text>
            <Text style={styles.faqSubheading}>
              Everything you need to know before getting started.
            </Text>

            <View style={styles.faqList}>
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <Animated.View
                    key={item.q}
                    layout={reduceMotion ? undefined : LinearTransition.springify()}
                  >
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setOpenFaq(isOpen ? null : idx);
                      }}
                      style={[styles.faqItem, isOpen && styles.faqItemOpen]}
                    >
                      <View style={styles.faqQuestionRow}>
                        <View style={[styles.faqIconCircle, isOpen && styles.faqIconCircleOpen]}>
                          <Ionicons
                            name={isOpen ? 'remove' : 'add'}
                            size={16}
                            color={isOpen ? ORANGE_LIGHT : '#8E8E93'}
                          />
                        </View>
                        <Text style={[styles.faqQuestion, isOpen && styles.faqQuestionOpen]}>
                          {item.q}
                        </Text>
                      </View>
                      {isOpen ? (
                        <Animated.Text
                          entering={reduceMotion ? undefined : FadeIn.duration(200)}
                          style={styles.faqAnswer}
                        >
                          {item.a}
                        </Animated.Text>
                      ) : null}
                    </Pressable>
                  </Animated.View>
                );
              })}
            </View>
          </View>
        </View>
      </Animated.ScrollView>

      {/* Menu Modal */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setMenuOpen(false)}>
          <View style={styles.menuSheet}>
            <View style={styles.menuSheetHeader}>
              <View style={styles.brandRow}>
                <SurakshaLogoMark size={24} />
                <Text style={styles.brandText}>SURAKSHA</Text>
              </View>
              <Pressable onPress={() => setMenuOpen(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </Pressable>
            </View>

            <Pressable
              style={styles.menuNavItem}
              onPress={() => {
                setMenuOpen(false);
                scrollRef.current?.scrollTo({ y: 0, animated: true });
              }}
            >
              <Text style={styles.menuNavText}>Top of Overview</Text>
            </Pressable>
            <Pressable
              style={styles.menuNavItem}
              onPress={() => {
                setMenuOpen(false);
                void handleFinishOnboarding();
              }}
            >
              <Text style={[styles.menuNavText, { color: ORANGE }]}>Continue to App  →</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK,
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
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 20,
    letterSpacing: -0.6,
    color: DARK,
  },
  menuButton: {
    backgroundColor: DARK,
    width: 52,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  menuLine: {
    width: 18,
    height: 1.8,
    backgroundColor: '#FFFFFF',
    borderRadius: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroSection: {
    backgroundColor: ORANGE,
    paddingTop: 122,
    paddingHorizontal: 20,
    alignItems: 'center',
    overflow: 'hidden',
  },
  ambientOrbLeft: {
    position: 'absolute',
    top: 60,
    left: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  ambientOrbRight: {
    position: 'absolute',
    top: 180,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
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
    marginBottom: 16,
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
    fontSize: 17,
    lineHeight: 24,
    color: DARK,
    textAlign: 'center',
    marginTop: 14,
    marginBottom: 28,
  },
  heroSubtitleBold: {
    fontFamily: 'Inter_700Bold',
    color: DARK,
  },
  phoneBezel: {
    width: '88%',
    backgroundColor: DARK,
    borderTopLeftRadius: 42,
    borderTopRightRadius: 42,
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
  },
  phoneScreen: {
    backgroundColor: '#F5F5F3',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 18,
  },
  phoneStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  phoneTime: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: DARK,
  },
  dynamicIsland: {
    width: 78,
    height: 22,
    backgroundColor: DARK,
    borderRadius: 999,
  },
  phoneStatusIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  notifCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 12,
  },
  notifAppIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifTextWrap: {
    flex: 1,
  },
  notifEyebrow: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: '#8E8E93',
  },
  notifTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    color: DARK,
    marginTop: 1,
  },
  phonePreviewCard: {
    height: 220,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  phonePreviewLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#E6F4F6',
    letterSpacing: 0.4,
  },
  radarWrap: {
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarRing: {
    position: 'absolute',
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 1.5,
    borderColor: 'rgba(52, 211, 153, 0.7)',
    backgroundColor: 'rgba(52, 211, 153, 0.10)',
  },
  playCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(14, 18, 20, 0.48)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statementSection: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 72,
  },
  howItWorksSection: {
    backgroundColor: '#E7E8E6',
    paddingHorizontal: 20,
    paddingVertical: 56,
    gap: 12,
  },
  howItWorksEyebrow: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    letterSpacing: 1.2,
    color: ORANGE,
  },
  howItWorksTitle: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 32,
    color: '#181D27',
    marginBottom: 8,
  },
  stepsCol: {
    gap: 12,
  },
  stepCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  stepBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 16,
    color: '#FFFFFF',
  },
  stepTextWrap: {
    flex: 1,
    gap: 2,
  },
  stepTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15.5,
    color: '#181D27',
  },
  stepDesc: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 19,
    color: '#5B626E',
  },
  statementText: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 32,
    lineHeight: 38,
    color: DARK,
    letterSpacing: -0.3,
  },
  darkSection: {
    backgroundColor: DARK,
    paddingHorizontal: 18,
    paddingTop: 56,
    paddingBottom: 64,
    gap: 20,
  },
  storiesTitle: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 38,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  storiesSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 23,
    color: '#9E9E9E',
    textAlign: 'center',
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  caseCard: {
    borderRadius: 28,
    padding: 22,
    minHeight: 310,
    overflow: 'hidden',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#253136',
  },
  caseCardActive: {
    borderColor: '#34D399',
  },
  cardPressedScale: {
    transform: [{ scale: 0.975 }],
  },
  playCircleActive: {
    backgroundColor: ORANGE,
    borderColor: '#FF7A42',
  },
  previewActiveHint: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    color: '#34D399',
    marginTop: 10,
  },
  alpaLogo: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 32,
    color: '#FFFFFF',
    marginBottom: 10,
  },
  kLogo: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 34,
    color: '#FFFFFF',
    marginBottom: 10,
  },
  caseHeadline: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 22,
    lineHeight: 27,
    color: '#FFFFFF',
  },
  casePlayWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 16,
  },
  tealCtaBtn: {
    backgroundColor: ORANGE,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaPressed: {
    transform: [{ scale: 0.97 }],
    opacity: 0.92,
  },
  tealCtaText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    color: '#FFFFFF',
  },
  pricingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 22,
    marginTop: 8,
  },
  pricingHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  pricingTitle: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 24,
    color: DARK,
  },
  pricingPriceTeal: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 18,
    color: ORANGE,
  },
  pricingPriceDark: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 18,
    color: DARK,
  },
  featureList: {
    gap: 8,
    marginBottom: 24,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  featureRowSelected: {
    backgroundColor: 'rgba(243, 104, 44, 0.06)',
    borderColor: 'rgba(243, 104, 44, 0.16)',
  },
  featureText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15.5,
    color: DARK,
  },
  featureTextSelected: {
    fontFamily: 'Inter_600SemiBold',
    color: ORANGE,
  },
  missionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    overflow: 'hidden',
  },
  missionVisual: {
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missionPhoneSilhouette: {
    width: 124,
    height: 185,
    backgroundColor: '#0A0A0B',
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-5deg' }],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
  },
  missionBody: {
    padding: 22,
  },
  missionSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15.5,
    color: '#6E6E73',
    marginTop: -8,
  },
  faqSection: {
    marginTop: 32,
  },
  faqHeading: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 32,
    lineHeight: 36,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  faqSubheading: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 23,
    color: '#9E9E9E',
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 28,
    paddingHorizontal: 12,
  },
  faqList: {
    gap: 14,
  },
  faqItem: {
    borderRadius: 18,
    padding: 18,
  },
  faqItemOpen: {
    backgroundColor: '#161C1E',
    borderWidth: 1,
    borderColor: '#253136',
  },
  faqQuestionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  faqIconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#555558',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  faqIconCircleOpen: {
    borderColor: ORANGE_LIGHT,
  },
  faqQuestion: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 22,
    color: '#FFFFFF',
  },
  faqQuestionOpen: {
    color: ORANGE_LIGHT,
  },
  faqAnswer: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 22,
    color: '#9E9E9E',
    marginTop: 10,
    marginLeft: 38,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-start',
    paddingTop: 56,
    paddingHorizontal: 16,
  },
  menuSheet: {
    backgroundColor: PILL_BG,
    borderRadius: 28,
    padding: 20,
    gap: 12,
  },
  menuSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: DARK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuNavItem: {
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  menuNavText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    color: DARK,
  },
});

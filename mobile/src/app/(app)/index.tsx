import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, Vibration, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as Network from 'expo-network';
import { Accelerometer } from 'expo-sensors';
import * as SMS from 'expo-sms';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedCard } from '../../components/AnimatedCard';
import { CallSecurityCard } from '../../components/CallSecurityCard';
import { SosButton } from '../../components/SosButton';
import { SosStatusCard } from '../../components/SosStatusCard';
import { FeedbackCard } from '../../components/FeedbackCard';
import { TopBar } from '../../components/TopBar';
import { useAuth } from '../../context/AuthContext';
import { useVoiceSos } from '../../hooks/useVoiceSos';
import { contactsStorage } from '../../services/contactsStorage';
import { notificationService } from '../../services/notificationService';
import { sosApi } from '../../services/sosApi';
import { whatsappService } from '../../services/whatsappService';
import { SosAlert, SosLocation } from '../../types/sos';
import { colors, fonts, spacing } from '../../theme/tokens';

export default function HomeScreen() {
  const { user, logout } = useAuth();
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [activeAlert, setActiveAlert] = useState<SosAlert | null>(null);
  const [currentLocation, setCurrentLocation] = useState<SosLocation | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);

  const locationSubRef = useRef<Location.LocationSubscription | null>(null);
  const shakeTimesRef = useRef<number[]>([]);
  const lastShakeRef = useRef<number>(0);
  const hasActiveSos = isSending || Boolean(activeAlert && activeAlert.status !== 'Resolved');
  const hasActiveSosRef = useRef(hasActiveSos);
  hasActiveSosRef.current = hasActiveSos;

  const startSosCountdown = () => {
    if (hasActiveSosRef.current) return;
    setCountdown((prev) => (prev === null ? 3 : prev));
  };

  const voiceTriageRef = useRef<{ transcript: string; decibelSpike?: number; audioBase64?: string } | null>(null);
  const {
    isListening: voiceListening,
    statusText: voiceStatus,
    setStatusText: setVoiceStatus,
    toggleListening: handleVoiceSosToggle,
  } = useVoiceSos({
    isSosActive: hasActiveSos,
    onTriggerSos: (matchedWord, decibelSpike, audioBase64) => {
      voiceTriageRef.current = { transcript: matchedWord, decibelSpike, audioBase64 };
      startSosCountdown();
    },
  });

  // Accurate 3-shake-to-SOS detector with 1.5s post-login grace period
  useEffect(() => {
    const armedAt = Date.now() + 1500;
    Accelerometer.setUpdateInterval(50);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      if (hasActiveSosRef.current) return;
      const now = Date.now();
      if (now < armedAt) return;

      const magnitude = Math.sqrt(x * x + y * y + z * z);
      if (magnitude > 1.85 && now - lastShakeRef.current > 240) {
        lastShakeRef.current = now;
        const recent = shakeTimesRef.current.filter((t) => now - t < 2000);
        recent.push(now);
        shakeTimesRef.current = recent;

        if (recent.length < 3) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setVoiceStatus(`Shake ${recent.length}/3 detected...`);
        } else {
          shakeTimesRef.current = [];
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          setVoiceStatus('3 shakes detected — SOS starting!');
          startSosCountdown();
        }
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    void notificationService.requestPermissions();
    Network.getNetworkStateAsync()
      .then((state) => {
        setIsOffline(!(state.isConnected && state.isInternetReachable !== false));
      })
      .catch(() => {
        setIsOffline(false);
      });
  }, []);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown === 0) {
      setCountdown(null);
      void executeSosSend();
      return;
    }
    const timer = setTimeout(() => {
      setCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (!activeAlert || activeAlert.status === 'Resolved') {
      locationSubRef.current?.remove();
      locationSubRef.current = null;
      return;
    }

    const pollTimer = setInterval(async () => {
      const updated = await sosApi.getSosStatus(activeAlert.id);
      if (updated) {
        if (updated.status !== activeAlert.status) {
          void notificationService.notifyStatusChange(
            'Suraksha SOS Update',
            `Status: ${updated.status}`
          );
        }
        setActiveAlert(updated);
      }
    }, 3000);

    return () => clearInterval(pollTimer);
  }, [activeAlert]);

  useEffect(() => {
    return () => {
      locationSubRef.current?.remove();
    };
  }, []);

  const getInitialLocation = async (): Promise<SosLocation | null> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
          setLocationError('Location permission denied. SOS will be sent without GPS; Security cannot track you live.');
        return null;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const loc: SosLocation = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        updatedAt: new Date().toISOString(),
      };
      setCurrentLocation(loc);
      setLocationError(null);
      return loc;
    } catch {
        setLocationError('Location unavailable. SOS will be sent without GPS; Security cannot track you live.');
      return null;
    }
  };

  const startLiveLocationUpdates = async (sosId: string) => {
    try {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') return;

      locationSubRef.current?.remove();
      locationSubRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 5000,
          distanceInterval: 10,
        },
        (pos) => {
          const loc: SosLocation = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            updatedAt: new Date().toISOString(),
          };
          setCurrentLocation(loc);
            void sosApi.updateSosLocation(sosId, loc).catch(() => setLocationError('Live GPS update failed. Last known location is still visible to Security.'));
        }
      );
    } catch {
      setLocationError('Live GPS is unavailable. Security can see the last known location.');
    }
  };

  const executeSosSend = async () => {
    const studentId = user?.studentId ?? 'SURAKSHA-STUDENT';
    const studentName = user?.name ?? 'Suraksha Student';
    setSosError(null);
    setIsSending(true);
    Vibration.vibrate([0, 250, 120, 250]);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);

    try {
      // Wait at most 2s for GPS so SOS dispatches immediately to the security website
      const loc = await Promise.race([
        getInitialLocation(),
        new Promise<SosLocation | null>((resolve) =>
            setTimeout(() => resolve(currentLocation), 5000)
        ),
      ]);
      const voiceTriage = voiceTriageRef.current;
      voiceTriageRef.current = null;
      const alert = await sosApi.sendSos({
        studentId,
        studentName,
        location: loc,
        voiceTriage,
      });
      setActiveAlert(alert);
      void startLiveLocationUpdates(alert.id);

      const contacts = await contactsStorage.getContacts();
      if (contacts.length > 0) {
        void whatsappService.sendSosAlert({
          studentName,
          studentId,
          location: loc,
          phones: contacts.map((c) => c.phone),
        });
      }
      if (contacts.length > 0 && (await SMS.isAvailableAsync())) {
        const locUrl = loc
          ? `https://maps.google.com/?q=${loc.latitude},${loc.longitude}`
          : 'Location unavailable';
        void SMS.sendSMSAsync(
          contacts.map((c) => c.phone),
          `SOS! ${studentName} (${studentId}) needs help. Location: ${locUrl}`
        );
      }
    } catch (err) {
      setSosError(
        err instanceof Error ? err.message : 'Failed to send SOS. Use Call Security below.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleResolve = async () => {
    if (!activeAlert) return;
      try {
        await sosApi.cancelSos(activeAlert.id);
      } catch (error) {
        setSosError(error instanceof Error ? error.message : 'Could not cancel SOS. Contact Security.');
        return;
      }
    setActiveAlert(null);
    locationSubRef.current?.remove();
    locationSubRef.current = null;
  };

  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [headerCompact, setHeaderCompact] = useState(false);
  const [openGuide, setOpenGuide] = useState<number | null>(0);
  const [feedbackDismissedIds, setFeedbackDismissedIds] = useState<string[]>([]);
  const [gpsChipLabel, setGpsChipLabel] = useState('GPS: Tap to check');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const lastScrollY = useRef(0);

  const handleScroll = (e: { nativeEvent: { contentOffset: { y: number } } }) => {
    const y = e.nativeEvent.contentOffset.y;
    if (y > 40 && y > lastScrollY.current + 6) {
      if (!headerCompact) setHeaderCompact(true);
    } else if (y < lastScrollY.current - 6 || y <= 20) {
      if (headerCompact) setHeaderCompact(false);
    }
    lastScrollY.current = y;
  };

  const handleCardPress = (route: string, key: string) => {
    setActiveTool(key);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTimeout(() => {
      setActiveTool(null);
      router.push(route as any);
    }, 90);
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const handleMenuPress = () => {
    Alert.alert(
      user ? `${user.name} (${user.studentId})` : 'Account',
      'Campus Safety Portal',
      [
        { text: 'Preview Onboarding', onPress: () => router.push('/onboarding') },
        { text: 'Sign out', style: 'destructive', onPress: () => void handleLogout() },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  return (
    <View style={styles.root}>
      {/* Sticky Floating Pill Header (shrinks on scroll) */}
      <SafeAreaView edges={['top']} style={styles.stickyHeaderWrap} pointerEvents="box-none">
        <View style={[styles.floatingHeader, headerCompact && styles.floatingHeaderCompact]}>
          <View style={styles.brandRow}>
            <Image
              source={require('../../../assets/suraksha-logo.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
            <View>
              <Text style={styles.brandText}>SURAKSHA</Text>
              {user ? (
                <Text style={styles.brandSub}>{user.name} · {user.studentId}</Text>
              ) : null}
            </View>
          </View>
          <Pressable
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              handleMenuPress();
            }}
            style={({ pressed }) => [styles.menuButton, pressed && { transform: [{ scale: 0.92 }] }]}
            accessibilityLabel="Open menu"
          >
            <View style={styles.menuLine} />
            <View style={styles.menuLine} />
            <View style={styles.menuLine} />
          </Pressable>
        </View>
      </SafeAreaView>

      <ScrollView
        ref={scrollRef}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. UMANO Solid Orange Hero Section with SOS */}
        <View style={styles.heroSection}>
          <View style={styles.ambientOrbLeft} pointerEvents="none" />
          <View style={styles.ambientOrbRight} pointerEvents="none" />
          <View style={styles.heroBadge}>
            <View style={styles.heroBadgeDot} />
            <Text style={styles.heroBadgeText}>CAMPUS SHIELD · ACTIVE</Text>
          </View>
          <Text style={styles.heroTitle}>Campus safety,{'\n'}in focus.</Text>
          <Text style={styles.heroSubtitle}>
            One-tap <Text style={styles.heroSubtitleBold}>Personal SOS</Text> on campus &amp; beyond.
          </Text>

          <View style={styles.sosWrap}>
            <View style={styles.sosHaloOuter}>
              <View style={styles.sosHaloInner}>
                <SosButton
                  countdown={countdown}
                  isActive={Boolean(activeAlert && activeAlert.status !== 'Resolved')}
                  isSending={isSending}
                  onTrigger={() => {
                    if (hasActiveSosRef.current) return;
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
                    startSosCountdown();
                  }}
                  onCancelCountdown={() => {
                    void Haptics.selectionAsync();
                    setCountdown(null);
                  }}
                />
              </View>
            </View>

            {/* Interactive Quick Status Chips */}
            <View style={styles.chipRow}>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setVoiceStatus('3-Shake SOS is active — shake 3× anytime');
                }}
                style={({ pressed }) => [styles.heroChip, pressed && { transform: [{ scale: 0.94 }] }]}
              >
                <Ionicons name="phone-portrait-outline" size={14} color={DARK} />
                <Text style={styles.heroChipText}>3-Shake: On</Text>
              </Pressable>

              <Pressable
                onPress={async () => {
                  void Haptics.selectionAsync();
                  setGpsChipLabel('GPS: Checking...');
                  const loc = await getInitialLocation();
                  setGpsChipLabel(
                    loc ? `GPS: ${loc.latitude.toFixed(3)}, ${loc.longitude.toFixed(3)}` : 'GPS: Denied'
                  );
                }}
                style={({ pressed }) => [styles.heroChip, pressed && { transform: [{ scale: 0.94 }] }]}
              >
                <Ionicons name="location-outline" size={14} color={DARK} />
                <Text style={styles.heroChipText}>{gpsChipLabel}</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={handleVoiceSosToggle}
              style={({ pressed }) => [
                styles.voiceSosBtn,
                voiceListening && styles.voiceSosBtnActive,
                pressed && { transform: [{ scale: 0.96 }] },
              ]}
            >
              {voiceListening ? <View style={styles.voiceLiveDot} /> : null}
              <Ionicons
                name={voiceListening ? 'mic' : 'mic-outline'}
                size={18}
                color={voiceListening ? '#FF7A42' : DARK}
              />
              <Text
                style={[
                  styles.voiceSosText,
                  voiceListening && { color: '#FFFFFF' },
                ]}
              >
                {voiceListening ? 'Voice SOS · Live' : 'Voice SOS'}
              </Text>
            </Pressable>

            {voiceStatus ? (
              <Text style={styles.voiceStatusText}>{voiceStatus}</Text>
            ) : null}
          </View>

          {sosError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{sosError}</Text>
            </View>
          ) : null}

          {isSending || activeAlert ? (
            <View style={styles.statusWrap}>
              <SosStatusCard
                alert={activeAlert}
                isSending={isSending}
                locationError={locationError}
                onResolve={handleResolve}
              />
              {activeAlert?.status === 'Resolved' && !feedbackDismissedIds.includes(activeAlert.id) ? (
                <View style={{ marginTop: 12 }}>
                  <FeedbackCard
                    sosId={activeAlert.id}
                    userId={user?.studentId}
                    onDone={() => setFeedbackDismissedIds((prev) => [...prev, activeAlert.id])}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* 2. Pure White Statement Section (#FFFFFF) */}
        <View style={styles.whiteStatementSection}>
          <Text style={styles.statementText}>
            Emergencies don't wait. Help is always one tap—or 3 shakes—away.
          </Text>
        </View>

        {/* 3. Neutral How-It-Works / Call Security Section (#E7E8E6) */}
        <View style={styles.neutralSection}>
          <CallSecurityCard
            isOffline={isOffline}
            studentName={user?.name ?? 'Student'}
            studentId={user?.studentId ?? ''}
            location={currentLocation}
          />
        </View>

        {/* 3. Dark Quick Actions Section */}
        <View style={styles.darkSection}>
          <Text style={styles.darkHeading}>Safety Tools</Text>
          <Text style={styles.darkSubheading}>
            Everything you need to stay connected and protected on campus.
          </Text>

          <View style={styles.cardsGrid}>
            <Pressable
              style={styles.darkCard}
              onPress={() => handleCardPress('/(app)/reports', 'reports')}
            >
              <View style={styles.darkCardTop}>
                <View style={styles.darkCardIcon}>
                  <Ionicons name="document-text" size={22} color={ORANGE_LIGHT} />
                </View>
                <Text style={styles.darkCardTitle}>Report Incident</Text>
                <Text style={styles.darkCardSub}>Log &amp; share campus safety incidents</Text>
              </View>
              <View style={styles.orangePillBtn}>
                <Text style={styles.orangePillText}>Open reports  →</Text>
              </View>
            </Pressable>

            <Pressable
              style={styles.darkCard}
              onPress={() => handleCardPress('/(app)/contacts', 'contacts')}
            >
              <View style={styles.darkCardTop}>
                <View style={styles.darkCardIcon}>
                  <Ionicons name="people" size={22} color={ORANGE_LIGHT} />
                </View>
                <Text style={styles.darkCardTitle}>Trusted Contacts</Text>
                <Text style={styles.darkCardSub}>Manage your emergency SOS circle</Text>
              </View>
              <View style={styles.orangePillBtn}>
                <Text style={styles.orangePillText}>Manage circle  →</Text>
              </View>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.whiteCard,
                (pressed || activeTool === 'map') && styles.cardPressed,
              ]}
              onPress={() => handleCardPress('/(app)/map', 'map')}
            >
              <View style={styles.whiteCardHeader}>
                <Text style={styles.whiteCardTitle}>Campus Map</Text>
                <Text style={styles.whiteCardTag}>Live GPS</Text>
              </View>
              <Text style={styles.whiteCardSub}>View safe zones &amp; security posts</Text>
              <View style={styles.orangePillBtn}>
                <Text style={styles.orangePillText}>Open map  →</Text>
              </View>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.whiteCard,
                (pressed || activeTool === 'tips') && styles.cardPressed,
              ]}
              onPress={() => handleCardPress('/(app)/tips', 'tips')}
            >
              <View style={styles.whiteCardHeader}>
                <Text style={styles.whiteCardTitle}>Safety Tips</Text>
                <Text style={styles.whiteCardTag}>Guides</Text>
              </View>
              <Text style={styles.whiteCardSub}>Essential campus &amp; travel safety</Text>
            </Pressable>
          </View>

          {/* Interactive Quick Safety Guide Accordion */}
          <View style={styles.guideSection}>
            <Text style={styles.guideHeading}>Quick Safety Guide</Text>
            {[
              {
                q: 'How does 3-Shake SOS work?',
                a: 'Shake your phone 3 times firmly within 2 seconds to trigger a 3-second cancellable SOS countdown.',
              },
              {
                q: 'What happens when SOS sends?',
                a: 'Your live GPS coordinates and emergency alert are shared with your Trusted Circle and Campus Security.',
              },
              {
                q: 'What if I have no internet?',
                a: 'Suraksha automatically falls back to native SMS so your SOS alert still reaches your contacts.',
              },
            ].map((item, idx) => {
              const isOpen = openGuide === idx;
              return (
                <Pressable
                  key={item.q}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setOpenGuide(isOpen ? null : idx);
                  }}
                  style={[styles.guideItem, isOpen && styles.guideItemOpen]}
                >
                  <View style={styles.guideRow}>
                    <Ionicons
                      name={isOpen ? 'remove-circle-outline' : 'add-circle-outline'}
                      size={20}
                      color={isOpen ? ORANGE_LIGHT : '#8E8E93'}
                    />
                    <Text style={[styles.guideQ, isOpen && { color: ORANGE_LIGHT }]}>{item.q}</Text>
                  </View>
                  {isOpen ? <Text style={styles.guideA}>{item.a}</Text> : null}
                </Pressable>
              );
            })}
          </View>

          <View style={{ marginTop: 20 }}>
            <FeedbackCard userId={user?.studentId} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const ORANGE = '#FF692E';
const ORANGE_LIGHT = '#FF692E';
const DARK = '#0A0D12';
const LIGHT_BG = '#FFFFFF';
const PILL_BG = '#F2F3F5';

const styles = StyleSheet.create({
  root: {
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
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
  },
  brandText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 18,
    letterSpacing: -0.5,
    color: DARK,
  },
  brandSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    color: '#6E6E73',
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
    paddingTop: 118,
    paddingBottom: 42,
    paddingHorizontal: 20,
    alignItems: 'center',
    overflow: 'hidden',
  },
  ambientOrbLeft: {
    position: 'absolute',
    top: 40,
    left: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  ambientOrbRight: {
    position: 'absolute',
    bottom: 20,
    right: -70,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  sosHaloOuter: {
    padding: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  sosHaloInner: {
    padding: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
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
    fontSize: 42,
    lineHeight: 45,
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
    marginTop: 10,
    marginBottom: 24,
  },
  heroSubtitleBold: {
    fontFamily: 'Inter_700Bold',
  },
  sosWrap: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
    gap: 12,
  },
  voiceSosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PILL_BG,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  voiceSosBtnActive: {
    backgroundColor: 'rgba(17, 17, 17, 0.90)',
    borderWidth: 1,
    borderColor: 'rgba(255, 122, 66, 0.45)',
  },
  voiceLiveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#FF7A42',
  },
  voiceSosText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: DARK,
  },
  voiceStatusText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    color: DARK,
    textAlign: 'center',
  },
  statusWrap: {
    width: '100%',
    marginTop: 12,
  },
  errorBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginTop: 12,
    width: '100%',
  },
  errorText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: '#DC2626',
    textAlign: 'center',
  },
  whiteStatementSection: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 44,
  },
  neutralSection: {
    backgroundColor: '#E7E8E6',
    paddingHorizontal: 20,
    paddingVertical: 36,
  },
  statementText: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 28,
    lineHeight: 34,
    color: DARK,
  },
  darkSection: {
    backgroundColor: DARK,
    paddingHorizontal: 18,
    paddingTop: 44,
    paddingBottom: 110,
  },
  darkHeading: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 34,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  darkSubheading: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 22,
    color: '#9E9E9E',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  cardsGrid: {
    gap: 16,
  },
  darkCard: {
    backgroundColor: '#171C1E',
    borderRadius: 28,
    padding: 22,
    borderWidth: 1,
    borderColor: '#253136',
    gap: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 6,
  },
  darkCardTop: {
    gap: 8,
  },
  darkCardIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(243, 104, 44, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  darkCardTitle: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 22,
    color: '#FFFFFF',
  },
  darkCardSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    color: '#9E9E9E',
  },
  whiteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 22,
    gap: 14,
    borderWidth: 1,
    borderColor: 'rgba(20, 72, 83, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  whiteCardHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  whiteCardTitle: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 22,
    color: DARK,
  },
  whiteCardTag: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 16,
    color: ORANGE,
  },
  whiteCardSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14.5,
    color: '#6E6E73',
  },
  orangePillBtn: {
    backgroundColor: ORANGE,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orangePillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15.5,
    color: '#FFFFFF',
  },
  floatingHeaderCompact: {
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  bottomPillWrap: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingBottom: 8,
  },
  bottomPill: {
    backgroundColor: 'rgba(17, 17, 17, 0.94)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#2C2C2E',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 12,
  },
  bottomTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  bottomTabPressed: {
    transform: [{ scale: 0.9 }],
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  bottomTabText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    color: '#9E9E9E',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(17, 17, 17, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(17, 17, 17, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroChipText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    color: DARK,
  },
  guideSection: {
    marginTop: 28,
    gap: 10,
  },
  guideHeading: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 26,
    color: '#FFFFFF',
    marginBottom: 4,
  },
  guideItem: {
    borderRadius: 18,
    padding: 16,
    backgroundColor: '#171C1E',
    borderWidth: 1,
    borderColor: '#253136',
  },
  guideItemOpen: {
    borderColor: ORANGE_LIGHT,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  guideQ: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  guideA: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    color: '#9E9E9E',
    marginTop: 8,
    marginLeft: 30,
  },
  cardPressed: {
    transform: [{ scale: 0.97 }],
    opacity: 0.92,
  },
});

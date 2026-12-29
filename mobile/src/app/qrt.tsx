import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { qrtApi, QrtSession } from '../services/qrtApi';

function getMedSpeechModule() {
  try {
    if (!requireOptionalNativeModule('ExpoSpeechRecognition')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-speech-recognition').ExpoSpeechRecognitionModule;
  } catch {
    return null;
  }
}

const ORANGE = '#FF692E';
const DARK = '#0A0D12';

const nextStatuses: Record<string, string[]> = {
  assigned: ['accepted', 'rejected'],
  accepted: ['en_route'],
  en_route: ['arrived'],
  arrived: ['resolved'],
};

const statusLabels: Record<string, string> = {
  assigned: 'Assigned',
  accepted: 'Accepted',
  rejected: 'Rejected',
  en_route: 'En route',
  arrived: 'Arrived',
  resolved: 'Resolved',
};

const sosStatusLabels: Record<string, string> = {
  ACTIVE_DISPATCH: 'Pending Security Review',
  ACKNOWLEDGED: 'Security Acknowledged',
  RESPONDER_ON_THE_WAY: 'Dispatched · On The Way',
  RESOLVED: 'Resolved',
  CANCELLED: 'Cancelled',
};

function isLiveGps(updatedAt?: string | null) {
  if (!updatedAt) return false;
  const t = Date.parse(String(updatedAt).includes('T') ? String(updatedAt) : String(updatedAt).replace(' ', 'T') + 'Z');
  return Number.isFinite(t) && Date.now() - t < 45000;
}

function parseTriage(raw: any): { level: string; score: number; directive: string } | null {
  if (!raw) return null;
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const p = JSON.parse(raw);
      return { level: p.threat_level || 'HIGH', score: Number(p.ai_score) || 82, directive: p.directive || '' };
    } catch {}
  }
  const str = String(raw);
  const level = str.includes('CODE_RED_CRITICAL')
    ? 'CODE_RED_CRITICAL'
    : str.includes('HIGH')
    ? 'HIGH'
    : str.includes('LOW')
    ? 'LOW'
    : 'ELEVATED';
  return {
    level,
    score: level === 'CODE_RED_CRITICAL' ? 96 : level === 'HIGH' ? 82 : level === 'LOW' ? 40 : 64,
    directive: str.replace(/^[A-Z_]+\s*—\s*/, ''),
  };
}

export default function QrtMobilePortal() {
  const [session, setSession] = useState<QrtSession | null>(null);
  const [activeTab, setActiveTab] = useState<'assignments' | 'agnes' | 'medical'>('assignments');
  const [medInput, setMedInput] = useState('');
  const [medBusy, setMedBusy] = useState(false);
  const [medListening, setMedListening] = useState(false);
  const medSpeechSubsRef = useRef<Array<{ remove: () => void }>>([]);
  const orbPulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const duration = medListening ? 700 : 1600;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(orbPulse, { toValue: medListening ? 1.16 : 1.08, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(orbPulse, { toValue: 1.0, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [orbPulse, medListening]);

  const stopMedVoice = useCallback(() => {
    medSpeechSubsRef.current.forEach((s) => {
      try { s.remove(); } catch {}
    });
    medSpeechSubsRef.current = [];
    try { getMedSpeechModule()?.stop?.(); } catch {}
    setMedListening(false);
  }, []);

  useEffect(() => () => stopMedVoice(), [stopMedVoice]);

  const toggleMedVoice = async () => {
    if (medListening) {
      stopMedVoice();
      return;
    }
    const speech = getMedSpeechModule();
    if (!speech) {
      Alert.alert(
        'Voice input unavailable in Expo Go',
        'Use a custom dev build for live microphone dictation, or type/tap a symptom pill below.',
      );
      return;
    }
    try {
      const perm = await speech.requestPermissionsAsync();
      if (!perm?.granted) {
        Alert.alert('Microphone permission needed', 'Allow microphone & speech access to speak to Agnes AI.');
        return;
      }
      stopMedVoice();
      setMedListening(true);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      const resSub = speech.addListener('result', (ev: any) => {
        const transcript = String(ev?.results?.[0]?.transcript || '').trim();
        if (transcript) setMedInput(transcript);
        if (ev?.isFinal && transcript) {
          stopMedVoice();
          void askMedical(transcript);
        }
      });
      const endSub = speech.addListener('end', () => {
        stopMedVoice();
      });
      const errSub = speech.addListener('error', () => {
        stopMedVoice();
      });
      medSpeechSubsRef.current = [resSub, endSub, errSub].filter(Boolean);
      speech.start({ lang: 'en-US', interimResults: true, continuous: false });
    } catch {
      stopMedVoice();
      Alert.alert('Voice error', 'Could not start speech recognition. Please type your symptom.');
    }
  };
  const [medMessages, setMedMessages] = useState<Array<{ id: string; role: 'user' | 'assistant'; text?: string; advice?: any }>>([
    {
      id: 'med-welcome',
      role: 'assistant',
      advice: {
        summary: 'Agnes Medical Assistant ready. Tap a symptom or describe the injury.',
        steps: ['Tap a quick button below for instant first-aid steps.'],
        urgency: 'READY',
      },
    },
  ]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});

  // Live SOS Popup
  const [popupAssignment, setPopupAssignment] = useState<any | null>(null);
  const seenStatus = useRef<Map<string, string>>(new Map());
  const initialLoad = useRef(true);

  // Agnes Rescue Plan State
  const [selectedPlanSosId, setSelectedPlanSosId] = useState<string | null>(null);
  const [planData, setPlanData] = useState<any | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');
  const [noteText, setNoteText] = useState('');
  const [noteStatus, setNoteStatus] = useState('');

  // Live GPS Sharing to Security Map
  const [sharingGps, setSharingGps] = useState(false);
  const gpsWatcherRef = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    qrtApi.getSession().then((s) => {
      if (!s) {
        router.replace('/login');
        return;
      }
      setSession(s);
    });
    return () => {
      gpsWatcherRef.current?.remove();
      gpsWatcherRef.current = null;
    };
  }, []);

  const loadAssignments = useCallback(async (tok: string) => {
    try {
      const list = await qrtApi.getAssignments(tok);
      setAssignments(list);
      setError('');

      const activeList = list.filter((a: any) => !a.sos_resolved && a.status !== 'resolved' && a.status !== 'rejected');
      setSelectedPlanSosId((prev) => {
        if (prev && activeList.some((a: any) => a.emergency_id === prev)) return prev;
        return activeList[0]?.emergency_id || null;
      });

      if (initialLoad.current) {
        initialLoad.current = false;
        list.forEach((a: any) => seenStatus.current.set(a.id, `${a.status}:${a.sos_status || ''}`));
        const firstPending = list.find((a: any) => !a.sos_resolved && a.status === 'assigned');
        if (firstPending) {
          setPopupAssignment(firstPending);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        }
      } else {
        const changed = list.find((a: any) => seenStatus.current.get(a.id) !== `${a.status}:${a.sos_status || ''}`);
        list.forEach((a: any) => seenStatus.current.set(a.id, `${a.status}:${a.sos_status || ''}`));
        if (changed && !changed.sos_resolved && changed.status !== 'resolved' && changed.status !== 'rejected') {
          setPopupAssignment(changed);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assignments.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!session?.token) return;
    void loadAssignments(session.token);
    const timer = setInterval(() => void loadAssignments(session.token), 3000);
    return () => clearInterval(timer);
  }, [session?.token, loadAssignments]);

  const fetchPlan = useCallback(async (tok: string, sosId: string) => {
    setPlanLoading(true);
    setPlanError('');
    try {
      const p = await qrtApi.getAgnesRescuePlan(tok, sosId);
      setPlanData(p);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Unable to load Agnes rescue plan.');
      setPlanData(null);
    } finally {
      setPlanLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'agnes' && session?.token && selectedPlanSosId) {
      void fetchPlan(session.token, selectedPlanSosId);
    }
  }, [activeTab, session?.token, selectedPlanSosId, fetchPlan]);

  const toggleShareGps = async (val: boolean) => {
    if (!session?.token) return;
    if (!val) {
      gpsWatcherRef.current?.remove();
      gpsWatcherRef.current = null;
      setSharingGps(false);
      void qrtApi.updatePosition(session.token, 0, 0, false).catch(() => {});
      return;
    }
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow location access to share your QRT position with Security.');
      return;
    }
    setSharingGps(true);
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    void qrtApi.updatePosition(session.token, pos.coords.latitude, pos.coords.longitude, true).catch(() => {});
    gpsWatcherRef.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, timeInterval: 10000, distanceInterval: 10 },
      (loc) => {
        void qrtApi.updatePosition(session.token, loc.coords.latitude, loc.coords.longitude, true).catch(() => {});
      },
    );
  };

  const handleStatusUpdate = async (assignmentId: string, status: string) => {
    if (!session?.token) return;
    setBusyId(assignmentId);
    try {
      await qrtApi.updateStatus(session.token, assignmentId, status);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await loadAssignments(session.token);
    } catch (err) {
      Alert.alert('Update failed', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveSos = async (sosId: string) => {
    if (!session?.token) return;
    setBusyId(sosId);
    try {
      await qrtApi.resolveSos(session.token, sosId);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPopupAssignment(null);
      setPlanData(null);
      await loadAssignments(session.token);
    } catch (err) {
      setPopupAssignment(null);
      await loadAssignments(session.token).catch(() => {});
      Alert.alert('Resolve failed', err instanceof Error ? err.message : 'Unable to resolve SOS.');
    } finally {
      setBusyId(null);
    }
  };

  const openRescuePlanTab = (sosId: string) => {
    setPopupAssignment(null);
    setSelectedPlanSosId(sosId);
    setActiveTab('agnes');
  };

  const handleSaveNote = async () => {
    if (!session?.token || !selectedPlanSosId || !noteText.trim()) return;
    try {
      await qrtApi.saveNote(session.token, selectedPlanSosId, noteText.trim());
      setNoteText('');
      setNoteStatus('Note saved');
      setTimeout(() => setNoteStatus(''), 2500);
    } catch (err) {
      setNoteStatus(err instanceof Error ? err.message : 'Could not save note');
    }
  };

  const handleLogout = async () => {
    gpsWatcherRef.current?.remove();
    gpsWatcherRef.current = null;
    await qrtApi.clearSession(session?.token);
    router.replace('/login');
  };

  const openMaps = (lat?: number | null, lng?: number | null) => {
    if (lat == null || lng == null) return;
    void Linking.openURL(`https://maps.google.com/?q=${lat},${lng}`);
  };

  const askMedical = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || !session?.token || medBusy) return;
    setMedMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: q }]);
    setMedInput('');
    setMedBusy(true);
    try {
      const advice = await qrtApi.askMedicalAssistant(session.token, q, selectedPlanSosId);
      if (advice) {
        setMedMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'assistant', advice }]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Medical Assistant.';
      if (/sign-in required/i.test(msg)) {
        await qrtApi.clearSession();
        router.replace('/login');
        return;
      }
      setMedMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: 'assistant', text: msg },
      ]);
    } finally {
      setMedBusy(false);
    }
  };

  const activeAssignments = assignments.filter((a) => !a.sos_resolved && a.status !== 'resolved' && a.status !== 'rejected');
  const planAssignment = activeAssignments.find((a) => a.emergency_id === selectedPlanSosId) || null;

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerEyebrow}>QRT RESPONDER PORTAL</Text>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {session?.user?.name || session?.user?.id || 'QRT Unit'}
          </Text>
          <Text style={styles.headerSub}>{session?.user?.id}</Text>
        </View>
        <Pressable onPress={handleLogout} style={styles.logoutBtn}>
          <Ionicons name="log-out-outline" size={18} color="#FFFFFF" />
          <Text style={styles.logoutText}>Sign Out</Text>
        </Pressable>
      </View>

      {/* Live Position Share Toggle */}
      <View style={styles.gpsBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.gpsTitle}>Share Live QRT Position</Text>
          <Text style={styles.gpsSub}>Shows your phone location on the Security dispatch map</Text>
        </View>
        <Switch value={sharingGps} onValueChange={toggleShareGps} trackColor={{ true: ORANGE }} />
      </View>

      {/* Website-matching QRT Workspace Tabs */}
      <View style={styles.tabBar}>
        <Pressable
          onPress={() => setActiveTab('assignments')}
          style={[styles.tabBtn, activeTab === 'assignments' && styles.tabBtnActive]}
        >
          <Ionicons name="radio-outline" size={16} color={activeTab === 'assignments' ? '#FFFFFF' : '#1F1B16'} />
          <Text style={[styles.tabText, activeTab === 'assignments' && styles.tabTextActive]}>
            My Assignments ({activeAssignments.length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('agnes')}
          style={[styles.tabBtn, activeTab === 'agnes' && styles.tabBtnActive]}
        >
          <Ionicons name="git-branch-outline" size={16} color={activeTab === 'agnes' ? '#FFFFFF' : '#1F1B16'} />
          <Text style={[styles.tabText, activeTab === 'agnes' && styles.tabTextActive]}>
            Agnes Plan
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setActiveTab('medical')}
          style={[styles.tabBtn, activeTab === 'medical' && styles.tabBtnActive]}
        >
          <Ionicons name="medkit-outline" size={16} color={activeTab === 'medical' ? '#FFFFFF' : '#1F1B16'} />
          <Text style={[styles.tabText, activeTab === 'medical' && styles.tabTextActive]}>
            Medical AI
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              if (session?.token) {
                setRefreshing(true);
                void loadAssignments(session.token);
                if (activeTab === 'agnes' && selectedPlanSosId) {
                  void fetchPlan(session.token, selectedPlanSosId);
                }
              }
            }}
          />
        }
      >
        {error ? <Text style={styles.errorBanner}>{error}</Text> : null}

        {activeTab === 'assignments' ? (
          loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={ORANGE} />
              <Text style={styles.mutedText}>Loading assigned emergencies…</Text>
            </View>
          ) : assignments.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="shield-checkmark-outline" size={36} color={ORANGE} />
              <Text style={styles.emptyTitle}>No assignments yet</Text>
              <Text style={styles.emptySub}>
                New emergencies assigned to {session?.user?.id || 'your unit'} will appear here, along with your Agnes Rescue Plan.
              </Text>
            </View>
          ) : (
            <>
              {activeAssignments.length > 0 && (
                <Text style={styles.sectionTitle}>Active SOS Assigned To You ({activeAssignments.length})</Text>
              )}

              {assignments.map((a) => {
                const isClosed = a.sos_resolved || a.status === 'resolved' || a.status === 'rejected';
                const triage = parseTriage(a.acoustic_triage);
                const transitions = nextStatuses[a.status] || [];
                const showHistory = Boolean(expandedHistory[a.id]);
                return (
                  <View key={a.id} style={[styles.card, !isClosed && styles.cardActive]}>
                    <View style={styles.cardTopRow}>
                      <Text style={styles.sosIdText}>{a.emergency_id}</Text>
                      <View style={[styles.statusBadge, isClosed ? styles.statusClosed : styles.statusOpen]}>
                        <Text style={styles.statusBadgeText}>
                          {a.sos_resolved ? 'Resolved' : statusLabels[a.status] || a.status}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.studentName}>
                      {a.emergency?.user_name || 'Student'} {a.emergency?.user_id ? `(${a.emergency.user_id})` : ''}
                    </Text>
                    <Text style={styles.locationText}>
                      {a.emergency?.location_name || 'Campus'}
                      {a.emergency?.latitude != null && a.emergency?.longitude != null
                        ? ` · ${Number(a.emergency.latitude).toFixed(5)}, ${Number(a.emergency.longitude).toFixed(5)}`
                        : ''}
                    </Text>

                    <View style={styles.pillRow}>
                      <View style={styles.infoPill}>
                        <Text style={styles.infoPillText}>
                          {sosStatusLabels[a.sos_status] || a.sos_status || 'Dispatched'}
                        </Text>
                      </View>
                      <View style={[styles.infoPill, isClosed ? { backgroundColor: '#D1FAE5' } : { backgroundColor: '#FEE2E2' }]}>
                        <Text style={[styles.infoPillText, { color: isClosed ? '#065F46' : '#991B1B' }]}>
                          {a.sos_resolved || a.status === 'resolved' ? 'Resolved' : 'Not Resolved'}
                        </Text>
                      </View>
                    </View>

                    {triage && !isClosed ? (
                      <View style={styles.triageBox}>
                        <Text style={styles.triageTitle}>AGNES AI TRIAGE · {triage.level} ({triage.score}/100)</Text>
                        <Text style={styles.triageBody}>{triage.directive}</Text>
                      </View>
                    ) : null}

                    {!isClosed && Array.isArray(a.route?.waypoints) && a.route.waypoints.length > 0 && (
                      <View style={styles.quickStepsBox}>
                        <Text style={styles.quickStepsTitle}>Quick rescue steps</Text>
                        {a.route.waypoints.map((wp: any) => (
                          <Text key={wp.step} style={styles.waypointText}>
                            {wp.step}. <Text style={{ fontWeight: '700' }}>{wp.name}</Text> — {wp.action}
                          </Text>
                        ))}
                      </View>
                    )}

                    {!isClosed && (
                      <View style={styles.actionStack}>
                        <View style={styles.actionRow}>
                          {a.emergency?.latitude != null && a.emergency?.longitude != null && (
                            <Pressable
                              style={styles.secondaryBtn}
                              onPress={() => openMaps(a.emergency.latitude, a.emergency.longitude)}
                            >
                              <Ionicons name="navigate-outline" size={16} color="#1F1B16" />
                              <Text style={styles.secondaryBtnText}>Open Maps</Text>
                            </Pressable>
                          )}
                          <Pressable
                            style={styles.agnesBtn}
                            onPress={() => openRescuePlanTab(a.emergency_id)}
                          >
                            <Ionicons name="git-branch-outline" size={16} color="#FFFFFF" />
                            <Text style={styles.agnesBtnText}>Open Agnes Rescue Plan</Text>
                          </Pressable>
                        </View>

                        {transitions.length > 0 && (
                          <View style={styles.actionRow}>
                            {transitions.map((st) => (
                              <Pressable
                                key={st}
                                disabled={busyId === a.id}
                                onPress={() => void handleStatusUpdate(a.id, st)}
                                style={[styles.stepBtn, st === 'rejected' && styles.rejectBtn]}
                              >
                                <Text style={[styles.stepBtnText, st === 'rejected' && { color: '#991B1B' }]}>
                                  {st === 'rejected' ? 'Reject assignment' : `Mark ${statusLabels[st].toLowerCase()}`}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        )}

                        <Pressable
                          disabled={busyId === a.emergency_id}
                          onPress={() => void handleResolveSos(a.emergency_id)}
                          style={styles.resolveBtn}
                        >
                          <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
                          <Text style={styles.resolveBtnText}>Mark Resolved</Text>
                        </Pressable>
                      </View>
                    )}

                    {Array.isArray(a.history) && a.history.length > 0 && (
                      <View style={{ marginTop: 4 }}>
                        <Pressable
                          onPress={() => setExpandedHistory((prev) => ({ ...prev, [a.id]: !prev[a.id] }))}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                        >
                          <Ionicons name={showHistory ? 'chevron-up' : 'chevron-down'} size={14} color="#6E6359" />
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#6E6359' }}>
                            Response history ({a.history.length})
                          </Text>
                        </Pressable>
                        {showHistory && (
                          <View style={{ marginTop: 6, gap: 4 }}>
                            {a.history.map((ev: any, idx: number) => (
                              <Text key={idx} style={{ fontSize: 12, color: '#4A3F35' }}>
                                • {statusLabels[ev.status] || ev.status} · {new Date(ev.at).toLocaleString()}
                              </Text>
                            ))}
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                );
              })}
            </>
          )
        ) : activeTab === 'agnes' ? (
          /* TAB 2: DEDICATED AGNES RESCUE PLAN TAB */
          activeAssignments.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="git-branch-outline" size={36} color={ORANGE} />
              <Text style={styles.emptyTitle}>No active SOS assigned to you</Text>
              <Text style={styles.emptySub}>
                As soon as Security dispatches an SOS to your QRT unit, your Agnes Rescue Plan and safest campus route will appear here.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              <View style={styles.planCard}>
                <View style={styles.cardTopRow}>
                  <Text style={styles.planCardLabel}>ACTIVE SOS PLAN</Text>
                  <Pressable
                    onPress={() => session?.token && selectedPlanSosId && void fetchPlan(session.token, selectedPlanSosId)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                  >
                    <Ionicons name="refresh" size={14} color={ORANGE} />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: ORANGE }}>Refresh Route</Text>
                  </Pressable>
                </View>
                {activeAssignments.length > 1 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {activeAssignments.map((a) => (
                      <Pressable
                        key={a.id}
                        onPress={() => setSelectedPlanSosId(a.emergency_id)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 999,
                          backgroundColor: selectedPlanSosId === a.emergency_id ? ORANGE : '#F5EDE2',
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: selectedPlanSosId === a.emergency_id ? '#FFFFFF' : '#1F1B16' }}>
                          {a.emergency_id}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.studentName}>
                    {selectedPlanSosId} · {planAssignment?.emergency?.user_name || 'Student'}
                  </Text>
                )}
              </View>

              {planLoading ? (
                <View style={styles.centerBox}>
                  <ActivityIndicator size="large" color={ORANGE} />
                  <Text style={styles.mutedText}>Finding the safest, brightest route for you…</Text>
                </View>
              ) : planError ? (
                <Text style={styles.errorBanner}>{planError}</Text>
              ) : planData ? (
                <>
                  <View style={styles.planCard}>
                    <View style={styles.cardTopRow}>
                      <Text style={styles.planCardLabel}>WHERE THE PERSON IS</Text>
                      <View style={[styles.infoPill, { backgroundColor: isLiveGps(planData.location?.updatedAt) ? '#D1FAE5' : '#FEF3C7' }]}>
                        <Text style={{ fontSize: 10, fontWeight: '800', color: isLiveGps(planData.location?.updatedAt) ? '#065F46' : '#92400E' }}>
                          {isLiveGps(planData.location?.updatedAt) ? 'Live GPS' : 'Last Known GPS'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.studentName}>{planData.location?.name || 'Campus'}</Text>
                    {planData.location?.latitude != null && planData.location?.longitude != null && (
                      <>
                        <Text style={styles.locationText}>
                          {Number(planData.location.latitude).toFixed(5)}, {Number(planData.location.longitude).toFixed(5)}
                          {planData.location.accuracy != null ? ` (±${Math.round(planData.location.accuracy)}m)` : ''}
                        </Text>
                        <Pressable
                          style={styles.agnesBtn}
                          onPress={() => openMaps(planData.location.latitude, planData.location.longitude)}
                        >
                          <Ionicons name="navigate" size={16} color="#FFFFFF" />
                          <Text style={styles.agnesBtnText}>Open in Google Maps</Text>
                        </Pressable>
                      </>
                    )}
                  </View>

                  <View style={styles.planCard}>
                    <Text style={styles.planCardLabel}>DISTANCE &amp; RESPONSE ETA</Text>
                    <Text style={styles.planBigValue}>
                      {Math.round(planData.distanceMeters || 200)} m safe transit · {Math.round(planData.etaSeconds || 60)}s ETA
                    </Text>
                    <Text style={styles.mutedText}>
                      {planData.availableResponders?.length ?? 0} other QRT units free
                    </Text>
                    {planData.assignedUnitInfo && (
                      <Text style={{ fontSize: 12, color: '#4A3F35' }}>
                        <Text style={{ fontWeight: '700' }}>Recommended Lead:</Text> {planData.assignedUnitInfo.name} · Speed {planData.assignedUnitInfo.speed_mps ?? 2.2} m/s
                      </Text>
                    )}
                  </View>

                  <View style={styles.metricsGrid}>
                    <View style={styles.metricTile}>
                      <Text style={styles.metricLabel}>Route Safety</Text>
                      <Text style={styles.metricValue}>{Math.round(planData.safetyScore ?? 88)}/100</Text>
                    </View>
                    <View style={styles.metricTile}>
                      <Text style={styles.metricLabel}>Route Lighting</Text>
                      <Text style={styles.metricValue}>{Math.round(planData.averageRouteLumens ?? 95)} lx</Text>
                    </View>
                    <View style={styles.metricTile}>
                      <Text style={styles.metricLabel}>Dark Spots Avoided</Text>
                      <Text style={styles.metricValue}>{Math.round(planData.darkspotAvoidancePct ?? 100)}%</Text>
                    </View>
                    <View style={styles.metricTile}>
                      <Text style={styles.metricLabel}>Hazard Risk</Text>
                      <Text style={styles.metricValue}>{Math.round(planData.hazardExposureScore ?? 8)}/100</Text>
                    </View>
                  </View>

                  {(planData.guidance || planData.illuminatedCorridor) && (
                    <View style={[styles.planCard, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}>
                      <Text style={[styles.planCardLabel, { color: '#065F46' }]}>GUIDANCE FOR STUDENT &amp; RESPONDER</Text>
                      {planData.guidance ? <Text style={[styles.waypointText, { color: '#064E3B' }]}>{planData.guidance}</Text> : null}
                      {planData.illuminatedCorridor ? (
                        <Text style={[styles.waypointText, { color: '#065F46', fontWeight: '700' }]}>
                          Nearest Lit Zone: {planData.illuminatedCorridor}
                        </Text>
                      ) : null}
                    </View>
                  )}

                  {Array.isArray(planData.waypoints) && planData.waypoints.length > 0 && (
                    <View style={styles.planCard}>
                      <Text style={styles.planCardLabel}>STEP-BY-STEP SAFE ROUTE</Text>
                      {planData.waypoints.map((wp: any, idx: number) => (
                        <Text key={idx} style={styles.waypointText}>
                          {idx + 1}. <Text style={{ fontWeight: '700' }}>{wp.name}</Text>
                          {wp.lumens != null ? ` (${wp.lumens} lm)` : ''} — {wp.action}
                        </Text>
                      ))}
                    </View>
                  )}

                  {Array.isArray(planData.hazardsToAvoid) && planData.hazardsToAvoid.length > 0 && (
                    <View style={[styles.planCard, { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }]}>
                      <Text style={[styles.planCardLabel, { color: '#92400E' }]}>DARK AREAS TO AVOID ON THE WAY</Text>
                      {planData.hazardsToAvoid.map((h: any, idx: number) => (
                        <Text key={idx} style={[styles.waypointText, { color: '#78350F' }]}>
                          • {h.title} ({h.location}) — {h.severity}
                        </Text>
                      ))}
                    </View>
                  )}

                  {Array.isArray(planData.warnings) && planData.warnings.length > 0 && (
                    <View style={styles.planCard}>
                      <Text style={styles.planCardLabel}>TACTICAL MITIGATIONS</Text>
                      {planData.warnings.map((w: string, idx: number) => (
                        <Text key={idx} style={styles.waypointText}>• {w}</Text>
                      ))}
                    </View>
                  )}

                  {planData.traceability && (
                    <View style={[styles.planCard, { backgroundColor: '#F5EDE2' }]}>
                      <Text style={styles.planCardLabel}>AGNES AI REASONING ({planData.modelVersion || 'agnes-3.0-pro'})</Text>
                      {planData.traceability.reasoning_summary ? (
                        <Text style={styles.waypointText}>{planData.traceability.reasoning_summary}</Text>
                      ) : null}
                    </View>
                  )}

                  <View style={styles.planCard}>
                    <Text style={styles.planCardLabel}>ADD RESPONSE NOTE</Text>
                    <TextInput
                      value={noteText}
                      onChangeText={setNoteText}
                      placeholder="Quick update note…"
                      placeholderTextColor="#8B7E74"
                      style={styles.noteInput}
                    />
                    <Pressable onPress={handleSaveNote} style={styles.stepBtn}>
                      <Text style={styles.stepBtnText}>Save Note</Text>
                    </Pressable>
                    {noteStatus ? <Text style={styles.noteSaved}>{noteStatus}</Text> : null}
                  </View>

                  {planAssignment && (nextStatuses[planAssignment.status] || []).length > 0 && (
                    <View style={styles.actionRow}>
                      {(nextStatuses[planAssignment.status] || []).map((st) => (
                        <Pressable
                          key={st}
                          disabled={busyId === planAssignment.id}
                          onPress={() => void handleStatusUpdate(planAssignment.id, st)}
                          style={[styles.stepBtn, st === 'rejected' && styles.rejectBtn]}
                        >
                          <Text style={[styles.stepBtnText, st === 'rejected' && { color: '#991B1B' }]}>
                            {st === 'rejected' ? 'Reject' : `Mark ${statusLabels[st].toLowerCase()}`}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  <Pressable
                    onPress={() => selectedPlanSosId && void handleResolveSos(selectedPlanSosId)}
                    style={styles.resolveBtn}
                  >
                    <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.resolveBtnText}>Mark Resolved</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          )
        ) : (
          /* TAB 3: AGNES MEDICAL ASSISTANT CHATBOT (Exact MindBot Orb Screen in Orange) */
          <View style={styles.medShell}>
            {/* Top Bar: <  |  Speaking to Agnes AI  |  ... */}
            <View style={styles.medTopBar}>
              <Pressable onPress={() => setActiveTab('assignments')} style={styles.medCircleIconBtn}>
                <Ionicons name="chevron-back" size={18} color="#E2E8F0" />
              </Pressable>
              <Text style={styles.medTopTitle}>Speaking to Agnes AI</Text>
              <Pressable
                onPress={() =>
                  setMedMessages([
                    { id: 'welcome', role: 'assistant', text: 'Agnes Medical Assistant ready. Tap a symptom or ask below.' },
                  ])
                }
                style={styles.medCircleIconBtn}
              >
                <Ionicons name="ellipsis-horizontal" size={18} color="#E2E8F0" />
              </Pressable>
            </View>

            <Text style={styles.medListeningText}>
              {medBusy ? 'Analyzing symptoms…' : 'Ready to help…'}
            </Text>

            {/* Centerpiece Glowing Orange Orb */}
            <View style={styles.medOrbStage}>
              <Animated.View style={[styles.medOrbOuterHalo, { transform: [{ scale: orbPulse }] }]} />
              <View style={styles.medOrbInnerHalo} />
              <View style={styles.medOrbCore}>
                <View style={styles.medOrbHighlight} />
              </View>
            </View>

            <Text style={styles.medPromptHeading}>What’s the emergency today?</Text>

            {/* Compact Quick Symptom Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.medPillsRow}
            >
              {[
                { label: 'Fainting', query: 'Unconscious / fainting' },
                { label: 'Bleeding', query: 'Heavy bleeding' },
                { label: 'Breathing', query: 'Panic / breathing issue' },
                { label: 'Fracture', query: 'Fracture / fall injury' },
                { label: 'Burn / Heat', query: 'Heatstroke / burn' },
              ].map((chip) => (
                <Pressable
                  key={chip.label}
                  disabled={medBusy}
                  onPress={() => void askMedical(chip.query)}
                  style={styles.medPill}
                >
                  <Text style={styles.medPillText}>{chip.label}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {/* AI Responses */}
            {medMessages.slice(1).map((m) =>
              m.role === 'user' ? (
                <View key={m.id} style={styles.medUserBubble}>
                  <Text style={styles.medUserBubbleText}>{m.text}</Text>
                </View>
              ) : m.advice ? (
                <View key={m.id} style={styles.medBotCard}>
                  <View style={styles.cardTopRow}>
                    <View style={styles.medUrgencyPill}>
                      <Text style={styles.medUrgencyText}>{m.advice.urgency}</Text>
                    </View>
                    {m.advice.responseMs != null ? (
                      <Text style={styles.medMetaText}>{m.advice.responseMs} ms</Text>
                    ) : null}
                  </View>
                  <Text style={styles.medBotSummary}>{m.advice.summary}</Text>
                  {Array.isArray(m.advice.steps) &&
                    m.advice.steps.map((s: string, idx: number) => (
                      <View key={idx} style={styles.medStepRow}>
                        <View style={styles.medStepNum}>
                          <Text style={styles.medStepNumText}>{idx + 1}</Text>
                        </View>
                        <Text style={styles.medStepText}>{s}</Text>
                      </View>
                    ))}
                  {m.advice.disclaimer ? (
                    <Text style={styles.medDisclaimer}>{m.advice.disclaimer}</Text>
                  ) : null}
                </View>
              ) : (
                <Text key={m.id} style={styles.errorBanner}>{m.text}</Text>
              ),
            )}

            {/* Input Pill */}
            <View style={styles.medInputDock}>
              <TextInput
                value={medInput}
                onChangeText={setMedInput}
                placeholder="Type symptom or injury…"
                placeholderTextColor="#64748B"
                style={styles.medDockInput}
              />
              <Pressable
                disabled={medBusy || !medInput.trim()}
                onPress={() => void askMedical(medInput)}
                style={[styles.medSendCircle, (!medInput.trim() || medBusy) && { opacity: 0.45 }]}
              >
                <Ionicons name="arrow-up" size={16} color="#FFFFFF" />
              </Pressable>
            </View>

            {/* Bottom Action Bar: Chat | Close */}
            <View style={styles.medBottomActionRow}>
              <Pressable
                onPress={() => void askMedical('General emergency check')}
                style={styles.medCircleIconBtn}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={18} color="#E2E8F0" />
              </Pressable>
              <Pressable
                onPress={() =>
                  setMedMessages([
                    { id: 'welcome', role: 'assistant', text: 'Agnes Medical Assistant ready. Tap a symptom or ask below.' },
                  ])
                }
                style={styles.medCircleIconBtn}
              >
                <Ionicons name="close" size={18} color="#E2E8F0" />
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Live SOS Alert Pop-up */}
      <Modal visible={Boolean(popupAssignment)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.popupEyebrow}>LIVE SOS DISPATCHED TO YOU</Text>
            <Text style={styles.modalTitle}>
              {popupAssignment?.emergency?.user_name || 'Student'} · {popupAssignment?.emergency_id}
            </Text>
            <Text style={styles.locationText}>{popupAssignment?.emergency?.location_name || 'Campus'}</Text>
            <View style={styles.actionRow}>
              <Pressable
                style={styles.agnesBtn}
                onPress={() => popupAssignment && openRescuePlanTab(popupAssignment.emergency_id)}
              >
                <Text style={styles.agnesBtnText}>Open Agnes Rescue Plan</Text>
              </Pressable>
              <Pressable
                style={styles.resolveBtn}
                onPress={() => popupAssignment && void handleResolveSos(popupAssignment.emergency_id)}
              >
                <Text style={styles.resolveBtnText}>Mark Resolved</Text>
              </Pressable>
            </View>
            <Pressable onPress={() => setPopupAssignment(null)} style={{ alignSelf: 'center', marginTop: 6 }}>
              <Text style={styles.dismissText}>Close Pop-up</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FAF7F2' },
  header: {
    backgroundColor: DARK,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerEyebrow: { color: ORANGE, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  headerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  headerSub: { color: '#9CA3AF', fontSize: 12 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  logoutText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  gpsBar: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E5DDD3',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  gpsTitle: { fontSize: 14, fontWeight: '700', color: '#1F1B16' },
  gpsSub: { fontSize: 11, color: '#6E6359' },
  tabBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FAF7F2',
    borderBottomWidth: 1,
    borderBottomColor: '#E5DDD3',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6C8B8',
  },
  tabBtnActive: { backgroundColor: ORANGE, borderColor: ORANGE },
  tabText: { fontSize: 12, fontWeight: '700', color: '#1F1B16' },
  tabTextActive: { color: '#FFFFFF' },
  scrollContent: { padding: 16, gap: 14, paddingBottom: 40 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#1F1B16' },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    color: '#991B1B',
    padding: 12,
    borderRadius: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  centerBox: { paddingVertical: 40, alignItems: 'center', gap: 10 },
  mutedText: { fontSize: 13, color: '#6E6359' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    gap: 8,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#1F1B16' },
  emptySub: { fontSize: 13, color: '#6E6359', textAlign: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5DDD3',
    gap: 8,
  },
  cardActive: { borderColor: '#DC2626', borderWidth: 1.5 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sosIdText: { fontSize: 11, fontWeight: '700', color: ORANGE },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusOpen: { backgroundColor: '#FEE2E2' },
  statusClosed: { backgroundColor: '#D1FAE5' },
  statusBadgeText: { fontSize: 11, fontWeight: '700', color: '#1F1B16' },
  studentName: { fontSize: 16, fontWeight: '700', color: '#1F1B16' },
  locationText: { fontSize: 13, color: '#4A3F35' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  infoPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: '#FAF5EE' },
  infoPillText: { fontSize: 11, fontWeight: '700', color: '#4A3F35' },
  triageBox: { backgroundColor: DARK, borderRadius: 12, padding: 10, gap: 4 },
  triageTitle: { color: ORANGE, fontSize: 10, fontWeight: '800' },
  triageBody: { color: '#F3F4F6', fontSize: 12 },
  quickStepsBox: { backgroundColor: '#FAF7F2', borderRadius: 12, padding: 10, gap: 4 },
  quickStepsTitle: { fontSize: 12, fontWeight: '700', color: '#1F1B16' },
  actionStack: { gap: 8, marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: 8 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F5EDE2',
    paddingVertical: 10,
    borderRadius: 12,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '700', color: '#1F1B16' },
  agnesBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: ORANGE,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  agnesBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  stepBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAF5EE',
    borderWidth: 1,
    borderColor: '#D6C8B8',
    paddingVertical: 10,
    borderRadius: 12,
  },
  rejectBtn: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  stepBtnText: { fontSize: 13, fontWeight: '700', color: '#1F1B16' },
  resolveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#059669',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  resolveBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,13,18,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    borderWidth: 2,
    borderColor: '#DC2626',
    gap: 12,
  },
  popupEyebrow: { fontSize: 11, fontWeight: '800', color: '#DC2626', letterSpacing: 0.8 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#1F1B16' },
  dismissText: { fontSize: 13, fontWeight: '600', color: '#6E6359' },
  planCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5DDD3',
    gap: 8,
  },
  planCardLabel: { fontSize: 11, fontWeight: '800', color: '#6E6359', letterSpacing: 0.6 },
  planBigValue: { fontSize: 18, fontWeight: '800', color: '#1F1B16' },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricTile: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  metricLabel: { fontSize: 11, fontWeight: '700', color: '#6E6359' },
  metricValue: { fontSize: 17, fontWeight: '800', color: '#1F1B16', marginTop: 2 },
  waypointText: { fontSize: 13, color: '#1F1B16', lineHeight: 19 },
  noteInput: {
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 12,
    padding: 10,
    fontSize: 13,
    color: '#1F1B16',
    backgroundColor: '#FCF9F5',
  },
  noteSaved: { fontSize: 12, fontWeight: '700', color: '#059669' },
  medShell: {
    backgroundColor: '#07090E',
    borderRadius: 28,
    padding: 18,
    gap: 14,
    borderWidth: 1,
    borderColor: '#1B2230',
  },
  medTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  medCircleIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#111622',
    borderWidth: 1,
    borderColor: '#232C3F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  medTopTitle: { fontSize: 15, fontWeight: '700', color: '#F8FAFC' },
  medListeningText: { fontSize: 12, color: '#94A3B8', textAlign: 'center', marginTop: 2 },
  medOrbStage: {
    height: 190,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medOrbOuterHalo: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(255, 105, 46, 0.16)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 105, 46, 0.45)',
  },
  medOrbInnerHalo: {
    position: 'absolute',
    width: 148,
    height: 148,
    borderRadius: 74,
    backgroundColor: 'rgba(255, 105, 46, 0.28)',
  },
  medOrbCore: {
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: ORANGE,
    shadowColor: ORANGE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 24,
    overflow: 'hidden',
  },
  medOrbHighlight: {
    position: 'absolute',
    top: 14,
    left: 18,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 224, 194, 0.55)',
  },
  medPromptHeading: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
    textAlign: 'center',
  },
  medBottomActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 4,
  },
  medMicOrbBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255, 105, 46, 0.35)',
    shadowColor: ORANGE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 14,
  },
  medPillsRow: { gap: 8, paddingTop: 2 },
  medPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#182030',
    borderWidth: 1,
    borderColor: '#2B364B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  medPillText: { fontSize: 12, fontWeight: '700', color: '#F8FAFC' },
  medChatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  medChatTitle: { fontSize: 14, fontWeight: '800', color: '#F8FAFC' },
  medChatSub: { fontSize: 11, color: '#94A3B8' },
  medUserBubble: {
    alignSelf: 'flex-end',
    backgroundColor: ORANGE,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderBottomRightRadius: 4,
    maxWidth: '85%',
  },
  medUserBubbleText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  medBotCard: {
    backgroundColor: '#131926',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#253045',
    gap: 8,
  },
  medUrgencyPill: {
    backgroundColor: 'rgba(255, 105, 46, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 105, 46, 0.4)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: '80%',
  },
  medUrgencyText: { fontSize: 10, fontWeight: '800', color: '#FB923C' },
  medMetaText: { fontSize: 11, color: '#94A3B8' },
  medBotSummary: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  medStepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  medStepNum: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 105, 46, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  medStepNumText: { fontSize: 11, fontWeight: '800', color: ORANGE },
  medStepText: { flex: 1, fontSize: 13, color: '#E2E8F0', lineHeight: 19 },
  medDisclaimer: { fontSize: 11, color: '#FDBA74', marginTop: 4 },
  medBusyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  medInputDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#131926',
    borderWidth: 1,
    borderColor: '#2B364B',
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  medDockInput: {
    flex: 1,
    fontSize: 13,
    color: '#FFFFFF',
    paddingVertical: 6,
  },
  medSendCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

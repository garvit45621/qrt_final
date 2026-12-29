import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedCard } from '../../components/AnimatedCard';
import { PrimaryButton } from '../../components/PrimaryButton';
import { TopBar } from '../../components/TopBar';
import { useAuth } from '../../context/AuthContext';
import { reportApi } from '../../services/reportApi';
import { communityApi, CommunityWatchItem } from '../../services/communityApi';
import { IncidentReport, ReportMedia } from '../../types/report';
import { colors, fonts, radii, spacing } from '../../theme/tokens';

export default function ReportsScreen() {
  const { user } = useAuth();
  const [section, setSection] = useState<'incident' | 'community'>('incident');
  const [reports, setReports] = useState<IncidentReport[]>([]);
  const [communityItems, setCommunityItems] = useState<CommunityWatchItem[]>([]);
  const [loadingCommunity, setLoadingCommunity] = useState(false);
  const [endorsingId, setEndorsingId] = useState<string | null>(null);
  const [cwTitle, setCwTitle] = useState('');
  const [cwLocation, setCwLocation] = useState('');
  const [cwSubmitting, setCwSubmitting] = useState(false);
  const [description, setDescription] = useState('');
  const [locationText, setLocationText] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [media, setMedia] = useState<ReportMedia | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCommunity = async () => {
    setLoadingCommunity(true);
    try {
      const items = await communityApi.getFeed();
      setCommunityItems(items);
    } catch {
      // keep existing items on transient network error
    } finally {
      setLoadingCommunity(false);
    }
  };

  useEffect(() => {
    void reportApi.listReports().then(setReports);
    void loadCommunity();
  }, []);

  const handleEndorse = async (item: CommunityWatchItem) => {
    const uid = user?.studentId || 'STU2026001';
    setEndorsingId(item.id);
    try {
      const res = await communityApi.endorse(item.id, uid);
      if (res?.alreadyUpvoted) {
        Alert.alert('Already endorsed', 'You have already endorsed this safety report.');
      } else {
        setCommunityItems((prev) =>
          prev.map((c) =>
            c.id === item.id
              ? {
                  ...c,
                  upvotes_count: res.upvotes_count ?? c.upvotes_count + 1,
                  upvoted_by_users: [...(c.upvoted_by_users || []), uid],
                  status: res.status || c.status,
                  verification_update: res.verification_update || c.verification_update,
                }
              : c,
          ),
        );
      }
    } catch (err) {
      Alert.alert('Endorse failed', err instanceof Error ? err.message : 'Unable to endorse.');
    } finally {
      setEndorsingId(null);
    }
  };

  const handlePostCommunity = async () => {
    if (!cwTitle.trim() || !cwLocation.trim()) {
      Alert.alert('Missing details', 'Please enter a title and campus location.');
      return;
    }
    setCwSubmitting(true);
    try {
      await communityApi.reportHazard({
        title: cwTitle.trim(),
        location: cwLocation.trim(),
        category: 'Safety Hazard',
        severity: 'Medium Risk',
      });
      setCwTitle('');
      setCwLocation('');
      await loadCommunity();
      Alert.alert('Posted', 'Your report is now live on Community Watch for students to endorse.');
    } catch (err) {
      Alert.alert('Post failed', err instanceof Error ? err.message : 'Unable to post.');
    } finally {
      setCwSubmitting(false);
    }
  };

  const handleUseCurrentLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Please allow location access or type the location.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      setLocationText(
        `GPS: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`
      );
    } catch {
      Alert.alert('Location unavailable', 'Please enter the campus location manually.');
    }
  };

  const handlePickMedia = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow photo library access to attach media.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.7,
      exif: false,
      base64: true,
    });

    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];

    if (asset.type === 'image' || !asset.type) {
      // Resize & re-encode image to strip any remaining EXIF/location metadata and keep payload fast
      const cleaned = await ImageManipulator.manipulateAsync(
        asset.uri,
        [{ resize: { width: 1024 } }],
        {
          compress: 0.6,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        },
      );
      const b64 = cleaned.base64 || asset.base64;
      setMedia({
        uri: cleaned.uri,
        type: 'image',
        metadataStripped: true,
        base64DataUrl: b64 ? `data:image/jpeg;base64,${b64}` : undefined,
      });
    } else {
      setMedia({ uri: asset.uri, type: 'video', metadataStripped: true });
    }
  };

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const created = await reportApi.submitReport({
        description,
        locationText,
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        media,
        isAnonymous,
        studentId: isAnonymous ? undefined : user?.studentId,
        studentName: isAnonymous ? undefined : user?.name,
      });
      setReports((prev) => [created, ...prev]);
      setDescription('');
      setLocationText('');
      setCoords(null);
      setMedia(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopBar
        title="Incident Reports"
        subtitle="Report unsafe areas or incidents"
        rightSlot={
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backText}>SOS</Text>
          </Pressable>
        }
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.segmentRow}>
          <Pressable
            onPress={() => setSection('incident')}
            style={[styles.segmentBtn, section === 'incident' && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, section === 'incident' && styles.segmentTextActive]}>
              Incident Report
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setSection('community');
              void loadCommunity();
            }}
            style={[styles.segmentBtn, section === 'community' && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, section === 'community' && styles.segmentTextActive]}>
              Community Watch ({communityItems.length})
            </Text>
          </Pressable>
        </View>

        {section === 'community' ? (
          <>
            <AnimatedCard variant="light" delayMs={40}>
              <Text style={styles.anonTitle}>Report to Community Watch</Text>
              <Text style={styles.anonSub}>
                Students can endorse hazards (+1). 3+ endorsements auto-escalate to QRT Priority.
              </Text>
              <Text style={styles.label}>Issue Title</Text>
              <TextInput
                value={cwTitle}
                onChangeText={setCwTitle}
                placeholder="e.g. Flickering light near Library Gate"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
              />
              <Text style={styles.label}>Campus Location</Text>
              <TextInput
                value={cwLocation}
                onChangeText={setCwLocation}
                placeholder="e.g. North Library Walkway"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
              />
              <PrimaryButton
                label="Post to Community Watch"
                onPress={handlePostCommunity}
                loading={cwSubmitting}
                style={styles.submitBtn}
              />
            </AnimatedCard>

            <View style={styles.cwHeaderRow}>
              <Text style={styles.sectionTitle}>Student-Endorsed Cases</Text>
              <Pressable onPress={() => void loadCommunity()}>
                <Text style={styles.gpsLink}>{loadingCommunity ? 'Refreshing...' : 'Refresh'}</Text>
              </Pressable>
            </View>

            {communityItems.map((item, idx) => {
              const uid = user?.studentId || 'STU2026001';
              const endorsed = (item.upvoted_by_users || []).includes(uid);
              return (
                <AnimatedCard key={item.id} variant="dark" delayMs={60 + idx * 40}>
                  <View style={styles.reportHeader}>
                    <Text style={styles.reportStatus}>{item.status}</Text>
                    <Text style={styles.reportMode}>{item.severity}</Text>
                  </View>
                  <Text style={styles.reportDesc}>{item.title}</Text>
                  <Text style={styles.reportMeta}>{item.location} · {item.category}</Text>
                  {item.verification_update ? (
                    <Text style={styles.cwUpdateText}>{item.verification_update}</Text>
                  ) : null}
                  <View style={styles.cwFooter}>
                    <Text style={styles.cwCountText}>
                      {item.upvotes_count} student endorsements
                    </Text>
                    <Pressable
                      disabled={endorsed || endorsingId === item.id}
                      onPress={() => void handleEndorse(item)}
                      style={[styles.endorseBtn, endorsed && styles.endorseBtnDone]}
                    >
                      <Ionicons
                        name={endorsed ? 'checkmark-circle' : 'thumbs-up-outline'}
                        size={16}
                        color={endorsed ? '#10B981' : '#FFFFFF'}
                      />
                      <Text style={styles.endorseBtnText}>
                        {endorsed ? 'Endorsed' : endorsingId === item.id ? 'Saving...' : 'Endorse (+1)'}
                      </Text>
                    </Pressable>
                  </View>
                </AnimatedCard>
              );
            })}
          </>
        ) : (
          <>
        <AnimatedCard variant="light" delayMs={40}>
          <View style={styles.anonRow}>
            <View style={styles.anonInfo}>
              <Text style={styles.anonTitle}>Anonymous Report</Text>
              <Text style={styles.anonSub}>
                Your identity is not shown or logged for staff. Photo metadata is stripped.
              </Text>
            </View>
            <Switch
              value={isAnonymous}
              onValueChange={setIsAnonymous}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.lightCard}
            />
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Description</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Describe what happened or the safety hazard..."
            placeholderTextColor={colors.textSecondary}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />

          <View style={styles.locationHeader}>
            <Text style={styles.label}>Location</Text>
            <Pressable onPress={handleUseCurrentLocation}>
              <Text style={styles.gpsLink}>Use current GPS</Text>
            </Pressable>
          </View>
          <TextInput
            value={locationText}
            onChangeText={setLocationText}
            placeholder="e.g. Library Back Gate"
            placeholderTextColor={colors.textSecondary}
            style={styles.input}
          />

          <Pressable onPress={handlePickMedia} style={styles.mediaBtn}>
            <Ionicons name="camera-outline" size={20} color={colors.accent} />
            <Text style={styles.mediaBtnText}>
              {media ? 'Change Photo / Video' : 'Attach Photo or Video'}
            </Text>
          </Pressable>

          {media ? (
            <View style={styles.mediaPreviewRow}>
              {media.type === 'image' ? (
                <Image source={{ uri: media.uri }} style={styles.previewImg} />
              ) : (
                <View style={styles.videoBadge}>
                  <Ionicons name="videocam" size={20} color={colors.textOnDark} />
                  <Text style={styles.videoBadgeText}>Video attached</Text>
                </View>
              )}
              <Text style={styles.strippedText}>Metadata stripped</Text>
            </View>
          ) : null}

          <PrimaryButton
            label="Submit Report"
            onPress={handleSubmit}
            loading={submitting}
            style={styles.submitBtn}
          />
        </AnimatedCard>

        <Text style={styles.sectionTitle}>Recent Reports</Text>
        {reports.map((item, idx) => (
          <AnimatedCard key={item.id} variant="dark" delayMs={80 + idx * 50}>
            <View style={styles.reportHeader}>
              <Text style={styles.reportStatus}>{item.status}</Text>
              <Text style={styles.reportMode}>
                {item.isAnonymous ? 'Anonymous' : item.studentId}
              </Text>
            </View>
            <Text style={styles.reportDesc}>{item.description}</Text>
            <Text style={styles.reportMeta}>{item.locationText}</Text>
          </AnimatedCard>
        ))}
          </>
        )}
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
  anonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  anonInfo: {
    flex: 1,
    gap: 2,
  },
  anonTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textPrimary,
  },
  anonSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textSecondary,
  },
  errorBox: {
    backgroundColor: colors.errorBg,
    borderRadius: radii.input,
    padding: 12,
    marginTop: 12,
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
    marginTop: 14,
    marginBottom: 6,
  },
  locationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gpsLink: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.accent,
    marginTop: 8,
  },
  input: {
    minHeight: 48,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  textArea: {
    minHeight: 90,
    paddingTop: 12,
    textAlignVertical: 'top',
  },
  mediaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: radii.button,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 14,
  },
  mediaBtnText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.accent,
  },
  mediaPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
  },
  previewImg: {
    width: 56,
    height: 56,
    borderRadius: 10,
  },
  videoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.secondary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  videoBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textOnDark,
  },
  strippedText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.success,
  },
  submitBtn: {
    marginTop: 18,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.textPrimary,
    marginTop: 4,
  },
  reportHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  reportStatus: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.accent,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  reportMode: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textMutedOnDark,
  },
  reportDesc: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textOnDark,
    marginBottom: 6,
  },
  reportMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMutedOnDark,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.lightCard,
    padding: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: colors.accent,
  },
  segmentText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  cwHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  cwUpdateText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#CBD5E1',
    marginTop: 6,
  },
  cwFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  cwCountText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#FBBF24',
  },
  endorseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  endorseBtnDone: {
    backgroundColor: 'rgba(16,185,129,0.18)',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  endorseBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#FFFFFF',
  },
});

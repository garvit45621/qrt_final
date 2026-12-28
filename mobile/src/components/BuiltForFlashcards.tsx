import React, { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

const ACCENT = '#FF692E';
const DARK = '#0A0D12';
const CARD_WIDTH = Dimensions.get('window').width - 52;

interface FlashcardItem {
  id: string;
  tag: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  backTitle: string;
  backDetail: string;
  gradient: [string, string, string];
  ctaLabel: string;
}

const FLASHCARDS: FlashcardItem[] = [
  {
    id: 'sos',
    tag: 'SOS',
    icon: 'flash',
    title: 'One-tap & 3-shake emergency alerts with live location',
    backTitle: '3-Second Smart Countdown',
    backDetail:
      'Tap SOS or shake your phone 3 times. Cancel anytime within 3 seconds, or let it auto-dispatch your GPS + alert to your Trusted Circle.',
    gradient: ['#2D211B', '#1C1715', '#0E1214'],
    ctaLabel: 'Set up SOS  →',
  },
  {
    id: 'voice',
    tag: 'VOICE',
    icon: 'mic',
    title: 'Hands-free SOS listening for "Help" & "Bachao"',
    backTitle: 'Always-On Voice Trigger',
    backDetail:
      'Even if your hands are full, saying "Help" or "Bachao" triggers haptic confirmation and immediately starts the SOS countdown.',
    gradient: ['#2B1F1B', '#1A1615', '#0E1214'],
    ctaLabel: 'Enable Voice  →',
  },
  {
    id: 'live',
    tag: 'LIVE MAP',
    icon: 'navigate',
    title: 'Real-time BMSIT campus safety map & safe zones',
    backTitle: 'BMSIT&M Verified Posts',
    backDetail:
      'View 24/7 campus security booths, dim-lit pathway cautions, and live GPS tracking centered on BMSIT Avalahalli campus.',
    gradient: ['#29201C', '#1A1716', '#0E1214'],
    ctaLabel: 'Explore Map  →',
  },
  {
    id: 'sms',
    tag: 'OFFLINE',
    icon: 'chatbubble-ellipses',
    title: 'Zero-internet emergency alerts via native SMS',
    backTitle: 'Works Without Data',
    backDetail:
      'If campus Wi-Fi or mobile data drops, Suraksha automatically falls back to native SMS with your last known GPS link.',
    gradient: ['#26201D', '#181615', '#0E1214'],
    ctaLabel: 'Get started  →',
  },
];

function Flashcard({
  item,
  onAction,
}: {
  item: FlashcardItem;
  onAction: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const spin = useSharedValue(0);

  const handleFlip = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !flipped;
    setFlipped(next);
    spin.value = withSpring(next ? 1 : 0, { damping: 18, stiffness: 180 });
  };

  const frontStyle = useAnimatedStyle(() => {
    const rotateY = interpolate(spin.value, [0, 1], [0, 180]);
    return {
      transform: [{ perspective: 1000 }, { rotateY: `${rotateY}deg` }],
      backfaceVisibility: 'hidden',
    };
  });

  const backStyle = useAnimatedStyle(() => {
    const rotateY = interpolate(spin.value, [0, 1], [180, 360]);
    return {
      transform: [{ perspective: 1000 }, { rotateY: `${rotateY}deg` }],
      backfaceVisibility: 'hidden',
    };
  });

  return (
    <Pressable onPress={handleFlip} style={styles.cardOuter}>
      {/* Front Face */}
      <Animated.View style={[styles.cardFace, frontStyle]}>
        <LinearGradient colors={item.gradient} style={StyleSheet.absoluteFill} />
        <View style={styles.cardTopRow}>
          <Text style={styles.tagText}>{item.tag}</Text>
          <View style={styles.flipHintPill}>
            <Ionicons name="sync-outline" size={13} color="#FF7A42" />
            <Text style={styles.flipHintText}>Tap to flip</Text>
          </View>
        </View>

        <Text style={styles.cardHeadline}>{item.title}</Text>

        <View style={styles.iconCenter}>
          <View style={styles.iconCircle}>
            <Ionicons name={item.icon} size={28} color="#FFFFFF" />
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [styles.ctaBtn, pressed && { transform: [{ scale: 0.97 }] }]}
          onPress={onAction}
        >
          <Text style={styles.ctaText}>{item.ctaLabel}</Text>
        </Pressable>
      </Animated.View>

      {/* Back Face */}
      <Animated.View style={[styles.cardFace, styles.cardBackFace, backStyle]}>
        <LinearGradient colors={['#241B17', '#171413', DARK]} style={StyleSheet.absoluteFill} />
        <View style={styles.cardTopRow}>
          <View style={styles.backBadge}>
            <Ionicons name={item.icon} size={14} color="#FF7A42" />
            <Text style={styles.backBadgeText}>{item.tag} DETAILS</Text>
          </View>
          <View style={styles.flipHintPill}>
            <Ionicons name="sync-outline" size={13} color="#9E9E9E" />
            <Text style={[styles.flipHintText, { color: '#9E9E9E' }]}>Flip back</Text>
          </View>
        </View>

        <View style={styles.backBody}>
          <Text style={styles.backTitle}>{item.backTitle}</Text>
          <Text style={styles.backDetail}>{item.backDetail}</Text>
        </View>

        <Pressable
          style={({ pressed }) => [styles.ctaBtn, pressed && { transform: [{ scale: 0.97 }] }]}
          onPress={onAction}
        >
          <Text style={styles.ctaText}>{item.ctaLabel}</Text>
        </Pressable>
      </Animated.View>
    </Pressable>
  );
}

export function BuiltForFlashcards({ onAction }: { onAction: () => void }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % FLASHCARDS.length;
        scrollRef.current?.scrollTo({
          x: next * (CARD_WIDTH + 14),
          animated: true,
        });
        return next;
      });
    }, 2200);
    return () => clearInterval(timer);
  }, [isPaused]);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / (CARD_WIDTH + 14));
    if (idx !== activeIndex && idx >= 0 && idx < FLASHCARDS.length) {
      setActiveIndex(idx);
    }
  };

  return (
    <View style={styles.wrapper}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_WIDTH + 14}
        decelerationRate="fast"
        contentContainerStyle={styles.scrollRow}
        onScroll={handleScroll}
        onScrollBeginDrag={() => setIsPaused(true)}
        onScrollEndDrag={() => setTimeout(() => setIsPaused(false), 4000)}
        scrollEventThrottle={16}
      >
        {FLASHCARDS.map((item) => (
          <Flashcard key={item.id} item={item} onAction={onAction} />
        ))}
      </ScrollView>

      {/* Pagination Dots */}
      <View style={styles.dotsRow}>
        {FLASHCARDS.map((item, idx) => (
          <View
            key={item.id}
            style={[styles.dot, idx === activeIndex && styles.dotActive]}
          />
        ))}
        <Text style={styles.counterText}>
          {activeIndex + 1} / {FLASHCARDS.length}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: -18,
  },
  scrollRow: {
    paddingHorizontal: 26,
    gap: 14,
  },
  cardOuter: {
    width: CARD_WIDTH,
    height: 330,
  },
  cardFace: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 26,
    padding: 22,
    overflow: 'hidden',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
  },
  cardBackFace: {
    borderColor: '#F3682C',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tagText: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 30,
    color: '#FFFFFF',
  },
  flipHintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  flipHintText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    color: '#FF7A42',
  },
  cardHeadline: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 21,
    lineHeight: 26,
    color: '#FFFFFF',
  },
  iconCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(14, 18, 20, 0.5)',
    borderWidth: 1,
    borderColor: 'rgba(243, 104, 44, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(243, 104, 44, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  backBadgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    letterSpacing: 0.7,
    color: '#FF7A42',
  },
  backBody: {
    gap: 10,
  },
  backTitle: {
    fontFamily: 'LilitaOne_400Regular',
    fontSize: 24,
    color: '#FFFFFF',
  },
  backDetail: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 22,
    color: '#CFE0E4',
  },
  ctaBtn: {
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  ctaText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15.5,
    color: '#FFFFFF',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#3A4245',
  },
  dotActive: {
    width: 22,
    backgroundColor: '#F3682C',
  },
  counterText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: '#8E8E93',
    marginLeft: 6,
  },
});

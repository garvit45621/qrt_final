import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

const ACCENT = '#FF692E';
const ACCENT_ACTIVE = '#FF692E';
const DARK_GLASS = 'rgba(10, 13, 18, 0.94)';

const VISIBLE_TABS: Record<
  string,
  { label: string; activeIcon: keyof typeof Ionicons.glyphMap; inactiveIcon: keyof typeof Ionicons.glyphMap }
> = {
  index: { label: 'Home', activeIcon: 'home', inactiveIcon: 'home-outline' },
  reports: { label: 'Reports', activeIcon: 'document-text', inactiveIcon: 'document-text-outline' },
  sos: { label: 'SOS', activeIcon: 'shield-checkmark', inactiveIcon: 'shield-checkmark' },
  map: { label: 'Map', activeIcon: 'map', inactiveIcon: 'map-outline' },
  contacts: { label: 'Contacts', activeIcon: 'people', inactiveIcon: 'people-outline' },
};

type CustomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

function FloatingSlidingTabBar({ state }: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const [barWidth, setBarWidth] = useState(0);

  const visibleRoutes = state.routes.filter((r) => r.name in VISIBLE_TABS);
  const currentRouteName = state.routes[state.index]?.name ?? 'index';
  const activeIdx = Math.max(
    0,
    visibleRoutes.findIndex((r) => r.name === currentRouteName)
  );

  const innerPadding = 8;
  const tabCount = visibleRoutes.length || 5;
  const tabWidth = barWidth > 0 ? (barWidth - innerPadding * 2) / tabCount : 0;

  const translateX = useSharedValue(0);

  useEffect(() => {
    if (tabWidth <= 0) return;
    const target = activeIdx * tabWidth;
    if (reduceMotion) {
      translateX.value = target;
    } else {
      translateX.value = withSpring(target, { damping: 18, stiffness: 210 });
    }
  }, [activeIdx, reduceMotion, tabWidth, translateX]);

  const sliderStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handleLayout = (e: LayoutChangeEvent) => {
    setBarWidth(e.nativeEvent.layout.width);
  };

  return (
    <View
      style={[
        styles.barOuter,
        { bottom: Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 12) },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.barPill} onLayout={handleLayout}>
        {/* Sliding Active Indicator */}
        {tabWidth > 0 && currentRouteName !== 'sos' ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.slidingPill,
              { width: tabWidth - 6, left: innerPadding + 3 },
              sliderStyle,
            ]}
          />
        ) : null}

        {visibleRoutes.map((route) => {
          const meta = VISIBLE_TABS[route.name];
          const isFocused = currentRouteName === route.name;

          if (route.name === 'sos') {
            return (
              <Pressable
                key={route.key}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  router.navigate('/(app)');
                }}
                style={({ pressed }) => [
                  styles.tabSlot,
                  pressed && { transform: [{ scale: 0.93 }] },
                ]}
                accessibilityLabel="SOS"
              >
                <View style={styles.sosHalo}>
                  <View style={styles.sosCenterBtn}>
                    <Ionicons name="shield-checkmark" size={22} color="#FFFFFF" />
                  </View>
                </View>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={route.key}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                if (!isFocused) {
                  const target = route.name === 'index' ? '/(app)' : `/(app)/${route.name}`;
                  router.navigate(target as any);
                }
              }}
              style={({ pressed }) => [
                styles.tabSlot,
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <Ionicons
                name={isFocused ? meta.activeIcon : meta.inactiveIcon}
                size={20}
                color={isFocused ? ACCENT_ACTIVE : '#8E9CA0'}
              />
              <Text style={[styles.tabLabel, isFocused && styles.tabLabelActive]}>
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function AppTabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingSlidingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="reports" options={{ title: 'Reports' }} />
      <Tabs.Screen name="sos" options={{ title: 'SOS' }} />
      <Tabs.Screen name="map" options={{ title: 'Map' }} />
      <Tabs.Screen name="contacts" options={{ title: 'Contacts' }} />
      <Tabs.Screen name="tips" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  barOuter: {
    position: 'absolute',
    left: 14,
    right: 14,
  },
  barPill: {
    height: 66,
    borderRadius: 999,
    backgroundColor: DARK_GLASS,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.34,
    shadowRadius: 26,
    elevation: 16,
  },
  slidingPill: {
    position: 'absolute',
    top: 8,
    bottom: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(243, 104, 44, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(243, 104, 44, 0.35)',
  },
  tabSlot: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10.5,
    color: '#8E9CA0',
  },
  tabLabelActive: {
    fontFamily: 'Inter_600SemiBold',
    color: ACCENT_ACTIVE,
  },
  sosHalo: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(243, 104, 44, 0.20)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  sosCenterBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: ACCENT_ACTIVE,
    shadowColor: ACCENT,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 8,
  },
});

import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, radius } from '../../../shared/theme/tokens';
import {
  formatDurationMinutes,
  type ActiveNavigationRoute,
  type RouteVehicleMode,
} from '../services/routeService';

interface ActiveRouteBannerProps {
  route: ActiveNavigationRoute;
  loading: boolean;
  onSwitchVehicle: (mode: RouteVehicleMode) => void;
  onSelectOption: (index: number) => void;
  onClear: () => void;
}

export function ActiveRouteBanner({
  route,
  loading,
  onSwitchVehicle,
  onSelectOption,
  onClear,
}: ActiveRouteBannerProps) {
  const isCar = route.vehicleMode === 'car';
  const currentOpt = route.options[route.selectedIndex];

  return (
    <View style={[styles.routeBanner, isCar && styles.routeBannerCar]}>
      <View style={styles.routeTopRow}>
        <View style={{ flex: 1 }}>
          <Text
            style={[styles.routeBannerTitle, isCar && { color: '#38BDF8' }]}
            numberOfLines={1}
          >
            {isCar ? '🚗' : '🏍️'} {route.distanceKm.toFixed(1)} km · ~
            {formatDurationMinutes(route.durationMin)}
            {currentOpt?.hasHighway
              ? ' · Có cao tốc'
              : !isCar
                ? ' · Tránh cao tốc'
                : ''}
          </Text>
          <Text style={styles.routeBannerSub} numberOfLines={1}>
            Tới {route.destinationName}
          </Text>
        </View>

        <Pressable style={styles.routeClearBtn} onPress={onClear}>
          <Text style={styles.routeClearText}>✕ Tắt</Text>
        </Pressable>
      </View>

      <View style={styles.routeControlsRow}>
        <View style={styles.routeModeToggle}>
          <Pressable
            style={[styles.routeModePill, !isCar && styles.routeModePillMoto]}
            onPress={() => onSwitchVehicle('motorcycle')}
            disabled={loading}
          >
            <Text style={styles.routeModeText}>🏍️ Xe máy</Text>
          </Pressable>
          <Pressable
            style={[styles.routeModePill, isCar && styles.routeModePillCar]}
            onPress={() => onSwitchVehicle('car')}
            disabled={loading}
          >
            <Text style={styles.routeModeText}>🚗 Ô tô</Text>
          </Pressable>
        </View>

        {route.options.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            {route.options.map((opt, idx) => {
              const active = idx === route.selectedIndex;
              return (
                <Pressable
                  key={opt.id}
                  style={[styles.routeAltPill, active && styles.routeAltPillActive]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    onSelectOption(idx);
                  }}
                >
                  <Text style={[styles.routeAltText, active && styles.routeAltTextActive]}>
                    {opt.label} · {opt.distanceKm}km ({formatDurationMinutes(opt.durationMin)})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  routeBanner: {
    marginTop: 10,
    gap: 8,
    backgroundColor: 'rgba(6, 32, 26, 0.95)',
    borderColor: colors.emerald,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  routeBannerCar: {
    backgroundColor: 'rgba(8, 28, 44, 0.95)',
    borderColor: '#38BDF8',
  },
  routeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  routeBannerTitle: {
    color: '#34D399',
    fontSize: 13,
    fontWeight: '800',
  },
  routeBannerSub: {
    color: colors.textPrimary,
    fontSize: 11.5,
  },
  routeControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  routeModeToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: radius.pill,
    padding: 2,
    gap: 2,
  },
  routeModePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  routeModePillMoto: {
    backgroundColor: 'rgba(16, 185, 129, 0.32)',
  },
  routeModePillCar: {
    backgroundColor: 'rgba(56, 189, 248, 0.32)',
  },
  routeModeText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  routeAltPill: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  routeAltPillActive: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderColor: '#FFFFFF',
  },
  routeAltText: {
    color: colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '700',
  },
  routeAltTextActive: {
    color: colors.textPrimary,
  },
  routeClearBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  routeClearText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
});

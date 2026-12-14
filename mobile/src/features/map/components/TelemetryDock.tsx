import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../../shared/theme/tokens';
import type { PrivacyMode } from '../../../shared/types/lago';

interface TelemetryDockProps {
  speedKmh: number;
  isHighSpeed: boolean;
  privacyMode: PrivacyMode;
  privacyIcon: string;
  privacyTitle: string;
  realtimeConnected: boolean;
  bgTrackingEnabled: boolean;
  offlineBufferedCount: number;
  lastSyncedAt: number | null;
  batteryLevel: number | null;
  isCharging: boolean;
  incomingRequestCount: number;
  hasActiveTrip: boolean;
  onPressFriends: () => void;
  onPressTrip: () => void;
  onPressShutter: () => void;
  onPressRecap: () => void;
  onPressMore: () => void;
}

export function TelemetryDock({
  speedKmh,
  isHighSpeed,
  privacyMode,
  privacyIcon,
  privacyTitle,
  realtimeConnected,
  bgTrackingEnabled,
  offlineBufferedCount,
  lastSyncedAt,
  batteryLevel,
  isCharging,
  incomingRequestCount,
  hasActiveTrip,
  onPressFriends,
  onPressTrip,
  onPressShutter,
  onPressRecap,
  onPressMore,
}: TelemetryDockProps) {
  return (
    <>
      <View style={styles.selfTelemetryBar}>
        <View style={[styles.speedBox, isHighSpeed && styles.speedBoxHigh]}>
          <Text style={[styles.speedNumber, isHighSpeed && styles.speedNumberHigh]}>
            {privacyMode === 'live' ? speedKmh : '--'}
          </Text>
          <Text style={styles.speedUnit}>km/h</Text>
        </View>
        <View style={styles.selfMeta}>
          <Text style={styles.selfPrimaryText} numberOfLines={1}>
            {privacyIcon} {privacyTitle}
          </Text>
          <Text style={styles.selfSecondaryText} numberOfLines={1}>
            {isHighSpeed
              ? '🔥 Tốc độ cao (> 60 km/h)'
              : `${realtimeConnected ? '⚡ Realtime' : '⏳ Offline'}${
                  bgTrackingEnabled ? ' · 🛰️ Nền' : ''
                }${offlineBufferedCount > 0 ? ` · Đệm ${offlineBufferedCount}` : ''}${
                  lastSyncedAt
                    ? ` · ${new Date(lastSyncedAt).toTimeString().slice(0, 5)}`
                    : ''
                } · ${isCharging ? '⚡' : '🔋'}${batteryLevel ?? '--'}%`}
          </Text>
        </View>
      </View>

      <View style={styles.thumbDock}>
        <Pressable style={styles.dockBtn} onPress={onPressFriends}>
          <View>
            <Text style={styles.dockIcon}>👥</Text>
            {incomingRequestCount > 0 ? <View style={styles.badgeDot} /> : null}
          </View>
          <Text style={styles.dockLabel}>Bạn bè</Text>
        </Pressable>

        <Pressable style={styles.dockBtn} onPress={onPressTrip}>
          <View>
            <Text style={styles.dockIcon}>🏍️</Text>
            {hasActiveTrip ? <View style={styles.convoyDot} /> : null}
          </View>
          <Text style={[styles.dockLabel, hasActiveTrip && { color: colors.orange }]}>
            {hasActiveTrip ? 'Đang đoàn' : 'Lập đoàn'}
          </Text>
        </Pressable>

        <Pressable style={styles.shutterBtn} onPress={onPressShutter}>
          <View style={styles.shutterInner} />
        </Pressable>

        <Pressable style={styles.dockBtn} onPress={onPressRecap}>
          <Text style={styles.dockIcon}>🗺️</Text>
          <Text style={styles.dockLabel}>Recap</Text>
        </Pressable>

        <Pressable style={styles.dockBtn} onPress={onPressMore}>
          <Text style={styles.hamburgerIcon}>☰</Text>
          <Text style={styles.dockLabel}>Xem thêm</Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  selfTelemetryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(10, 14, 24, 0.9)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  speedBox: {
    minWidth: 84,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: 'rgba(34, 211, 238, 0.35)',
    borderWidth: 1,
  },
  speedBoxHigh: {
    backgroundColor: 'rgba(255, 46, 84, 0.24)',
    borderColor: colors.red,
  },
  speedNumber: {
    color: colors.cyan,
    fontSize: 24,
    fontWeight: '800',
  },
  speedNumberHigh: {
    color: colors.red,
  },
  speedUnit: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  selfMeta: {
    flex: 1,
    gap: 2,
  },
  selfPrimaryText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  selfSecondaryText: {
    color: colors.textSecondary,
    fontSize: 11.5,
  },
  thumbDock: {
    height: 74,
    backgroundColor: colors.bgDock,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  dockBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 54,
  },
  dockIcon: {
    fontSize: 19,
    color: '#FFFFFF',
  },
  hamburgerIcon: {
    fontSize: 21,
    color: '#FFFFFF',
    fontWeight: '700',
    lineHeight: 23,
  },
  badgeDot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.red,
  },
  convoyDot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.orange,
  },
  dockLabel: {
    color: colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '600',
  },
  shutterBtn: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateY: -10 }],
  },
  shutterInner: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
  },
});

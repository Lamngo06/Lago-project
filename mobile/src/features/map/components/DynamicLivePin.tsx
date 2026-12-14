import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatDurationMinutes } from '../../routing/services/routeService';
import { colors, radius, speedThresholds } from '../../../shared/theme/tokens';
import type { ActivityType, PrivacyMode } from '../../../shared/types/lago';

export interface DynamicLivePinProps {
  initials: string;
  accentColor: string;
  speedKmh: number | null;
  heading: number | null;
  activityType: ActivityType;
  batteryLevel: number | null;
  isCharging: boolean;
  privacyMode: PrivacyMode;
  signalLostMinutes?: number;
  isSelf?: boolean;
}

export function DynamicLivePin({
  initials,
  accentColor,
  speedKmh,
  heading,
  activityType,
  batteryLevel,
  isCharging,
  privacyMode,
  signalLostMinutes = 0,
  isSelf = false,
}: DynamicLivePinProps) {
  const isLost = signalLostMinutes >= 5 && privacyMode === 'live' && activityType !== 'sleeping';
  const speed = speedKmh ?? 0;
  const isMoving =
    privacyMode === 'live' && !isLost && speed >= speedThresholds.stillMaxKmh;
  const isHighSpeed =
    privacyMode === 'live' && !isLost && speed > speedThresholds.highSpeedAlertKmh;

  const ringColor = isHighSpeed
    ? colors.red
    : privacyMode === 'blurred'
      ? colors.purple
      : privacyMode === 'frozen'
        ? colors.iceBlue
        : privacyMode === 'sleeping'
          ? colors.textMuted
          : isMoving
            ? accentColor
            : 'rgba(255,255,255,0.55)';

  const badgeLabel = isLost
    ? `Mất sóng ${formatDurationMinutes(signalLostMinutes)}`
    : privacyMode === 'blurred'
      ? '~750m'
      : privacyMode === 'frozen'
        ? '🧊 Đóng băng'
        : privacyMode === 'sleeping'
          ? '💤 zZz'
          : isMoving
            ? `${Math.round(speed)} km/h`
            : isSelf
              ? 'Bạn'
              : 'Đang dừng';

  return (
    <View style={[styles.wrapper, isLost && styles.dimmed]} collapsable={false}>
      {/* Translucent purple zone indicator for Blurred privacy */}
      {privacyMode === 'blurred' ? <View style={styles.blurRing} /> : null}

      {/* Heading arrow when moving */}
      {isMoving && heading != null ? (
        <View
          style={[
            styles.headingOrbit,
            { transform: [{ rotate: `${Math.round(heading)}deg` }] },
          ]}
        >
          <View
            style={[
              styles.headingArrow,
              { borderBottomColor: isHighSpeed ? colors.red : accentColor },
            ]}
          />
        </View>
      ) : null}

      {/* Outer Ring + Avatar Circle */}
      <View
        style={[
          styles.avatarRing,
          { borderColor: ringColor },
          isHighSpeed && styles.avatarRingHighSpeed,
        ]}
      >
        <View style={[styles.avatarCore, { backgroundColor: accentColor }]}>
          <Text style={styles.initialsText}>{initials}</Text>
        </View>

        {/* Mini Battery Pill (Top-Right) */}
        {batteryLevel != null ? (
          <View style={styles.batteryBadge}>
            <Text
              style={[
                styles.batteryText,
                batteryLevel <= 20 && { color: colors.red },
              ]}
            >
              {isCharging ? '⚡' : ''}
              {batteryLevel}%
            </Text>
          </View>
        ) : null}
      </View>

      {/* Speed / Status Telemetry Pill below Avatar */}
      <View
        style={[
          styles.statusPill,
          isHighSpeed && styles.statusPillHighSpeed,
          privacyMode === 'blurred' && styles.statusPillBlurred,
        ]}
      >
        <Text style={styles.statusText} numberOfLines={1}>
          {badgeLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  dimmed: {
    opacity: 0.5,
  },
  blurRing: {
    position: 'absolute',
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: 'rgba(168, 85, 247, 0.18)',
    borderColor: 'rgba(168, 85, 247, 0.72)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  headingOrbit: {
    position: 'absolute',
    top: 2,
    width: 58,
    height: 58,
    alignItems: 'center',
  },
  headingArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    marginTop: -6,
  },
  avatarRing: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 3,
    backgroundColor: '#0A0F1C',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 8,
    elevation: 6,
  },
  avatarRingHighSpeed: {
    shadowColor: colors.red,
    shadowOpacity: 0.9,
    shadowRadius: 12,
  },
  avatarCore: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    color: colors.bgApp,
    fontSize: 13,
    fontWeight: '800',
  },
  batteryBadge: {
    position: 'absolute',
    top: -7,
    right: -14,
    backgroundColor: 'rgba(6, 9, 16, 0.94)',
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  batteryText: {
    color: colors.emerald,
    fontSize: 8.5,
    fontWeight: '800',
  },
  statusPill: {
    marginTop: 4,
    backgroundColor: 'rgba(10, 14, 24, 0.92)',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  statusPillHighSpeed: {
    backgroundColor: 'rgba(255, 46, 84, 0.92)',
    borderColor: '#FF8AA0',
  },
  statusPillBlurred: {
    backgroundColor: 'rgba(88, 28, 135, 0.92)',
    borderColor: colors.purple,
  },
  statusText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
});

import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, radius } from '../../../shared/theme/tokens';
import type {
  ActiveTripState,
  ConvoyAlert,
  TripMember,
  WaypointType,
} from '../../../shared/types/lago';

const QUICK_WAYPOINTS: Array<{ type: WaypointType; label: string }> = [
  { type: 'fuel', label: '⛽ Trạm xăng' },
  { type: 'rest', label: '☕ Quán nghỉ' },
  { type: 'hazard', label: '⚠️ Đường xấu' },
  { type: 'traffic', label: '🚦 Kẹt xe' },
];

interface ConvoyTopBannersProps {
  activeTrip: ActiveTripState;
  currentUserId: string | null;
  convoySpreadKm: number | null;
  sosMembers: TripMember[];
  primaryAlert: ConvoyAlert | null;
  onOpenTripModal: () => void;
  onRouteToSosMember: (member: TripMember) => void;
  onDismissAlert: () => void;
}

export function ConvoyTopBanners({
  activeTrip,
  currentUserId,
  convoySpreadKm,
  sosMembers,
  primaryAlert,
  onOpenTripModal,
  onRouteToSosMember,
  onDismissAlert,
}: ConvoyTopBannersProps) {
  return (
    <>
      <Pressable
        style={styles.convoyBanner}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          onOpenTripModal();
        }}
      >
        <View style={styles.convoyBadge}>
          <Text style={styles.convoyBadgeText}>CONVOY</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.convoyTitle} numberOfLines={1}>
            {activeTrip.room.title} · {activeTrip.members.length} xe
            {convoySpreadKm != null ? ` · Dài ${convoySpreadKm.toFixed(1)} km` : ''}
          </Text>
          <Text style={styles.convoyMeta} numberOfLines={1}>
            PIN: {activeTrip.room.room_code}
            {activeTrip.room.destination
              ? ` · 📍 ${activeTrip.room.destination.name}`
              : ' · Chạm gửi link Zalo / QR'}
          </Text>
        </View>
        <Text style={styles.convoyChevron}>›</Text>
      </Pressable>

      {sosMembers.length > 0 ? (
        <View style={styles.sosBanner}>
          <Text style={styles.sosText} numberOfLines={2}>
            🆘 {sosMembers[0].display_name}: {sosMembers[0].sos_note || 'Cần hỗ trợ / Kiểm tra xe!'}
          </Text>
          {sosMembers[0].user_id !== currentUserId ? (
            <Pressable
              style={styles.sosRouteBtn}
              onPress={() => onRouteToSosMember(sosMembers[0])}
            >
              <Text style={styles.sosRouteText}>🧭 Dò đường</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {primaryAlert ? (
        <View style={styles.alertBanner}>
          <Text style={styles.alertText}>⚠️ {primaryAlert.message}</Text>
          <Pressable onPress={onDismissAlert}>
            <Text style={styles.alertClose}>✕</Text>
          </Pressable>
        </View>
      ) : null}
    </>
  );
}

interface ConvoyQuickStripProps {
  mySosActive: boolean;
  onToggleSos: () => void;
  onDropWaypoint: (type: WaypointType, label: string) => void;
}

export function ConvoyQuickStrip({
  mySosActive,
  onToggleSos,
  onDropWaypoint,
}: ConvoyQuickStripProps) {
  return (
    <View style={styles.waypointsStrip}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        <Pressable
          style={[styles.wpChip, mySosActive ? styles.sosChipActive : styles.sosChip]}
          onPress={onToggleSos}
        >
          <Text style={styles.wpChipText}>
            {mySosActive ? '✅ Đang báo hỗ trợ (Tắt)' : '🔧 Hỏng xe / Hỗ trợ'}
          </Text>
        </Pressable>

        {QUICK_WAYPOINTS.map((wp) => (
          <Pressable
            key={wp.type}
            style={styles.wpChip}
            onPress={() => onDropWaypoint(wp.type, wp.label)}
          >
            <Text style={styles.wpChipText}>{wp.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  convoyBanner: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(20, 22, 34, 0.92)',
    borderColor: 'rgba(255, 107, 44, 0.55)',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  convoyBadge: {
    backgroundColor: colors.orange,
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  convoyBadgeText: {
    color: colors.bgApp,
    fontSize: 10,
    fontWeight: '800',
  },
  convoyTitle: {
    color: colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '800',
  },
  convoyMeta: {
    color: colors.textSecondary,
    fontSize: 11,
  },
  convoyChevron: {
    color: colors.orange,
    fontSize: 22,
    fontWeight: '700',
  },
  sosBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(72, 10, 24, 0.96)',
    borderColor: colors.red,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  sosText: {
    flex: 1,
    color: '#FFE4E6',
    fontSize: 12,
    fontWeight: '800',
  },
  sosRouteBtn: {
    backgroundColor: colors.emerald,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  sosRouteText: {
    color: colors.bgApp,
    fontSize: 11,
    fontWeight: '800',
  },
  alertBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(54, 12, 22, 0.94)',
    borderColor: colors.red,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  alertText: {
    flex: 1,
    color: '#FFD1DC',
    fontSize: 11.5,
    fontWeight: '700',
  },
  alertClose: {
    color: colors.textSecondary,
    fontSize: 14,
    paddingHorizontal: 4,
  },
  waypointsStrip: {
    marginBottom: 8,
  },
  wpChip: {
    backgroundColor: 'rgba(14, 19, 32, 0.92)',
    borderColor: 'rgba(255, 107, 44, 0.45)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  wpChipText: {
    color: colors.textPrimary,
    fontSize: 11.5,
    fontWeight: '700',
  },
  sosChip: {
    backgroundColor: 'rgba(255, 46, 84, 0.2)',
    borderColor: colors.red,
  },
  sosChipActive: {
    backgroundColor: colors.red,
    borderColor: '#FFFFFF',
  },
});

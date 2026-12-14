import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { formatDurationMinutes } from '../../routing/services/routeService';
import { haversineKm } from '../services/telemetryFilter';
import { colors, radius, speedThresholds } from '../../../shared/theme/tokens';
import type { FilteredTelemetry, VisiblePeerLocation } from '../../../shared/types/lago';
import { WalkieHoldButton } from '../../convoy/components/WalkieHoldButton';

interface PeerDetailModalProps {
  peer: VisiblePeerLocation | null;
  userId: string | null;
  selfTelemetry: FilteredTelemetry | null;
  onClose: () => void;
  onFocusMap: (peer: VisiblePeerLocation) => void;
  onRouteToPeer?: (peer: VisiblePeerLocation) => void;
  onSendEmoji: (peer: VisiblePeerLocation, emoji: string) => void;
  onSendVoice: (peer: VisiblePeerLocation, audioUrl: string, durationSec: number) => void;
  onVoiceError?: (message: string) => void;
}

const QUICK_EMOJIS = ['🔥', '❤️', '⚠️', '👀'];

export function PeerDetailModal({
  peer,
  userId,
  selfTelemetry,
  onClose,
  onFocusMap,
  onRouteToPeer,
  onSendEmoji,
  onSendVoice,
  onVoiceError,
}: PeerDetailModalProps) {
  if (!peer) return null;

  const distKm = selfTelemetry
    ? haversineKm(selfTelemetry.lat, selfTelemetry.lng, peer.lat, peer.lng)
    : null;
  const etaMinutes = distKm != null ? Math.max(1, Math.round((distKm / 28) * 60)) : null;

  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(peer.updated_at).getTime()) / 60_000));
  const isLost = diffMin >= 5 && peer.effective_privacy === 'live';
  const speed = peer.speed_kmh ?? 0;
  const isHighSpeed = peer.effective_privacy === 'live' && speed > speedThresholds.highSpeedAlertKmh;

  const statusText = isLost
    ? `Mất tín hiệu ${formatDurationMinutes(diffMin)} trước`
    : peer.effective_privacy === 'blurred'
      ? `Chế độ làm mờ (~${peer.blur_radius_m}m)`
      : peer.effective_privacy === 'frozen'
        ? 'Đang đóng băng vị trí'
        : isHighSpeed
          ? '🔥 Đang chạy tốc độ cao'
          : speed >= speedThresholds.stillMaxKmh
            ? 'Đang di chuyển'
            : 'Đang đứng yên';

  const initials = (peer.display_name || '?').slice(0, 2).toUpperCase();

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{peer.display_name}</Text>
              <Text style={[styles.status, isHighSpeed && { color: colors.red }]}>
                {statusText}
              </Text>
            </View>
            {onRouteToPeer ? (
              <Pressable
                style={styles.routeBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                  onRouteToPeer(peer);
                }}
              >
                <Text style={styles.routeBtnText}>🧭 Đường</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.focusBtn}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onFocusMap(peer);
              }}
            >
              <Text style={styles.focusBtnText}>⌖ Zoom</Text>
            </Pressable>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Tốc độ</Text>
              <Text style={[styles.metricValue, isHighSpeed && { color: colors.red }]}>
                {peer.speed_kmh != null && !isLost ? `${Math.round(peer.speed_kmh)} km/h` : '--'}
              </Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Khoảng cách</Text>
              <Text style={styles.metricValue}>
                {distKm != null ? `${distKm.toFixed(1)} km` : '--'}
              </Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>Gặp nhau</Text>
              <Text style={styles.metricValue}>
                {etaMinutes != null ? `~${formatDurationMinutes(etaMinutes)}` : '--'}
              </Text>
            </View>
          </View>

          <View style={styles.footerRow}>
            <View style={styles.emojiStrip}>
              {QUICK_EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  style={styles.emojiBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                    onSendEmoji(peer, emoji);
                  }}
                >
                  <Text style={styles.emojiText}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.batteryChip}>
              <Text style={styles.batteryChipText}>
                {peer.is_charging ? '⚡ ' : '🔋 '}
                {peer.battery_level != null ? `${peer.battery_level}%` : '--%'}
              </Text>
            </View>
          </View>

          <View style={styles.walkieRow}>
            <WalkieHoldButton
              userId={userId}
              label={`🎙️ Giữ nói cho ${peer.display_name} (10s)`}
              onSent={(url, dur) => onSendVoice(peer, url, dur)}
              onError={onVoiceError}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 14,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#F472B6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.bgApp,
    fontSize: 16,
    fontWeight: '800',
  },
  name: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  status: {
    color: colors.emerald,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  focusBtn: {
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: 'rgba(34, 211, 238, 0.4)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  focusBtnText: {
    color: colors.cyan,
    fontSize: 11.5,
    fontWeight: '700',
  },
  routeBtn: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderColor: colors.emerald,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  routeBtnText: {
    color: '#34D399',
    fontSize: 11.5,
    fontWeight: '800',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: colors.textSecondary,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricBox: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 11,
    gap: 3,
  },
  metricLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  metricValue: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  emojiStrip: {
    flexDirection: 'row',
    gap: 8,
  },
  emojiBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: {
    fontSize: 19,
  },
  batteryChip: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  batteryChipText: {
    color: colors.emerald,
    fontSize: 12.5,
    fontWeight: '700',
  },
  walkieRow: {
    flexDirection: 'row',
  },
});

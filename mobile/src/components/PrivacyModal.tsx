import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme/tokens';
import type { PrivacyMode } from '../types/lago';

interface Props {
  visible: boolean;
  currentMode: PrivacyMode;
  bgTrackingEnabled: boolean;
  onSelect: (mode: PrivacyMode) => void;
  onToggleBgTracking: () => void;
  onPinWidget: () => void;
  onClose: () => void;
}

const OPTIONS: Array<{ mode: PrivacyMode; icon: string; title: string; desc: string }> = [
  {
    mode: 'live',
    icon: '🟢',
    title: 'Chính xác (Live)',
    desc: 'Hiển thị đúng tọa độ, tốc độ km/h & hướng di chuyển theo thời gian thực.',
  },
  {
    mode: 'blurred',
    icon: '🟣',
    title: 'Làm mờ (Blurred ~750m)',
    desc: 'Server làm tròn tọa độ theo vùng ~750m, ẩn hoàn toàn tốc độ & vệt đường.',
  },
  {
    mode: 'frozen',
    icon: '🧊',
    title: 'Đóng băng (Frozen)',
    desc: 'Server chốt vị trí cuối cùng tại thời điểm bật, không cập nhật thêm.',
  },
  {
    mode: 'sleeping',
    icon: '💤',
    title: 'Chế độ ngủ (Sleep Mode)',
    desc: 'Ngắt ping GPS cục bộ khi cắm sạc nghỉ ngơi để tiết kiệm pin tối đa.',
  },
];

export function PrivacyModal({
  visible,
  currentMode,
  bgTrackingEnabled,
  onSelect,
  onToggleBgTracking,
  onPinWidget,
  onClose,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>Quyền riêng tư (Ghost Mode)</Text>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>
          <Text style={styles.desc}>
            Chế độ Blurred &amp; Frozen được thực thi trực tiếp tại tầng Database (RLS/RPC).
          </Text>

          <View style={styles.list}>
            {OPTIONS.map((opt) => {
              const active = opt.mode === currentMode;
              return (
                <Pressable
                  key={opt.mode}
                  style={[styles.card, active && styles.cardActive]}
                  onPress={() => onSelect(opt.mode)}
                >
                  <Text style={styles.icon}>{opt.icon}</Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.cardTitle}>{opt.title}</Text>
                    <Text style={styles.cardDesc}>{opt.desc}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {/* Background GPS Toggle (M3) */}
          <Pressable
            style={[styles.bgCard, bgTrackingEnabled && styles.bgCardActive]}
            onPress={onToggleBgTracking}
          >
            <Text style={styles.icon}>{bgTrackingEnabled ? '🛰️' : '⏸️'}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.cardTitle}>
                Chạy nền GPS khi khóa màn hình: {bgTrackingEnabled ? 'ĐANG BẬT' : 'ĐANG TẮT'}
              </Text>
              <Text style={styles.cardDesc}>
                Adaptive Sampling (15s / 25m) giúp cập nhật vị trí tiết kiệm pin khi tắt màn hình.
              </Text>
            </View>
          </Pressable>

          {/* 1-Tap Pin Android Home Screen Widget (M5) */}
          <Pressable style={styles.widgetCard} onPress={onPinWidget}>
            <Text style={styles.icon}>🧩</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.cardTitle}>Ghim Lago Widget ra Màn hình chính</Text>
              <Text style={styles.cardDesc}>
                Hiện thẳng ảnh Geo-Photo mới nhất kèm tốc độ &amp; khoảng cách ngay trên Home Screen Android.
              </Text>
            </View>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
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
    gap: 10,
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
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 17,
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
  desc: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  list: {
    gap: 8,
    marginTop: 4,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 13,
  },
  cardActive: {
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
    borderColor: colors.cyan,
  },
  icon: {
    fontSize: 22,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  cardDesc: {
    color: colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
  },
  bgCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 13,
    marginTop: 6,
  },
  bgCardActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: colors.emerald,
  },
  widgetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(34, 211, 238, 0.1)',
    borderColor: 'rgba(34, 211, 238, 0.45)',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 13,
  },
});

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius } from '../../../shared/theme/tokens';
import type { PrivacyMode, UserProfile } from '../../../shared/types/lago';

interface Props {
  visible: boolean;
  profile: UserProfile | null;
  currentPrivacy: PrivacyMode;
  bgTrackingEnabled: boolean;
  isSignedIn: boolean;
  onSelectPrivacy: (mode: PrivacyMode) => void;
  onToggleBgTracking: () => void;
  onPinWidget: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => Promise<void>;
  onClose: () => void;
}

const PRIVACY_OPTIONS: Array<{ mode: PrivacyMode; icon: string; title: string; desc: string }> = [
  {
    mode: 'live',
    icon: '🟢',
    title: 'Chính xác (Live)',
    desc: 'Hiện đúng tọa độ, tốc độ km/h & vệt đường đi theo thời gian thực.',
  },
  {
    mode: 'blurred',
    icon: '🟣',
    title: 'Làm mờ (~750m)',
    desc: 'Server làm tròn tọa độ theo khu vực ~750m, ẩn tốc độ & vệt đường.',
  },
  {
    mode: 'frozen',
    icon: '🧊',
    title: 'Đóng băng (Frozen)',
    desc: 'Khóa avatar tại vị trí cuối trước khi bật, không cập nhật thêm.',
  },
  {
    mode: 'sleeping',
    icon: '💤',
    title: 'Chế độ ngủ (Sleep)',
    desc: 'Ngắt ping GPS khi cắm sạc nghỉ ngơi để tiết kiệm pin tối đa.',
  },
];

const HELP_ITEMS = [
  {
    q: 'Tại sao vòng tròn avatar đổi sang màu đỏ?',
    a: 'Khi bạn hoặc bạn bè di chuyển trên 60 km/h, viền avatar & thẻ tốc độ tự đổi cam/đỏ để nhận biết đang chạy đường trường/cao tốc.',
  },
  {
    q: 'Ảnh gom thành tập ×N và lật thẻ hoạt động thế nào?',
    a: 'Các ảnh Geo-Photo chụp trong cùng bán kính 5m tự động gom thành 1 tập thẻ. Chạm vào để mở và vuốt ngón tay trái/phải để lật thẻ.',
  },
  {
    q: 'Chế độ Làm mờ / Đóng băng có thật sự an toàn không?',
    a: 'Có. Mọi phép làm mờ tọa độ ~750m và đóng băng vị trí đều xử lý ngay tại máy chủ Supabase (RLS/RPC), tọa độ thật không rời khỏi server.',
  },
  {
    q: 'Chế độ Lập đoàn (Trip Mode) có kết bạn vĩnh viễn không?',
    a: 'Không. Thành viên vào đoàn bằng mã PIN 6 ký tự hoặc QR chỉ chia sẻ vị trí tạm thời trong chuyến đi; kết thúc hoặc sau 24h phòng tự giải tán.',
  },
  {
    q: 'Làm sao đưa Lago Widget 2×2 ra màn hình chính Android?',
    a: 'Bấm mục "Ghim Lago Widget 2×2" bên trên, hoặc nhấn giữ màn hình chính Android → Tiện ích (Widgets) → chọn Lago Geo-Photo (2×2).',
  },
];

export function MoreMenuModal({
  visible,
  profile,
  currentPrivacy,
  bgTrackingEnabled,
  isSignedIn,
  onSelectPrivacy,
  onToggleBgTracking,
  onPinWidget,
  onSignOut,
  onDeleteAccount,
  onClose,
}: Props) {
  const [privacyExpanded, setPrivacyExpanded] = useState(true);
  const [helpExpanded, setHelpExpanded] = useState(false);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const initials = (profile?.display_name || 'LG').slice(0, 2).toUpperCase();

  const handleConfirmDelete = async () => {
    if (deleteConfirmInput.trim().toUpperCase() !== 'XOA') {
      setDeleteError('Hãy nhập chính xác chữ XOA để xác nhận xóa vĩnh viễn.');
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteAccount();
      setDeleteDialogOpen(false);
      setDeleteConfirmInput('');
      onClose();
    } catch (e: unknown) {
      setDeleteError(e instanceof Error ? e.message : 'Không thể xóa tài khoản.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Xem thêm &amp; Cài đặt</Text>
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Profile Card */}
          <View style={styles.profileCard}>
            <View style={styles.profileAvatar}>
              <Text style={styles.profileAvatarText}>{initials}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.profileName}>{profile?.display_name ?? 'Người dùng Lago'}</Text>
              <Text style={styles.profileUser}>
                {profile ? `@${profile.username}` : 'Chế độ cục bộ'} · Daily Circle
              </Text>
            </View>
          </View>

          {/* Section 1: Privacy / Ghost Mode */}
          <View style={styles.section}>
            <Pressable
              style={styles.sectionHeaderRow}
              onPress={() => setPrivacyExpanded((v) => !v)}
            >
              <Text style={styles.sectionTitle}>👻 Quyền riêng tư (Ghost Mode)</Text>
              <Text style={styles.chevron}>{privacyExpanded ? '▾' : '▸'}</Text>
            </Pressable>

            {privacyExpanded ? (
              <View style={styles.cardGroup}>
                {PRIVACY_OPTIONS.map((opt) => {
                  const active = opt.mode === currentPrivacy;
                  return (
                    <Pressable
                      key={opt.mode}
                      style={[styles.optionRow, active && styles.optionRowActive]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        onSelectPrivacy(opt.mode);
                      }}
                    >
                      <Text style={styles.rowIcon}>{opt.icon}</Text>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.rowTitle}>{opt.title}</Text>
                        <Text style={styles.rowDesc}>{opt.desc}</Text>
                      </View>
                      {active ? <Text style={styles.checkMark}>✓</Text> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          {/* Section 2: Device & Widget Settings */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>⚙️ Cài đặt ứng dụng</Text>
            <View style={styles.cardGroup}>
              <Pressable
                style={[styles.optionRow, bgTrackingEnabled && styles.optionRowEmerald]}
                onPress={onToggleBgTracking}
              >
                <Text style={styles.rowIcon}>{bgTrackingEnabled ? '🛰️' : '⏸️'}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle}>
                    Chạy nền GPS khi khóa màn hình
                  </Text>
                  <Text style={styles.rowDesc}>
                    {bgTrackingEnabled
                      ? 'Đang bật (Adaptive Sampling 15s / 25m tiết kiệm pin)'
                      : 'Đang tắt — chạm để bật cập nhật vị trí nền'}
                  </Text>
                </View>
                <View style={[styles.statusBadge, bgTrackingEnabled && styles.statusBadgeOn]}>
                  <Text style={styles.statusBadgeText}>
                    {bgTrackingEnabled ? 'BẬT' : 'TẮT'}
                  </Text>
                </View>
              </Pressable>

              <Pressable style={styles.optionRow} onPress={onPinWidget}>
                <Text style={styles.rowIcon}>🧩</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle}>Ghim Lago Widget 2×2 ra Màn hình chính</Text>
                  <Text style={styles.rowDesc}>
                    Hiển thị ngay ảnh Geo-Photo mới nhất kèm tốc độ &amp; khoảng cách.
                  </Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            </View>
          </View>

          {/* Section 3: Help / FAQ */}
          <View style={styles.section}>
            <Pressable
              style={styles.accordionHeader}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setHelpExpanded((v) => !v);
              }}
            >
              <Text style={styles.rowIcon}>❓</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Trợ giúp &amp; Hướng dẫn nhanh</Text>
                <Text style={styles.rowDesc}>Giải đáp các tính năng bản đồ, lật thẻ, lập đoàn</Text>
              </View>
              <Text style={styles.chevron}>{helpExpanded ? '▾' : '▸'}</Text>
            </Pressable>

            {helpExpanded ? (
              <View style={styles.accordionBody}>
                {HELP_ITEMS.map((item) => (
                  <View key={item.q} style={styles.faqItem}>
                    <Text style={styles.faqQ}>{item.q}</Text>
                    <Text style={styles.faqA}>{item.a}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {/* Section 4: About Lago */}
          <View style={styles.section}>
            <Pressable
              style={styles.accordionHeader}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setAboutExpanded((v) => !v);
              }}
            >
              <Text style={styles.rowIcon}>ℹ️</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Giới thiệu (About Lago)</Text>
                <Text style={styles.rowDesc}>Phiên bản 0.1.0 · Live Social Map</Text>
              </View>
              <Text style={styles.chevron}>{aboutExpanded ? '▾' : '▸'}</Text>
            </Pressable>

            {aboutExpanded ? (
              <View style={styles.accordionBody}>
                <Text style={styles.aboutBrand}>⚡ LAGO v0.1.0 (Beta)</Text>
                <Text style={styles.faqA}>
                  “Bây giờ bạn đang ở đâu, đi nhanh cỡ nào và trước mắt bạn đang thấy gì?”
                </Text>
                <Text style={styles.faqA}>
                  Lago hợp nhất Bản đồ thời gian thực (Telemetry Map), Ảnh khoảnh khắc 1 chạm qua Home Screen Widget 2×2 và Chế độ Lập đoàn tạm thời (Trip/Convoy Mode) với thiết kế OLED Dark-First tối ưu thao tác một tay.
                </Text>
                <Text style={styles.aboutNote}>
                  • Bản đồ hiển thị đầy đủ Quần đảo Hoàng Sa &amp; Quần đảo Trường Sa (Việt Nam).{'\n'}
                  • Quyền riêng tư Blurred / Frozen được thực thi trực tiếp tại tầng Server (RLS/RPC).
                </Text>
              </View>
            ) : null}
          </View>

          {/* Sign Out & Permanent Account Deletion (Google Play Policy) */}
          {isSignedIn ? (
            <View style={{ gap: 10, marginTop: 4 }}>
              <Pressable
                style={styles.signOutBtn}
                onPress={() => {
                  onClose();
                  onSignOut();
                }}
              >
                <Text style={styles.signOutText}>🚪 Đăng xuất tài khoản</Text>
              </Pressable>

              <Pressable
                style={styles.deleteAccountBtn}
                onPress={() => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                  setDeleteConfirmInput('');
                  setDeleteError(null);
                  setDeleteDialogOpen(true);
                }}
              >
                <Text style={styles.deleteAccountText}>🗑️ Xóa tài khoản vĩnh viễn</Text>
              </Pressable>
            </View>
          ) : null}
        </ScrollView>

        {/* 2-Step Account Deletion Confirmation Modal (CH Play Compliance) */}
        <Modal
          visible={deleteDialogOpen}
          transparent
          animationType="fade"
          onRequestClose={() => {
            if (!deleting) setDeleteDialogOpen(false);
          }}
        >
          <View style={styles.deleteBackdrop}>
            <View style={styles.deleteCard}>
              <Text style={styles.deleteTitle}>⚠️ Xóa tài khoản vĩnh viễn?</Text>
              <Text style={styles.deleteBody}>
                Hành động này không thể hoàn tác. Toàn bộ dữ liệu sau sẽ bị xóa sạch khỏi máy chủ Lago:
                {'\n'}• Tài khoản đăng nhập &amp; hồ sơ (@{profile?.username ?? 'user'})
                {'\n'}• Danh sách bạn bè &amp; vị trí thời gian thực
                {'\n'}• Toàn bộ ảnh Geo-Photo, ghi âm bộ đàm &amp; Nhật ký Trip Recap
                {'\n'}• Phòng Lập đoàn đang hoạt động
              </Text>

              <Text style={styles.deletePrompt}>
                Nhập chữ <Text style={{ color: '#FF7A92', fontWeight: '800' }}>XOA</Text> để xác nhận:
              </Text>
              <TextInput
                style={styles.deleteInput}
                placeholder="Nhập XOA"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                value={deleteConfirmInput}
                onChangeText={setDeleteConfirmInput}
                editable={!deleting}
              />

              {deleteError ? <Text style={styles.deleteErrorText}>{deleteError}</Text> : null}

              <View style={styles.deleteActionsRow}>
                <Pressable
                  style={styles.deleteCancelBtn}
                  disabled={deleting}
                  onPress={() => setDeleteDialogOpen(false)}
                >
                  <Text style={styles.deleteCancelText}>Hủy</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.deleteConfirmBtn,
                    (deleting || deleteConfirmInput.trim().toUpperCase() !== 'XOA') && { opacity: 0.45 },
                  ]}
                  disabled={deleting || deleteConfirmInput.trim().toUpperCase() !== 'XOA'}
                  onPress={handleConfirmDelete}
                >
                  {deleting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.deleteConfirmText}>Xóa vĩnh viễn</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 19,
    fontWeight: '800',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 36,
    gap: 16,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgCard,
    borderColor: 'rgba(34, 211, 238, 0.3)',
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
  },
  profileAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.cyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileAvatarText: {
    color: colors.bgApp,
    fontSize: 17,
    fontWeight: '800',
  },
  profileName: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  profileUser: {
    color: colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  section: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  sectionTitle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  cardGroup: {
    gap: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 13,
  },
  optionRowActive: {
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
    borderColor: colors.cyan,
  },
  optionRowEmerald: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderColor: colors.emerald,
  },
  rowIcon: {
    fontSize: 20,
  },
  rowTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  rowDesc: {
    color: colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
  },
  checkMark: {
    color: colors.cyan,
    fontSize: 16,
    fontWeight: '800',
  },
  statusBadge: {
    backgroundColor: 'rgba(148, 163, 184, 0.18)',
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusBadgeOn: {
    backgroundColor: colors.emerald,
  },
  statusBadgeText: {
    color: colors.bgApp,
    fontSize: 10.5,
    fontWeight: '800',
  },
  chevron: {
    color: colors.textSecondary,
    fontSize: 18,
    fontWeight: '700',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 13,
  },
  accordionBody: {
    backgroundColor: colors.bgSurface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 14,
    gap: 12,
  },
  faqItem: {
    gap: 3,
  },
  faqQ: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  faqA: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  aboutBrand: {
    color: colors.cyan,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1,
  },
  aboutNote: {
    color: colors.textMuted,
    fontSize: 11.5,
    lineHeight: 18,
  },
  signOutBtn: {
    backgroundColor: 'rgba(255, 46, 84, 0.14)',
    borderColor: 'rgba(255, 46, 84, 0.45)',
    borderWidth: 1,
    borderRadius: radius.md,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  signOutText: {
    color: '#FF7A92',
    fontSize: 14,
    fontWeight: '800',
  },
  deleteAccountBtn: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(255, 46, 84, 0.32)',
    borderWidth: 1,
    borderRadius: radius.md,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteAccountText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  deleteBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  deleteCard: {
    backgroundColor: colors.bgSurface,
    borderColor: 'rgba(255, 46, 84, 0.55)',
    borderWidth: 1,
    borderRadius: 22,
    padding: 18,
    gap: 12,
  },
  deleteTitle: {
    color: '#FF7A92',
    fontSize: 17,
    fontWeight: '800',
  },
  deleteBody: {
    color: colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 19,
  },
  deletePrompt: {
    color: colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  deleteInput: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 13,
    paddingVertical: 10,
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  deleteErrorText: {
    color: colors.orange,
    fontSize: 12,
    fontWeight: '600',
  },
  deleteActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  deleteCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteCancelText: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  deleteConfirmBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteConfirmText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
});

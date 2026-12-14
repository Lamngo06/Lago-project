import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  acceptFriendRequest,
  removeFriendship,
  sendFriendRequestByUsername,
  setFriendCustomPrivacy,
} from '../services/lagoApi';
import { haversineKm } from '../services/telemetryFilter';
import { useLagoStore } from '../store/useLagoStore';
import { colors, radius } from '../theme/tokens';
import type { CustomPrivacy } from '../types/lago';

interface Props {
  visible: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onLocateFriend?: (friendId: string) => void;
}

const CUSTOM_PRIVACY_ORDER: CustomPrivacy[] = ['default', 'live', 'blurred', 'frozen'];
const CUSTOM_PRIVACY_LABELS: Record<CustomPrivacy, string> = {
  default: 'Mặc định',
  live: '🟢 Live',
  blurred: '🟣 Mờ ~750m',
  frozen: '🧊 Đóng băng',
};

export function FriendsModal({ visible, onClose, onChanged, onLocateFriend }: Props) {
  const session = useLagoStore((s) => s.session);
  const profile = useLagoStore((s) => s.profile);
  const friends = useLagoStore((s) => s.friends);
  const incoming = useLagoStore((s) => s.incomingRequests);
  const peers = useLagoStore((s) => s.peers);
  const telemetry = useLagoStore((s) => s.telemetry);

  const [searchUsername, setSearchUsername] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const peerMap = new Map(peers.map((p) => [p.user_id, p]));

  const handleAddFriend = async () => {
    if (!session?.user?.id) return;
    setBusy(true);
    setFeedback(null);
    try {
      const targetName = await sendFriendRequestByUsername(session.user.id, searchUsername);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setFeedback(`Đã gửi lời mời kết bạn tới ${targetName}!`);
      setSearchUsername('');
      await onChanged();
    } catch (e: unknown) {
      setFeedback(e instanceof Error ? e.message : 'Lỗi gửi lời mời.');
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async (requesterId: string) => {
    setBusy(true);
    try {
      await acceptFriendRequest(requesterId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setFeedback('Đã thêm vào vòng tròn thân thiết!');
      await onChanged();
    } catch (e: unknown) {
      setFeedback(e instanceof Error ? e.message : 'Không thể chấp nhận lời mời.');
    } finally {
      setBusy(false);
    }
  };

  const handleCycleFriendPrivacy = async (friendId: string, current: CustomPrivacy) => {
    if (!session?.user?.id) return;
    const next =
      CUSTOM_PRIVACY_ORDER[(CUSTOM_PRIVACY_ORDER.indexOf(current) + 1) % CUSTOM_PRIVACY_ORDER.length];
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      await setFriendCustomPrivacy(session.user.id, friendId, next);
      await onChanged();
    } catch {
      setFeedback('Không thể cập nhật quyền riêng tư cho người này.');
    }
  };

  const handleRemove = async (friendId: string) => {
    try {
      await removeFriendship(friendId);
      await onChanged();
    } catch {
      setFeedback('Không thể hủy kết bạn.');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Vòng tròn thân thiết</Text>
              <Text style={styles.sub}>
                Username của bạn: <Text style={styles.accent}>@{profile?.username ?? '...'}</Text>
              </Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          {/* Add friend bar */}
          <View style={styles.addRow}>
            <TextInput
              style={styles.input}
              placeholder="Nhập @username để kết bạn..."
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              value={searchUsername}
              onChangeText={setSearchUsername}
            />
            <Pressable
              style={[styles.addBtn, busy && { opacity: 0.6 }]}
              onPress={handleAddFriend}
              disabled={busy}
            >
              <Text style={styles.addBtnText}>Thêm</Text>
            </Pressable>
          </View>

          {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}

          <ScrollView style={styles.list} contentContainerStyle={{ gap: 10 }}>
            {/* Incoming Requests */}
            {incoming.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Lời mời kết bạn ({incoming.length})</Text>
                {incoming.map((req) => (
                  <View key={req.requester_id} style={styles.rowCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>{req.display_name}</Text>
                      <Text style={styles.rowMeta}>@{req.username}</Text>
                    </View>
                    <Pressable
                      style={styles.acceptBtn}
                      onPress={() => handleAccept(req.requester_id)}
                    >
                      <Text style={styles.acceptBtnText}>Chấp nhận</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Friends list with live telemetry & per-friend privacy */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Bạn bè ({friends.length})</Text>
              {friends.length === 0 ? (
                <Text style={styles.emptyText}>
                  Chưa có ai trong vòng tròn. Hãy tạo thêm 1 tài khoản phụ hoặc mời bạn bè nhập
                  @{profile?.username ?? 'username'} của bạn!
                </Text>
              ) : (
                friends.map((f) => {
                  const live = peerMap.get(f.friend_id);
                  const dist =
                    live && telemetry
                      ? `${haversineKm(telemetry.lat, telemetry.lng, live.lat, live.lng).toFixed(1)} km`
                      : null;
                  return (
                    <View key={f.friend_id} style={styles.rowCard}>
                      <Pressable
                        style={{ flex: 1, gap: 3 }}
                        onPress={() => {
                          if (live && onLocateFriend) {
                            onClose();
                            onLocateFriend(f.friend_id);
                          }
                        }}
                      >
                        <Text style={styles.rowName}>
                          {f.display_name}{' '}
                          <Text style={styles.rowMeta}>@{f.username}</Text>
                        </Text>
                        <Text style={styles.rowTelemetry}>
                          {live
                            ? `${live.effective_privacy.toUpperCase()} · ${
                                live.speed_kmh != null ? `${Math.round(live.speed_kmh)} km/h` : 'Ẩn tốc độ'
                              }${dist ? ` · ${dist}` : ''}${
                                live.battery_level != null ? ` · 🔋${live.battery_level}%` : ''
                              }`
                            : 'Chưa có vị trí gần đây'}
                        </Text>
                      </Pressable>

                      <View style={styles.rowActions}>
                        <Pressable
                          style={styles.privacyChip}
                          onPress={() => handleCycleFriendPrivacy(f.friend_id, f.custom_privacy)}
                        >
                          <Text style={styles.privacyChipText}>
                            {CUSTOM_PRIVACY_LABELS[f.custom_privacy]}
                          </Text>
                        </Pressable>
                        <Pressable
                          style={styles.removeBtn}
                          onPress={() => handleRemove(f.friend_id)}
                        >
                          <Text style={styles.removeBtnText}>✕</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>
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
    paddingBottom: 26,
    maxHeight: '82%',
    gap: 12,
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
  sub: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  accent: {
    color: colors.cyan,
    fontWeight: '700',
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
    fontSize: 14,
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontSize: 13.5,
  },
  addBtn: {
    backgroundColor: colors.cyan,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addBtnText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 13.5,
  },
  feedback: {
    color: colors.cyan,
    fontSize: 12,
    fontWeight: '600',
  },
  list: {
    maxHeight: 380,
  },
  section: {
    gap: 8,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 19,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
  },
  rowName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  rowMeta: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  rowTelemetry: {
    color: colors.textSecondary,
    fontSize: 11.5,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  privacyChip: {
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
    borderColor: 'rgba(34, 211, 238, 0.35)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  privacyChipText: {
    color: colors.cyan,
    fontSize: 11,
    fontWeight: '700',
  },
  acceptBtn: {
    backgroundColor: colors.emerald,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  acceptBtnText: {
    color: colors.bgApp,
    fontSize: 12,
    fontWeight: '800',
  },
  removeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,46,84,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: {
    color: colors.red,
    fontSize: 11,
    fontWeight: '800',
  },
});

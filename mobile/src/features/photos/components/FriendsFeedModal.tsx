import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Image,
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
import {
  acceptFriendRequest,
  formatError,
  removeFriendship,
  sendFriendRequestByUsername,
  setFriendCustomPrivacy,
} from '../../../shared/services/lagoApi';
import { toggleGeoPhotoReaction } from '../services/photoService';
import { haversineKm } from '../../map/services/telemetryFilter';
import { useLagoStore } from '../../../shared/store/useLagoStore';
import { colors, radius, speedThresholds } from '../../../shared/theme/tokens';
import type { CustomPrivacy, GeoPhotoItem } from '../../../shared/types/lago';
import { WalkieHoldButton } from '../../convoy/components/WalkieHoldButton';

interface Props {
  visible: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onOpenCamera: () => void;
  onLocateFriend: (friendId: string) => void;
  onLocatePhoto: (photo: GeoPhotoItem) => void;
  onReactNotify: (photo: GeoPhotoItem, emoji: string) => void;
  onSendVoice: (toUserId: string, displayName: string, audioUrl: string, durationSec: number) => void;
  onToast: (msg: string) => void;
}

const EMOJIS = ['🔥', '❤️', '⚠️', '👀'];
const CUSTOM_PRIVACY_ORDER: CustomPrivacy[] = ['default', 'live', 'blurred', 'frozen'];
const CUSTOM_PRIVACY_LABELS: Record<CustomPrivacy, string> = {
  default: 'Mặc định',
  live: '🟢 Live',
  blurred: '🟣 Mờ ~750m',
  frozen: '🧊 Đóng băng',
};

function formatTimeAgo(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const h = Math.floor(diffMin / 60);
  return `${h} giờ trước`;
}

function buildWatermark(photo: GeoPhotoItem): string {
  const capturedTime = new Date(photo.created_at).toTimeString().slice(0, 5);
  const speedPart =
    photo.speed_at_capture == null
      ? null
      : photo.speed_at_capture < speedThresholds.stillMaxKmh
        ? '0 km/h · Đang dừng'
        : `${Math.round(photo.speed_at_capture)} km/h`;
  return [speedPart, photo.location_name, capturedTime].filter(Boolean).join(' · ');
}

export function FriendsFeedModal({
  visible,
  onClose,
  onChanged,
  onOpenCamera,
  onLocateFriend,
  onLocatePhoto,
  onReactNotify,
  onSendVoice,
  onToast,
}: Props) {
  const session = useLagoStore((s) => s.session);
  const profile = useLagoStore((s) => s.profile);
  const friends = useLagoStore((s) => s.friends);
  const incoming = useLagoStore((s) => s.incomingRequests);
  const peers = useLagoStore((s) => s.peers);
  const geoPhotos = useLagoStore((s) => s.geoPhotos);
  const telemetry = useLagoStore((s) => s.telemetry);
  const updateGeoPhotoReactions = useLagoStore((s) => s.updateGeoPhotoReactions);

  const [mode, setMode] = useState<'feed' | 'manage'>('feed');
  const [selectedSenderId, setSelectedSenderId] = useState<string>('all');
  const [feedHeight, setFeedHeight] = useState<number>(540);
  const [busyPhotoEmoji, setBusyPhotoEmoji] = useState<string | null>(null);

  // Add friend state
  const [searchUsername, setSearchUsername] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyAdd, setBusyAdd] = useState(false);

  const myId = session?.user?.id ?? null;
  const peerMap = useMemo(() => new Map(peers.map((p) => [p.user_id, p])), [peers]);

  const filteredPhotos = useMemo(() => {
    const sorted = [...geoPhotos].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    if (selectedSenderId === 'all') return sorted;
    return sorted.filter((p) => p.sender_id === selectedSenderId);
  }, [geoPhotos, selectedSenderId]);

  const handleReact = async (photo: GeoPhotoItem, emoji: string) => {
    const key = `${photo.id}_${emoji}`;
    if (busyPhotoEmoji === key) return;
    setBusyPhotoEmoji(key);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const updated = await toggleGeoPhotoReaction(photo.id, emoji);
      updateGeoPhotoReactions(photo.id, updated);
      onReactNotify(photo, emoji);
    } catch {
      // Non-fatal
    } finally {
      setBusyPhotoEmoji(null);
    }
  };

  const handleAddFriend = async () => {
    if (!myId) return;
    setBusyAdd(true);
    setFeedback(null);
    try {
      const targetName = await sendFriendRequestByUsername(myId, searchUsername);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setFeedback(`Đã gửi lời mời kết bạn tới ${targetName}!`);
      setSearchUsername('');
      await onChanged();
    } catch (e: unknown) {
      setFeedback(formatError(e, 'Không thể gửi lời mời kết bạn.'));
    } finally {
      setBusyAdd(false);
    }
  };

  const handleAccept = async (requesterId: string) => {
    setBusyAdd(true);
    try {
      await acceptFriendRequest(requesterId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setFeedback('Đã thêm vào vòng tròn thân thiết!');
      await onChanged();
    } catch (e: unknown) {
      setFeedback(formatError(e, 'Không thể chấp nhận lời mời.'));
    } finally {
      setBusyAdd(false);
    }
  };

  const handleCyclePrivacy = async (friendId: string, current: CustomPrivacy) => {
    if (!myId) return;
    const next =
      CUSTOM_PRIVACY_ORDER[
        (CUSTOM_PRIVACY_ORDER.indexOf(current) + 1) % CUSTOM_PRIVACY_ORDER.length
      ];
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      await setFriendCustomPrivacy(myId, friendId, next);
      await onChanged();
    } catch {
      setFeedback('Không thể cập nhật quyền riêng tư cho người này.');
    }
  };

  const handleRemoveFriend = async (friendId: string) => {
    try {
      await removeFriendship(friendId);
      await onChanged();
    } catch {
      setFeedback('Không thể hủy kết bạn.');
    }
  };

  const renderFeedPage = ({ item, index }: { item: GeoPhotoItem; index: number }) => {
    const distKm = telemetry
      ? haversineKm(telemetry.lat, telemetry.lng, item.lat, item.lng)
      : null;
    const initials = (item.sender_name || '?').slice(0, 2).toUpperCase();
    const watermarkLine = buildWatermark(item);
    const reactionSummary = Object.entries(item.reactions || {})
      .filter(([, count]) => count > 0)
      .map(([emoji, count]) => `${emoji} ${count}`)
      .join('  ');

    return (
      <View style={[styles.feedPage, { height: feedHeight }]}>
        {/* Sender Bar */}
        <View style={styles.senderRow}>
          <View style={styles.senderAvatar}>
            <Text style={styles.senderAvatarText}>{initials}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.senderName} numberOfLines={1}>
              {item.sender_id === myId ? `${item.sender_name} (Bạn)` : item.sender_name}
            </Text>
            <Text style={styles.senderMeta}>
              {formatTimeAgo(item.created_at)}
              {distKm != null ? ` · Cách ${distKm.toFixed(1)} km` : ''}
            </Text>
          </View>
          <Pressable
            style={styles.mapJumpBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onClose();
              onLocatePhoto(item);
            }}
          >
            <Text style={styles.mapJumpText}>⌖ Bản đồ</Text>
          </Pressable>
        </View>

        {/* Big Locket-Style Square Photo Frame */}
        <View style={styles.locketFrame}>
          <Image source={{ uri: item.image_url }} style={styles.locketImg} resizeMode="cover" />
          {item.show_telemetry && watermarkLine ? (
            <View style={styles.watermarkPill}>
              <Text style={styles.watermarkText} numberOfLines={1}>
                {watermarkLine}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Emoji Reactions + Optional Walkie-Talkie */}
        <View style={styles.reactBar}>
          <View style={styles.emojiStrip}>
            {EMOJIS.map((emoji) => (
              <Pressable
                key={emoji}
                style={[
                  styles.emojiBtn,
                  busyPhotoEmoji === `${item.id}_${emoji}` && { opacity: 0.5 },
                ]}
                onPress={() => handleReact(item, emoji)}
              >
                <Text style={styles.emojiText}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
          {reactionSummary ? (
            <Text style={styles.reactionSummary}>{reactionSummary}</Text>
          ) : null}
        </View>

        {item.sender_id !== myId ? (
          <View style={{ flexDirection: 'row' }}>
            <WalkieHoldButton
              userId={myId}
              label={`🎙️ Giữ nói nhanh cho ${item.sender_name}`}
              onSent={(url, dur) => {
                onSendVoice(item.sender_id, item.sender_name, url, dur);
              }}
              onError={onToast}
            />
          </View>
        ) : null}

        {index === 0 && filteredPhotos.length > 1 ? (
          <Text style={styles.swipeVerticalHint}>
            ↑ Lướt lên / xuống để xem tiếp ({filteredPhotos.length} ảnh 24h) ↓
          </Text>
        ) : null}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Top Bar: Feed vs Add/Manage Friends */}
        <View style={styles.topBar}>
          <View style={styles.segmentWrap}>
            <Pressable
              style={[styles.segmentBtn, mode === 'feed' && styles.segmentBtnActive]}
              onPress={() => setMode('feed')}
            >
              <Text style={[styles.segmentText, mode === 'feed' && styles.segmentTextActive]}>
                📸 Khoảnh khắc
              </Text>
            </Pressable>

            <Pressable
              style={[styles.segmentBtn, mode === 'manage' && styles.segmentBtnActive]}
              onPress={() => setMode('manage')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text style={[styles.segmentText, mode === 'manage' && styles.segmentTextActive]}>
                  ➕ Bạn bè ({friends.length})
                </Text>
                {incoming.length > 0 ? <View style={styles.reqDot} /> : null}
              </View>
            </Pressable>
          </View>

          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        {/* ========== MODE 1: LOCKET VERTICAL FEED ========== */}
        {mode === 'feed' ? (
          <View style={{ flex: 1 }}>
            {/* Filter bar by friend */}
            <View style={styles.filterBar}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
              >
                <Pressable
                  style={[styles.filterChip, selectedSenderId === 'all' && styles.filterChipActive]}
                  onPress={() => setSelectedSenderId('all')}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      selectedSenderId === 'all' && styles.filterChipTextActive,
                    ]}
                  >
                    Tất cả ({geoPhotos.length})
                  </Text>
                </Pressable>

                {myId ? (
                  <Pressable
                    style={[
                      styles.filterChip,
                      selectedSenderId === myId && styles.filterChipActive,
                    ]}
                    onPress={() => setSelectedSenderId(myId)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        selectedSenderId === myId && styles.filterChipTextActive,
                      ]}
                    >
                      Của bạn
                    </Text>
                  </Pressable>
                ) : null}

                {friends.map((f) => (
                  <Pressable
                    key={f.friend_id}
                    style={[
                      styles.filterChip,
                      selectedSenderId === f.friend_id && styles.filterChipActive,
                    ]}
                    onPress={() => setSelectedSenderId(f.friend_id)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        selectedSenderId === f.friend_id && styles.filterChipTextActive,
                      ]}
                    >
                      {f.display_name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {/* Full-Height Vertical Paging Feed */}
            <View
              style={{ flex: 1 }}
              onLayout={(e) => {
                const h = Math.round(e.nativeEvent.layout.height);
                if (h > 200) setFeedHeight(h);
              }}
            >
              {filteredPhotos.length === 0 ? (
                <View style={styles.emptyWrap}>
                  <Text style={styles.emptyIcon}>📸</Text>
                  <Text style={styles.emptyTitle}>Chưa có ảnh mới trong 24 giờ</Text>
                  <Text style={styles.emptySub}>
                    Chụp ngay khoảnh khắc trước mắt hoặc thêm bạn bè để xem ảnh như Locket kèm tốc độ &amp; vị trí!
                  </Text>
                  <View style={styles.emptyActions}>
                    <Pressable
                      style={styles.primaryBtn}
                      onPress={() => {
                        onClose();
                        onOpenCamera();
                      }}
                    >
                      <Text style={styles.primaryBtnText}>📸 Chụp ngay</Text>
                    </Pressable>
                    <Pressable style={styles.secondaryBtn} onPress={() => setMode('manage')}>
                      <Text style={styles.secondaryBtnText}>➕ Thêm bạn</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <FlatList
                  data={filteredPhotos}
                  keyExtractor={(item) => item.id}
                  renderItem={renderFeedPage}
                  pagingEnabled
                  decelerationRate="fast"
                  showsVerticalScrollIndicator={false}
                  snapToInterval={feedHeight}
                  snapToAlignment="start"
                  getItemLayout={(_data, index) => ({
                    length: feedHeight,
                    offset: feedHeight * index,
                    index,
                  })}
                />
              )}
            </View>
          </View>
        ) : (
          /* ========== MODE 2: ADD & MANAGE FRIENDS ========== */
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.manageContainer}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.myTagCard}>
              <Text style={styles.myTagLabel}>USERNAME CỦA BẠN</Text>
              <Text style={styles.myTagValue}>@{profile?.username ?? '...'}</Text>
              <Text style={styles.myTagHint}>
                Đưa username này cho bạn bè để cùng kết nối Daily Circle &amp; Widget.
              </Text>
            </View>

            {/* Add friend input */}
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
                style={[styles.addBtn, busyAdd && { opacity: 0.6 }]}
                onPress={handleAddFriend}
                disabled={busyAdd}
              >
                <Text style={styles.addBtnText}>Thêm</Text>
              </Pressable>
            </View>

            {feedback ? <Text style={styles.feedbackText}>{feedback}</Text> : null}

            {/* Incoming Requests */}
            {incoming.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionLabel}>Lời mời kết bạn ({incoming.length})</Text>
                {incoming.map((req) => (
                  <View key={req.requester_id} style={styles.friendCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.friendName}>{req.display_name}</Text>
                      <Text style={styles.friendUser}>@{req.username}</Text>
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

            {/* Accepted Friends */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionLabel}>Vòng tròn thân thiết ({friends.length})</Text>
              {friends.length === 0 ? (
                <Text style={styles.emptyManageText}>
                  Chưa có bạn bè nào. Nhập @username ở trên để gửi lời mời!
                </Text>
              ) : (
                friends.map((f) => {
                  const live = peerMap.get(f.friend_id);
                  const dist =
                    live && telemetry
                      ? `${haversineKm(telemetry.lat, telemetry.lng, live.lat, live.lng).toFixed(1)} km`
                      : null;
                  return (
                    <View key={f.friend_id} style={styles.friendCard}>
                      <Pressable
                        style={{ flex: 1, gap: 2 }}
                        onPress={() => {
                          if (live) {
                            onClose();
                            onLocateFriend(f.friend_id);
                          }
                        }}
                      >
                        <Text style={styles.friendName}>
                          {f.display_name} <Text style={styles.friendUser}>@{f.username}</Text>
                        </Text>
                        <Text style={styles.friendTelemetry}>
                          {live
                            ? `${live.effective_privacy.toUpperCase()} · ${
                                live.speed_kmh != null ? `${Math.round(live.speed_kmh)} km/h` : 'Ẩn tốc độ'
                              }${dist ? ` · ${dist}` : ''}${
                                live.battery_level != null ? ` · 🔋${live.battery_level}%` : ''
                              }`
                            : 'Chưa có tín hiệu gần đây'}
                        </Text>
                      </Pressable>

                      <View style={styles.friendActions}>
                        <Pressable
                          style={styles.privacyChip}
                          onPress={() => handleCyclePrivacy(f.friend_id, f.custom_privacy)}
                        >
                          <Text style={styles.privacyChipText}>
                            {CUSTOM_PRIVACY_LABELS[f.custom_privacy]}
                          </Text>
                        </Pressable>
                        <Pressable
                          style={styles.removeBtn}
                          onPress={() => handleRemoveFriend(f.friend_id)}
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
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
  },
  segmentWrap: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.bgCard,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(34, 211, 238, 0.2)',
  },
  segmentText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: colors.cyan,
  },
  reqDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.red,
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
  filterBar: {
    paddingBottom: 8,
  },
  filterChip: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 13,
    paddingVertical: 6,
  },
  filterChipActive: {
    backgroundColor: 'rgba(34, 211, 238, 0.16)',
    borderColor: colors.cyan,
  },
  filterChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: colors.cyan,
  },
  feedPage: {
    paddingHorizontal: 16,
    justifyContent: 'center',
    gap: 14,
  },
  senderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  senderAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.cyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  senderAvatarText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 14,
  },
  senderName: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  senderMeta: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  mapJumpBtn: {
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: 'rgba(34, 211, 238, 0.45)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  mapJumpText: {
    color: colors.cyan,
    fontSize: 12,
    fontWeight: '700',
  },
  locketFrame: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 30,
    overflow: 'hidden',
    backgroundColor: colors.bgSurface,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  locketImg: {
    width: '100%',
    height: '100%',
  },
  watermarkPill: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 14,
    backgroundColor: 'rgba(6, 9, 16, 0.78)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  watermarkText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  reactBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  emojiStrip: {
    flexDirection: 'row',
    gap: 8,
  },
  emojiBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: {
    fontSize: 20,
  },
  reactionSummary: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  swipeVerticalHint: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  emptyIcon: {
    fontSize: 42,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  primaryBtn: {
    backgroundColor: colors.cyan,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  primaryBtnText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 13.5,
  },
  secondaryBtn: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  secondaryBtnText: {
    color: colors.textPrimary,
    fontWeight: '700',
    fontSize: 13.5,
  },
  manageContainer: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 32,
    gap: 14,
  },
  myTagCard: {
    backgroundColor: colors.bgCard,
    borderColor: 'rgba(34, 211, 238, 0.3)',
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    gap: 3,
  },
  myTagLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  myTagValue: {
    color: colors.cyan,
    fontSize: 20,
    fontWeight: '800',
  },
  myTagHint: {
    color: colors.textSecondary,
    fontSize: 11.5,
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
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.textPrimary,
    fontSize: 14,
  },
  addBtn: {
    backgroundColor: colors.cyan,
    borderRadius: radius.md,
    paddingHorizontal: 18,
    justifyContent: 'center',
  },
  addBtnText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 14,
  },
  feedbackText: {
    color: colors.cyan,
    fontSize: 12.5,
    fontWeight: '600',
  },
  sectionBlock: {
    gap: 8,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  emptyManageText: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  friendCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
  },
  friendName: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  friendUser: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  friendTelemetry: {
    color: colors.textSecondary,
    fontSize: 11.5,
  },
  friendActions: {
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
    width: 28,
    height: 28,
    borderRadius: 14,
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

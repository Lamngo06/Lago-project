import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import {
  buildTripInviteLink,
  createTripRoom,
  extractTripCode,
  joinTripRoomByCode,
  leaveOrEndTripRoom,
  setTripSweep,
} from '../services/tripService';
import { haversineKm } from '../../map/services/telemetryFilter';
import { colors, radius } from '../../../shared/theme/tokens';
import type {
  ActiveTripState,
  FilteredTelemetry,
  VisiblePeerLocation,
} from '../../../shared/types/lago';
import { QrCodeSvg } from './QrCodeSvg';
import { WalkieHoldButton } from './WalkieHoldButton';

interface Props {
  visible: boolean;
  userId: string | null;
  activeTrip: ActiveTripState | null;
  selfTelemetry: FilteredTelemetry | null;
  peers: VisiblePeerLocation[];
  onClose: () => void;
  onTripChanged: () => Promise<void>;
  onTripEnded?: () => void;
  onOpenDestinationPicker?: () => void;
  onOpenMyMapsSync?: () => void;
  onRouteToDestination?: () => void;
  onSendConvoyVoice: (audioUrl: string, durationSec: number) => void;
  onToast: (msg: string) => void;
}

const ALERT_DISTANCES = [
  { label: '1 km', meters: 1000 },
  { label: '2 km', meters: 2000 },
  { label: '5 km', meters: 5000 },
];

export function TripRoomModal({
  visible,
  userId,
  activeTrip,
  selfTelemetry,
  peers,
  onClose,
  onTripChanged,
  onTripEnded,
  onOpenDestinationPicker,
  onOpenMyMapsSync,
  onRouteToDestination,
  onSendConvoyVoice,
  onToast,
}: Props) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [title, setTitle] = useState('');
  const [alertMeters, setAlertMeters] = useState(2000);
  const [joinCode, setJoinCode] = useState('');
  const [scanningQr, setScanningQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [camPermission, requestCamPermission] = useCameraPermissions();

  const peerMap = new Map(peers.map((p) => [p.user_id, p]));
  const isHost = activeTrip?.room.host_id === userId;

  const handleCreate = async () => {
    setBusy(true);
    setError(null);
    try {
      const room = await createTripRoom(title || 'Chuyến đi cuối tuần', alertMeters);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await onTripChanged();
      onToast(`🏍️ Đã mở phòng đoàn PIN ${room.room_code}!`);
      setTitle('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Không thể tạo chuyến đi.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (rawCode: string) => {
    setBusy(true);
    setError(null);
    setScanningQr(false);
    try {
      const room = await joinTripRoomByCode(rawCode);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await onTripChanged();
      onToast(`🏍️ Đã vào đoàn "${room.title}" (${room.room_code})!`);
      setJoinCode('');
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Mã phòng không hợp lệ.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveOrEnd = async (endForAll: boolean) => {
    if (!activeTrip) return;
    setBusy(true);
    setError(null);
    try {
      await leaveOrEndTripRoom(activeTrip.room.id, endForAll);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await onTripChanged();
      onToast(
        endForAll
          ? '🏁 Đã kết thúc chuyến đi & tự ngắt chia sẻ vị trí đoàn!'
          : '🚪 Bạn đã rời khỏi chuyến đi & ngắt chia sẻ vị trí.'
      );
      onClose();
      if (endForAll) onTripEnded?.();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Không thể kết thúc chuyến đi.');
    } finally {
      setBusy(false);
    }
  };

  const openQrScanner = async () => {
    if (!camPermission?.granted) {
      const res = await requestCamPermission();
      if (!res.granted) {
        setError('Cần quyền Camera để quét mã QR phòng đoàn.');
        return;
      }
    }
    setError(null);
    setScanningQr(true);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View>
              <Text style={styles.title}>
                {activeTrip ? `🏍️ ${activeTrip.room.title}` : 'Chế độ Chuyến đi / Lập đoàn'}
              </Text>
              <Text style={styles.subtitle}>
                {activeTrip
                  ? `${activeTrip.members.length} thành viên · Tự giải tán sau 24h không hoạt động`
                  : 'Chia sẻ vị trí đoàn tạm thời bằng PIN/QR · Không cần kết bạn vĩnh viễn'}
              </Text>
            </View>
            <Pressable
              style={styles.closeBtn}
              onPress={() => {
                setScanningQr(false);
                onClose();
              }}
            >
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {/* ========== ACTIVE TRIP VIEW ========== */}
          {activeTrip ? (
            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 12 }}>
              <View style={styles.qrBanner}>
                <QrCodeSvg value={`lago://trip/${activeTrip.room.room_code}`} size={118} />
                <View style={styles.pinBox}>
                  <Text style={styles.pinLabel}>MÃ PHÒNG 6 KÝ TỰ</Text>
                  <Text style={styles.pinCode}>{activeTrip.room.room_code}</Text>
                  <Text style={styles.pinHint}>
                    Đưa mã QR hoặc PIN này cho đồng đội quét để vào bản đồ chung ngay.
                  </Text>
                  <Text style={styles.pinMeta}>
                    Cảnh báo tách đoàn: &gt; {(activeTrip.room.separation_alert_m / 1000).toFixed(1)} km
                  </Text>
                </View>
              </View>

              {/* 1-Tap Share Zalo Invite Link + Meetup Destination */}
              <View style={styles.convoyToolsRow}>
                <Pressable
                  style={styles.shareLinkBtn}
                  onPress={async () => {
                    const link = buildTripInviteLink(activeTrip.room.room_code);
                    try {
                      await Share.share({
                        message: `🏍️ Vào đoàn "${activeTrip.room.title}" trên Lago (Mã: ${activeTrip.room.room_code}):\n${link}`,
                      });
                    } catch {
                      onToast(`Link mời: ${link}`);
                    }
                  }}
                >
                  <Text style={styles.shareLinkText}>🔗 Gửi link vào đoàn (Zalo)</Text>
                </Pressable>

                {isHost && onOpenMyMapsSync ? (
                  <Pressable
                    style={styles.meetupActionBtn}
                    onPress={() => {
                      onClose();
                      onOpenMyMapsSync();
                    }}
                  >
                    <Text style={styles.meetupActionText}>🗺️ My Maps đoàn</Text>
                  </Pressable>
                ) : isHost && onOpenDestinationPicker ? (
                  <Pressable
                    style={styles.meetupActionBtn}
                    onPress={() => {
                      onClose();
                      onOpenDestinationPicker();
                    }}
                  >
                    <Text style={styles.meetupActionText}>📍 Điểm tập kết</Text>
                  </Pressable>
                ) : null}
              </View>

              {activeTrip.room.custom_map ? (
                <Pressable
                  style={[styles.destCard, { borderColor: 'rgba(251, 191, 36, 0.55)', backgroundColor: 'rgba(251, 191, 36, 0.1)' }]}
                  onPress={() => {
                    onClose();
                    onOpenMyMapsSync?.();
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.destLabel, { color: '#FBBF24' }]}>
                      🗺️ CUNG ĐƯỜNG GOOGLE MY MAPS
                    </Text>
                    <Text style={styles.destName} numberOfLines={1}>
                      {activeTrip.room.custom_map.title}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                      {activeTrip.room.custom_map.lines.length} tuyến · {activeTrip.room.custom_map.pins.length} điểm dừng · Chạm để xem
                    </Text>
                  </View>
                </Pressable>
              ) : null}

              {activeTrip.room.destination ? (
                <View style={styles.destCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.destLabel}>📍 ĐIỂM TẬP KẾT CHUNG</Text>
                    <Text style={styles.destName} numberOfLines={1}>
                      {activeTrip.room.destination.name}
                    </Text>
                  </View>
                  {onRouteToDestination ? (
                    <Pressable
                      style={styles.destRouteBtn}
                      onPress={() => {
                        onClose();
                        onRouteToDestination();
                      }}
                    >
                      <Text style={styles.destRouteText}>🧭 Dò đường</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              {/* Convoy Walkie-Talkie */}
              <View style={styles.walkieSection}>
                <WalkieHoldButton
                  userId={userId}
                  label="🎙️ Giữ nói bộ đàm cho cả đoàn (10s)"
                  onSent={(url, dur) => {
                    onSendConvoyVoice(url, dur);
                    onToast(`🎙️ Đã phát bộ đàm (${dur}s) tới cả đoàn!`);
                  }}
                  onError={(msg) => setError(msg)}
                />
              </View>

              {/* Members Roster */}
              <View style={{ gap: 8 }}>
                <Text style={styles.sectionLabel}>
                  Đội hình hiện tại ({activeTrip.members.length} xe)
                </Text>
                {activeTrip.members.map((m) => {
                  const isMe = m.user_id === userId;
                  const live = peerMap.get(m.user_id);
                  const speed = isMe
                    ? selfTelemetry?.speedKmh ?? 0
                    : live?.speed_kmh ?? null;
                  const dist =
                    !isMe && live && selfTelemetry
                      ? `${haversineKm(selfTelemetry.lat, selfTelemetry.lng, live.lat, live.lng).toFixed(1)} km`
                      : isMe
                        ? 'Bạn'
                        : '--';

                  return (
                    <View key={m.user_id} style={styles.memberRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.memberName}>
                          {m.role === 'host' ? '👑 Dẫn đoàn · ' : m.role === 'sweep' ? '🛡️ Chốt đoàn · ' : '🏍️ '}
                          {m.display_name}{' '}
                          <Text style={styles.memberUser}>@{m.username}</Text>
                        </Text>
                        <Text style={styles.memberSub}>
                          {m.sos_active ? `🆘 ${m.sos_note || 'Cần hỗ trợ!'}` : dist}
                          {live?.battery_level != null ? ` · 🔋${live.battery_level}%` : ''}
                        </Text>
                      </View>
                      {isHost && m.role !== 'host' && m.role !== 'sweep' ? (
                        <Pressable
                          style={styles.sweepBtn}
                          onPress={async () => {
                            try {
                              await setTripSweep(activeTrip.room.id, m.user_id);
                              await onTripChanged();
                              onToast(`🛡️ Đã chỉ định ${m.display_name} làm Chốt đoàn!`);
                            } catch (e: unknown) {
                              setError(e instanceof Error ? e.message : 'Lỗi chỉ định chốt đoàn.');
                            }
                          }}
                        >
                          <Text style={styles.sweepBtnText}>Chốt đoàn</Text>
                        </Pressable>
                      ) : null}
                      <Text style={styles.memberSpeed}>
                        {speed != null ? `${Math.round(speed)} km/h` : '--'}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {/* End / Leave Controls */}
              <View style={{ gap: 8, marginTop: 4 }}>
                {isHost ? (
                  <Pressable
                    style={[styles.dangerBtn, busy && { opacity: 0.6 }]}
                    onPress={() => handleLeaveOrEnd(true)}
                    disabled={busy}
                  >
                    {busy ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.dangerBtnText}>
                        🏁 Kết thúc chuyến đi &amp; Giải tán đoàn
                      </Text>
                    )}
                  </Pressable>
                ) : (
                  <Pressable
                    style={[styles.dangerBtn, busy && { opacity: 0.6 }]}
                    onPress={() => handleLeaveOrEnd(false)}
                    disabled={busy}
                  >
                    {busy ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.dangerBtnText}>🚪 Rời khỏi đoàn ngay</Text>
                    )}
                  </Pressable>
                )}
              </View>
            </ScrollView>
          ) : (
            /* ========== CREATE OR JOIN VIEW ========== */
            <View style={{ gap: 14 }}>
              <View style={styles.tabRow}>
                <Pressable
                  style={[styles.tabBtn, tab === 'create' && styles.tabBtnActive]}
                  onPress={() => {
                    setTab('create');
                    setScanningQr(false);
                    setError(null);
                  }}
                >
                  <Text style={[styles.tabText, tab === 'create' && styles.tabTextActive]}>
                    Tạo chuyến đi
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.tabBtn, tab === 'join' && styles.tabBtnActive]}
                  onPress={() => {
                    setTab('join');
                    setError(null);
                  }}
                >
                  <Text style={[styles.tabText, tab === 'join' && styles.tabTextActive]}>
                    Vào bằng PIN / QR
                  </Text>
                </Pressable>
              </View>

              {tab === 'create' ? (
                <View style={{ gap: 12 }}>
                  <View style={{ gap: 6 }}>
                    <Text style={styles.sectionLabel}>Tên chuyến đi</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="vd: Tour Cần Giờ, Phượt Đà Lạt..."
                      placeholderTextColor={colors.textMuted}
                      value={title}
                      onChangeText={setTitle}
                    />
                  </View>

                  <View style={{ gap: 6 }}>
                    <Text style={styles.sectionLabel}>Ngưỡng cảnh báo tách đoàn</Text>
                    <View style={styles.chipsRow}>
                      {ALERT_DISTANCES.map((opt) => (
                        <Pressable
                          key={opt.meters}
                          style={[
                            styles.distChip,
                            alertMeters === opt.meters && styles.distChipActive,
                          ]}
                          onPress={() => setAlertMeters(opt.meters)}
                        >
                          <Text
                            style={[
                              styles.distChipText,
                              alertMeters === opt.meters && styles.distChipTextActive,
                            ]}
                          >
                            &gt; {opt.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  <Pressable
                    style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
                    onPress={handleCreate}
                    disabled={busy}
                  >
                    {busy ? (
                      <ActivityIndicator color={colors.bgApp} />
                    ) : (
                      <Text style={styles.primaryBtnText}>🚀 Tạo phòng &amp; Sinh mã QR</Text>
                    )}
                  </Pressable>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  {scanningQr ? (
                    <View style={styles.qrScannerWrap}>
                      <CameraView
                        style={StyleSheet.absoluteFill}
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={({ data }) => {
                          if (!busy && data) {
                            const code = extractTripCode(data);
                            if (code.length === 6) {
                              handleJoin(code);
                            }
                          }
                        }}
                      />
                      <Pressable
                        style={styles.cancelScanBtn}
                        onPress={() => setScanningQr(false)}
                      >
                        <Text style={styles.cancelScanText}>✕ Hủy quét QR</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <>
                      <TextInput
                        style={[styles.input, styles.pinInput]}
                        placeholder="NHẬP MÃ 6 KÝ TỰ (VD: LG842K)"
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="characters"
                        maxLength={6}
                        value={joinCode}
                        onChangeText={(t) => setJoinCode(t.toUpperCase())}
                      />

                      <View style={styles.joinActionRow}>
                        <Pressable
                          style={[styles.primaryBtn, { flex: 1 }, busy && { opacity: 0.6 }]}
                          onPress={() => handleJoin(joinCode)}
                          disabled={busy}
                        >
                          {busy ? (
                            <ActivityIndicator color={colors.bgApp} />
                          ) : (
                            <Text style={styles.primaryBtnText}>Vào đoàn</Text>
                          )}
                        </Pressable>

                        <Pressable style={styles.qrScanBtn} onPress={openQrScanner}>
                          <Text style={styles.qrScanBtnText}>📷 Quét QR</Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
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
    alignItems: 'flex-start',
    gap: 10,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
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
  errorText: {
    color: colors.red,
    fontSize: 12,
    fontWeight: '700',
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: 'rgba(255, 107, 44, 0.22)',
    borderColor: colors.orange,
    borderWidth: 1,
  },
  tabText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  tabTextActive: {
    color: colors.orange,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  input: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.textPrimary,
    fontSize: 14,
  },
  pinInput: {
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 3,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  distChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
  },
  distChipActive: {
    backgroundColor: 'rgba(255, 107, 44, 0.18)',
    borderColor: colors.orange,
  },
  distChipText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  distChipTextActive: {
    color: colors.orange,
  },
  primaryBtn: {
    backgroundColor: colors.orange,
    borderRadius: radius.md,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: colors.bgApp,
    fontSize: 14.5,
    fontWeight: '800',
  },
  joinActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  qrScanBtn: {
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: 'rgba(34, 211, 238, 0.45)',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrScanBtnText: {
    color: colors.cyan,
    fontSize: 13.5,
    fontWeight: '800',
  },
  qrScannerWrap: {
    height: 250,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#000',
    borderWidth: 1,
    borderColor: colors.cyan,
  },
  cancelScanBtn: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    backgroundColor: 'rgba(6, 9, 16, 0.85)',
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  cancelScanText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  qrBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.bgCard,
    borderColor: 'rgba(255, 107, 44, 0.35)',
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
  },
  pinBox: {
    flex: 1,
    gap: 4,
  },
  pinLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  pinCode: {
    color: colors.orange,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 3,
  },
  pinHint: {
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
  pinMeta: {
    color: colors.cyan,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  walkieSection: {
    flexDirection: 'row',
  },
  convoyToolsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  shareLinkBtn: {
    flex: 1,
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: 'rgba(34, 211, 238, 0.45)',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  shareLinkText: {
    color: colors.cyan,
    fontSize: 12,
    fontWeight: '800',
  },
  meetupActionBtn: {
    backgroundColor: 'rgba(255, 107, 44, 0.16)',
    borderColor: colors.orange,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  meetupActionText: {
    color: colors.orange,
    fontSize: 12,
    fontWeight: '800',
  },
  destCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 107, 44, 0.12)',
    borderColor: 'rgba(255, 107, 44, 0.45)',
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 11,
  },
  destLabel: {
    color: colors.orange,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  destName: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 2,
  },
  destRouteBtn: {
    backgroundColor: colors.emerald,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  destRouteText: {
    color: colors.bgApp,
    fontSize: 11.5,
    fontWeight: '800',
  },
  sweepBtn: {
    backgroundColor: 'rgba(255, 107, 44, 0.14)',
    borderColor: 'rgba(255, 107, 44, 0.45)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 8,
  },
  sweepBtnText: {
    color: colors.orange,
    fontSize: 10.5,
    fontWeight: '700',
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 11,
  },
  memberName: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  memberUser: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '500',
  },
  memberSub: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
  },
  memberSpeed: {
    color: colors.cyan,
    fontSize: 13,
    fontWeight: '800',
  },
  dangerBtn: {
    backgroundColor: 'rgba(255, 46, 84, 0.2)',
    borderColor: 'rgba(255, 46, 84, 0.55)',
    borderWidth: 1,
    borderRadius: radius.md,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerBtnText: {
    color: '#FF7A92',
    fontSize: 13.5,
    fontWeight: '800',
  },
});

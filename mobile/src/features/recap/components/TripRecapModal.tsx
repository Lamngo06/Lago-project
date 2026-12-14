import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import ViewShot, { type ViewShotRef } from 'react-native-view-shot';
import {
  buildSampleRecap,
  computeTripStats,
  deleteTripRecap,
  fetchMyTripRecaps,
  formatDuration,
  saveTripRecapToServer,
} from '../services/recapService';
import { snapTrackToRoad } from '../../routing/services/routeService';
import { colors, radius } from '../../../shared/theme/tokens';
import type {
  GeoPhotoItem,
  RecordedTrackPoint,
  TripRecapItem,
} from '../../../shared/types/lago';
import { RecapCard916 } from './RecapCard916';

interface Props {
  visible: boolean;
  username?: string;
  sessionTrack: RecordedTrackPoint[];
  recentPhotos: GeoPhotoItem[];
  activeTripTitle?: string | null;
  activeTripRoomId?: string | null;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function TripRecapModal({
  visible,
  username,
  sessionTrack,
  recentPhotos,
  activeTripTitle,
  activeTripRoomId,
  onClose,
  onToast,
}: Props) {
  const [recaps, setRecaps] = useState<TripRecapItem[]>([]);
  const [selectedRecap, setSelectedRecap] = useState<TripRecapItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const posterRef = useRef<ViewShotRef>(null);

  const loadRecaps = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchMyTripRecaps();
      setRecaps(list);
    } catch {
      // Non-fatal if migration 0007 not run yet
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible) {
      loadRecaps();
    } else {
      setSelectedRecap(null);
    }
  }, [visible]);

  const liveStats = computeTripStats(sessionTrack);

  const handleSaveCurrentSession = async () => {
    if (sessionTrack.length < 2) {
      setError('Cần di chuyển ít nhất 2 điểm GPS để lưu hành trình (hoặc bấm Xem thẻ mẫu 9:16 bên dưới).');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const title =
        activeTripTitle ||
        `Hành trình ${new Date().getDate()}/${new Date().getMonth() + 1}`;
      // Snap recorded GPS points to real roads so Recap doesn't draw crow-flies lines
      const snappedCoords = await snapTrackToRoad(liveStats.routeCoords);
      await saveTripRecapToServer({
        title,
        stats: {
          ...liveStats,
          routeCoords: snappedCoords,
        },
        tripRoomId: activeTripRoomId,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const updated = await fetchMyTripRecaps();
      setRecaps(updated);
      if (updated.length > 0) setSelectedRecap(updated[0]);
      onToast('🏁 Đã lưu Thẻ hành trình mới!');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Không thể lưu hành trình.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteTripRecap(id);
      setRecaps((prev) => prev.filter((r) => r.id !== id));
      if (selectedRecap?.id === id) setSelectedRecap(null);
    } catch {
      setError('Không thể xóa thẻ hành trình.');
    }
  };

  const handleExportShare = async () => {
    if (!posterRef.current || exporting) return;
    setExporting(true);
    setError(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    try {
      const uri = await posterRef.current.capture?.();
      if (!uri) throw new Error('Không thể chụp ảnh thẻ Recap.');

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        onToast('Đã xuất ảnh 9:16 thành công!');
        return;
      }

      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Chia sẻ Lago Trip Recap 9:16',
      });
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : 'Không thể xuất ảnh 9:16. Đảm bảo máy đã cài bản .apk mới nhất.'
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Top Bar */}
        <View style={styles.header}>
          {selectedRecap ? (
            <Pressable style={styles.backBtn} onPress={() => setSelectedRecap(null)}>
              <Text style={styles.backBtnText}>‹ Nhật ký</Text>
            </Pressable>
          ) : (
            <Text style={styles.headerTitle}>🗺️ Nhật ký &amp; Trip Recap</Text>
          )}
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {/* ========== DETAIL VIEW: 9:16 SHAREABLE POSTER ========== */}
        {selectedRecap ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.posterScroll}
            showsVerticalScrollIndicator={false}
          >
            <ViewShot
              ref={posterRef}
              options={{
                format: 'png',
                quality: 1,
                fileName: `lago-recap-${Date.now()}`,
              }}
              style={{ width: '100%' }}
            >
              <RecapCard916 recap={selectedRecap} username={username} />
            </ViewShot>

            <Pressable
              style={[styles.shareBtn, exporting && { opacity: 0.65 }]}
              onPress={handleExportShare}
              disabled={exporting}
            >
              {exporting ? (
                <ActivityIndicator color={colors.bgApp} />
              ) : (
                <Text style={styles.shareBtnText}>
                  ↗ Xuất ảnh 9:16 · Chia sẻ TikTok / IG Story / Zalo
                </Text>
              )}
            </Pressable>
          </ScrollView>
        ) : (
          /* ========== LIST VIEW: LIVE SESSION + SAVED RECAPS ========== */
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.listScroll}
            showsVerticalScrollIndicator={false}
          >
            {/* Current Live Ride Summary Card */}
            <View style={styles.liveCard}>
              <Text style={styles.liveLabel}>HÀNH TRÌNH PHIÊN HIỆN TẠI</Text>
              <View style={styles.liveStatsRow}>
                <Text style={styles.liveStatItem}>
                  📍 <Text style={styles.liveVal}>{liveStats.distanceKm.toFixed(2)} km</Text>
                </Text>
                <Text style={styles.liveStatItem}>
                  🔥 Max <Text style={styles.liveVal}>{liveStats.maxSpeedKmh} km/h</Text>
                </Text>
                <Text style={styles.liveStatItem}>
                  ⏱ <Text style={styles.liveVal}>{sessionTrack.length} điểm</Text>
                </Text>
              </View>
              <Text style={styles.liveHint}>
                Hệ thống tự nhận diện chuyến đi khi di chuyển &gt; 5 km rồi dừng trên 30 phút, hoặc bạn có thể lưu thủ công ngay:
              </Text>

              <View style={styles.actionRow}>
                <Pressable
                  style={[styles.primaryBtn, { flex: 1 }, saving && { opacity: 0.6 }]}
                  onPress={handleSaveCurrentSession}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color={colors.bgApp} />
                  ) : (
                    <Text style={styles.primaryBtnText}>✨ Lưu chuyến đi này</Text>
                  )}
                </Pressable>

                <Pressable
                  style={styles.demoBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setSelectedRecap(buildSampleRecap(recentPhotos));
                  }}
                >
                  <Text style={styles.demoBtnText}>🎬 Mẫu 9:16</Text>
                </Pressable>
              </View>
            </View>

            {/* Saved Recaps List */}
            <Text style={styles.sectionLabel}>Chuyến đi đã lưu ({recaps.length})</Text>

            {loading ? (
              <ActivityIndicator color={colors.cyan} style={{ marginTop: 18 }} />
            ) : recaps.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  Chưa có thẻ hành trình nào được lưu. Bấm &quot;🎬 Mẫu 9:16&quot; ở trên để xem trước &amp; thử xuất ảnh chia sẻ lên TikTok / IG Story ngay!
                </Text>
              </View>
            ) : (
              recaps.map((item) => (
                <Pressable
                  key={item.id}
                  style={styles.recapRow}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setSelectedRecap(item);
                  }}
                >
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.recapRowTitle}>{item.title}</Text>
                    <Text style={styles.recapRowMeta}>
                      {item.distance_km.toFixed(1)} km · Max {Math.round(item.max_speed_kmh)} km/h ·{' '}
                      {formatDuration(item.duration_sec)} · 📸 {item.photos.length}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.delBtn}
                    onPress={() => handleDelete(item.id)}
                  >
                    <Text style={styles.delBtnText}>✕</Text>
                  </Pressable>
                </Pressable>
              ))
            )}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  backBtn: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  backBtnText: {
    color: colors.cyan,
    fontSize: 13,
    fontWeight: '700',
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
  errorText: {
    color: colors.red,
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 18,
    marginBottom: 8,
  },
  posterScroll: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    gap: 16,
    alignItems: 'center',
  },
  shareBtn: {
    width: '100%',
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.cyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareBtnText: {
    color: colors.bgApp,
    fontSize: 14,
    fontWeight: '800',
  },
  listScroll: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    gap: 14,
  },
  liveCard: {
    backgroundColor: colors.bgCard,
    borderColor: 'rgba(34, 211, 238, 0.35)',
    borderWidth: 1,
    borderRadius: 20,
    padding: 15,
    gap: 10,
  },
  liveLabel: {
    color: colors.cyan,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  liveStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  liveStatItem: {
    color: colors.textSecondary,
    fontSize: 12.5,
  },
  liveVal: {
    color: colors.textPrimary,
    fontWeight: '800',
  },
  liveHint: {
    color: colors.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  primaryBtn: {
    backgroundColor: colors.cyan,
    borderRadius: radius.md,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: colors.bgApp,
    fontSize: 13.5,
    fontWeight: '800',
  },
  demoBtn: {
    backgroundColor: 'rgba(255, 107, 44, 0.16)',
    borderColor: 'rgba(255, 107, 44, 0.5)',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoBtnText: {
    color: colors.orange,
    fontSize: 13,
    fontWeight: '800',
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  emptyCard: {
    backgroundColor: colors.bgSurface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 14,
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 19,
  },
  recapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 13,
  },
  recapRowTitle: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '800',
  },
  recapRowMeta: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  delBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,46,84,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  delBtnText: {
    color: colors.red,
    fontSize: 12,
    fontWeight: '800',
  },
});

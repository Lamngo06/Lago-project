import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { publishGeoPhoto, resolveLocationLabel } from '../services/photoService';
import { colors, radius, speedThresholds } from '../../../shared/theme/tokens';
import type { FilteredTelemetry, GeoPhotoItem } from '../../../shared/types/lago';

interface Props {
  visible: boolean;
  userId: string | null;
  tripRoomId?: string | null;
  telemetry: FilteredTelemetry | null;
  onClose: () => void;
  onPublished: (photo: GeoPhotoItem) => void;
}

export function CameraCaptureModal({
  visible,
  userId,
  tripRoomId = null,
  telemetry,
  onClose,
  onPublished,
}: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<'off' | 'on'>('off');
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [locationLabel, setLocationLabel] = useState('Đang lấy tên đường...');
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pre-resolve human-friendly street/district name when camera opens
  useEffect(() => {
    if (!visible) {
      setError(null);
      return;
    }
    if (!telemetry) {
      setLocationLabel('Đang bắt GPS...');
      return;
    }
    let cancelled = false;
    resolveLocationLabel(telemetry.lat, telemetry.lng).then((label) => {
      if (!cancelled) setLocationLabel(label);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, telemetry?.lat, telemetry?.lng]);

  const speedKmh = telemetry?.speedKmh ?? 0;
  const isMovingFast = speedKmh > speedThresholds.safetyNoticeKmh;
  const nowStr = new Date().toTimeString().slice(0, 5);
  const speedText = speedKmh < speedThresholds.stillMaxKmh ? '0 km/h · Đang dừng' : `${speedKmh} km/h`;

  const handleCapture = async () => {
    if (capturing || !cameraRef.current) return;
    if (!userId) {
      setError('Bạn cần đăng nhập để gửi Geo-Photo.');
      return;
    }
    if (!telemetry) {
      setError('Chưa bắt được tín hiệu GPS hiện tại. Chờ vài giây rồi thử lại.');
      return;
    }

    setCapturing(true);
    setError(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});

    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        skipProcessing: false,
      });

      if (!pic?.uri) {
        throw new Error('Không thể lấy ảnh từ camera.');
      }

      const published = await publishGeoPhoto({
        userId,
        localUri: pic.uri,
        lat: telemetry.lat,
        lng: telemetry.lng,
        speedKmh,
        showTelemetry,
        locationName: locationLabel,
        tripRoomId,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onPublished(published);
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Gửi ảnh thất bại. Kiểm tra mạng và thử lại.');
    } finally {
      setCapturing(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <Pressable style={styles.pillBtn} onPress={onClose} disabled={capturing}>
            <Text style={styles.pillText}>✕ Đóng</Text>
          </Pressable>

          <Pressable
            style={[styles.pillBtn, showTelemetry && styles.pillBtnActive]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setShowTelemetry((v) => !v);
            }}
          >
            <Text style={[styles.pillText, showTelemetry && styles.pillTextActive]}>
              🏷️ Telemetry: {showTelemetry ? 'BẬT' : 'TẮT'}
            </Text>
          </Pressable>
        </View>

        {/* Road Safety Notice if moving > 15 km/h */}
        {isMovingFast ? (
          <View style={styles.safetyBanner}>
            <Text style={styles.safetyText}>
              ⚠️ Đang di chuyển ({speedKmh} km/h) — Chỉ chụp khi là hành khách hoặc đã dừng xe an toàn
            </Text>
          </View>
        ) : null}

        {/* Camera Viewfinder */}
        <View style={styles.viewfinderWrap}>
          {!permission ? (
            <View style={styles.permCenter}>
              <ActivityIndicator color={colors.cyan} />
            </View>
          ) : !permission.granted ? (
            <View style={styles.permCenter}>
              <Text style={styles.permTitle}>Cần quyền Camera cho Geo-Photo</Text>
              <Text style={styles.permSub}>
                Lago chỉ chụp trực tiếp tại vị trí hiện tại (không lấy ảnh cũ từ thư viện) để đảm bảo khoảnh khắc thật.
              </Text>
              <Pressable style={styles.permBtn} onPress={requestPermission}>
                <Text style={styles.permBtnText}>Cấp quyền Camera</Text>
              </Pressable>
            </View>
          ) : (
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing={facing}
              flash={flash}
            />
          )}

          {/* Live Telemetry Watermark Preview */}
          {permission?.granted && showTelemetry ? (
            <View style={styles.watermarkPill}>
              <Text style={styles.watermarkText} numberOfLines={1}>
                {speedText} · {locationLabel} · {nowStr}
              </Text>
            </View>
          ) : null}

          {/* Camera quick tools (flash + flip) */}
          {permission?.granted ? (
            <View style={styles.camSideTools}>
              <Pressable
                style={styles.toolCircle}
                onPress={() => setFlash((f) => (f === 'off' ? 'on' : 'off'))}
              >
                <Text style={styles.toolIcon}>{flash === 'on' ? '⚡' : '🔦'}</Text>
              </Pressable>
              <Pressable
                style={styles.toolCircle}
                onPress={() => setFacing((c) => (c === 'back' ? 'front' : 'back'))}
              >
                <Text style={styles.toolIcon}>🔄</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {/* Bottom Shutter Bar */}
        <View style={styles.bottomBar}>
          <Text style={styles.hintText}>
            {capturing
              ? 'Đang nén & ghim Geo-Photo lên bản đồ...'
              : 'Chụp 1 chạm · Ghim lên bản đồ trong 24 giờ'}
          </Text>

          <Pressable
            style={[styles.shutterOuter, capturing && { opacity: 0.6 }]}
            onPress={handleCapture}
            disabled={capturing || !permission?.granted}
          >
            {capturing ? (
              <ActivityIndicator color={colors.bgApp} size="small" />
            ) : (
              <View style={styles.shutterInner} />
            )}
          </Pressable>

          <Text style={styles.authenticText}>
            🔒 Chụp trực tiếp tại tọa độ hiện tại · Không chọn thư viện
          </Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#04060A',
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 12,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 6,
  },
  pillBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  pillBtnActive: {
    backgroundColor: 'rgba(34, 211, 238, 0.18)',
    borderColor: colors.cyan,
  },
  pillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  pillTextActive: {
    color: colors.cyan,
  },
  safetyBanner: {
    backgroundColor: 'rgba(255, 107, 44, 0.2)',
    borderColor: 'rgba(255, 107, 44, 0.55)',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  safetyText: {
    color: '#FFC1A6',
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  viewfinderWrap: {
    flex: 1,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: colors.bgSurface,
    borderColor: colors.borderStrong,
    borderWidth: 1,
  },
  permCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 12,
  },
  permTitle: {
    color: colors.textPrimary,
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  permSub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  permBtn: {
    backgroundColor: colors.cyan,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: radius.md,
    marginTop: 4,
  },
  permBtnText: {
    color: colors.bgApp,
    fontWeight: '800',
    fontSize: 14,
  },
  watermarkPill: {
    position: 'absolute',
    left: 14,
    right: 64,
    bottom: 14,
    backgroundColor: 'rgba(6, 9, 16, 0.78)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  watermarkText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  camSideTools: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    gap: 8,
  },
  toolCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(6, 9, 16, 0.72)',
    borderColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolIcon: {
    fontSize: 18,
  },
  errorText: {
    color: colors.red,
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  bottomBar: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 4,
  },
  hintText: {
    color: colors.cyan,
    fontSize: 12,
    fontWeight: '700',
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
  },
  authenticText: {
    color: colors.textMuted,
    fontSize: 11,
  },
});

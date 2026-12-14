// Must be imported at top-level so TaskManager registers background GPS on OS wakeup
import './src/services/backgroundLocationTask';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CameraCaptureModal } from './src/components/CameraCaptureModal';
import { FriendsFeedModal } from './src/components/FriendsFeedModal';
import { GeoPhotoModal } from './src/components/GeoPhotoModal';
import { LagoMapView, type LagoMapHandle } from './src/components/LagoMapView';
import { MoreMenuModal } from './src/components/MoreMenuModal';
import { PeerDetailModal } from './src/components/PeerDetailModal';
import { RouteSearchModal } from './src/components/RouteSearchModal';
import { TripRecapModal } from './src/components/TripRecapModal';
import { TripRoomModal } from './src/components/TripRoomModal';
import { useLiveDeviceTelemetry } from './src/hooks/useLiveDeviceTelemetry';
import { useSupabaseSync } from './src/hooks/useSupabaseSync';
import { isSupabaseConfigured, supabase } from './src/lib/supabase';
import { AuthScreen } from './src/screens/AuthScreen';
import { ProfileSetupScreen } from './src/screens/ProfileSetupScreen';
import {
  setBackgroundSleepFlag,
  startBackgroundTracking,
  stopBackgroundTracking,
} from './src/services/backgroundLocationTask';
import { deleteMyAccount, updateMyPrivacyMode } from './src/services/lagoApi';
import {
  loadSavedSoloMyMap,
  saveSoloMyMap,
} from './src/services/myMapsService';
import { clusterGeoPhotos, type PhotoCluster } from './src/services/photoClustering';
import {
  fetchDrivingRoute,
  formatDurationMinutes,
  selectRouteOption,
  type ActiveNavigationRoute,
  type PlaceSearchResult,
  type RouteVehicleMode,
} from './src/services/routeService';
import { shouldRecordTrailPoint } from './src/services/telemetryFilter';
import {
  addTripWaypoint,
  computeConvoySpreadKm,
  detectConvoyAnomalies,
  setTripCustomMap,
  setTripDestination,
  toggleTripSos,
} from './src/services/tripService';
import { playWalkieAudio } from './src/services/walkieService';
import { useLagoStore } from './src/store/useLagoStore';
import { colors, radius } from './src/theme/tokens';
import type {
  CustomMyMapData,
  GeoPhotoItem,
  MyMapPin,
  PrivacyMode,
  RecordedTrackPoint,
  VisiblePeerLocation,
  WaypointType,
} from './src/types/lago';
import {
  pinLagoWidgetToHomeScreen,
  syncPhotoToHomeWidget,
} from './src/widget/widgetStorage';

const PRIVACY_LABELS: Record<PrivacyMode, { icon: string; title: string; badgeColor: string }> = {
  live: { icon: '🟢', title: 'Live · Chính xác', badgeColor: colors.emerald },
  blurred: { icon: '🟣', title: 'Blurred · ~750m', badgeColor: colors.purple },
  frozen: { icon: '🧊', title: 'Frozen · Đóng băng', badgeColor: colors.iceBlue },
  sleeping: { icon: '💤', title: 'Sleep · Ngắt GPS', badgeColor: colors.textMuted },
};

const QUICK_WAYPOINTS: Array<{ type: WaypointType; label: string }> = [
  { type: 'fuel', label: '⛽ Trạm xăng' },
  { type: 'rest', label: '☕ Quán nghỉ' },
  { type: 'hazard', label: '⚠️ Đường xấu' },
  { type: 'traffic', label: '🚦 Kẹt xe' },
];

function LagoHomeScreen({
  onRefreshCircle,
  onSendLiveEmoji,
  onNotifyNewGeoPhoto,
  onNotifyTripUpdate,
  onSendWalkieVoice,
}: {
  onRefreshCircle: () => Promise<void>;
  onSendLiveEmoji: (toUserId: string, emoji: string) => void;
  onNotifyNewGeoPhoto: (photoId: string) => void;
  onNotifyTripUpdate: (roomId: string) => void;
  onSendWalkieVoice: (opts: {
    toUserId?: string | null;
    tripRoomId?: string | null;
    audioUrl: string;
    durationSec: number;
  }) => void;
}) {
  const session = useLagoStore((s) => s.session);
  const profile = useLagoStore((s) => s.profile);
  const telemetry = useLagoStore((s) => s.telemetry);
  const batteryLevel = useLagoStore((s) => s.batteryLevel);
  const isCharging = useLagoStore((s) => s.isCharging);
  const privacyMode = useLagoStore((s) => s.privacyMode);
  const bgTrackingEnabled = useLagoStore((s) => s.bgTrackingEnabled);
  const offlineBufferedCount = useLagoStore((s) => s.offlineBufferedCount);
  const realtimeConnected = useLagoStore((s) => s.realtimeConnected);
  const incomingEmoji = useLagoStore((s) => s.incomingEmoji);
  const incomingWalkie = useLagoStore((s) => s.incomingWalkie);
  const friends = useLagoStore((s) => s.friends);
  const incomingRequests = useLagoStore((s) => s.incomingRequests);
  const peers = useLagoStore((s) => s.peers);
  const geoPhotos = useLagoStore((s) => s.geoPhotos);
  const activeTrip = useLagoStore((s) => s.activeTrip);
  const lastSyncedAt = useLagoStore((s) => s.lastSyncedAt);
  const setPrivacyMode = useLagoStore((s) => s.setPrivacyMode);
  const setProfile = useLagoStore((s) => s.setProfile);
  const setBgTrackingEnabled = useLagoStore((s) => s.setBgTrackingEnabled);
  const prependGeoPhoto = useLagoStore((s) => s.prependGeoPhoto);
  const updateGeoPhotoReactions = useLagoStore((s) => s.updateGeoPhotoReactions);
  const prependTripWaypoint = useLagoStore((s) => s.prependTripWaypoint);
  const setIncomingWalkie = useLagoStore((s) => s.setIncomingWalkie);

  const mapRef = useRef<LagoMapHandle>(null);
  const [sessionTrack, setSessionTrack] = useState<RecordedTrackPoint[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<VisiblePeerLocation | null>(null);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [tripOpen, setTripOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [routeSearchOpen, setRouteSearchOpen] = useState(false);
  const [routeModalTab, setRouteModalTab] = useState<'mymaps' | 'search'>('mymaps');
  const [soloMyMap, setSoloMyMap] = useState<CustomMyMapData | null>(null);
  const [vehicleMode, setVehicleMode] = useState<RouteVehicleMode>('motorcycle');
  const [activeRoute, setActiveRoute] = useState<ActiveNavigationRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [dismissedAlertKey, setDismissedAlertKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Restore saved solo Google My Maps overlay on startup
  useEffect(() => {
    loadSavedSoloMyMap().then((saved) => {
      if (saved) setSoloMyMap(saved);
    });
  }, []);

  const convoyMyMap = activeTrip?.room.custom_map ?? null;
  const activeMyMap = convoyMyMap ?? soloMyMap;
  const isConvoyMyMap = Boolean(convoyMyMap);

  const convoyAlerts = useMemo(
    () => detectConvoyAnomalies(activeTrip, session?.user?.id ?? null, telemetry, peers),
    [activeTrip, session?.user?.id, telemetry, peers]
  );
  const convoySpreadKm = useMemo(
    () => computeConvoySpreadKm(activeTrip, session?.user?.id ?? null, telemetry, peers),
    [activeTrip, session?.user?.id, telemetry, peers]
  );
  const sosMembers = useMemo(
    () => (activeTrip?.members ?? []).filter((m) => m.sos_active),
    [activeTrip]
  );
  const mySosActive = useMemo(
    () => sosMembers.some((m) => m.user_id === session?.user?.id),
    [sosMembers, session?.user?.id]
  );
  const primaryAlert = convoyAlerts[0] ?? null;
  const activeAlertKey = primaryAlert ? `${primaryAlert.user_id}_${primaryAlert.kind}` : null;

  // Cluster Geo-Photos taken within 5 meters into swipeable photo stacks
  const photoClusters: PhotoCluster[] = useMemo(
    () => clusterGeoPhotos(geoPhotos, 5),
    [geoPhotos]
  );

  const selectedClusterPhotos: GeoPhotoItem[] = useMemo(() => {
    if (!selectedClusterId) return [];
    const found = photoClusters.find((c) => c.id === selectedClusterId);
    return found ? found.photos : [];
  }, [photoClusters, selectedClusterId]);

  // Record filtered session track in memory ONLY for Trip Recap (not rendered on live map)
  useEffect(() => {
    if (!telemetry) return;

    setSessionTrack((prev) => {
      const last = prev.length > 0 ? { lat: prev[prev.length - 1].lat, lng: prev[prev.length - 1].lng } : null;
      if (
        !shouldRecordTrailPoint(last, {
          lat: telemetry.lat,
          lng: telemetry.lng,
          speedKmh: telemetry.speedKmh,
          accuracyM: telemetry.accuracyM,
        })
      ) {
        return prev;
      }
      const point: RecordedTrackPoint = {
        lat: telemetry.lat,
        lng: telemetry.lng,
        speedKmh: telemetry.speedKmh,
        timestampMs: telemetry.updatedAt,
      };
      const next = [...prev, point];
      return next.length > 600 ? next.slice(next.length - 600) : next;
    });
  }, [telemetry]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  const triggerToast = (msg: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    showToast(msg);
  };

  const handleRecenter = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (telemetry) {
      mapRef.current?.flyTo(telemetry.lng, telemetry.lat, 15.5);
    } else if (peers.length > 0) {
      mapRef.current?.flyTo(peers[0].lng, peers[0].lat, 14);
    } else {
      showToast('Đang bắt tín hiệu GPS...');
    }
  };

  const handleToggleBgTracking = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (bgTrackingEnabled) {
      await stopBackgroundTracking();
      setBgTrackingEnabled(false);
      showToast('Đã tắt chạy nền GPS');
    } else {
      const res = await startBackgroundTracking();
      if (res.ok) {
        setBgTrackingEnabled(true);
        showToast('🛰️ Đã bật chạy nền GPS tiết kiệm pin');
      } else {
        showToast(res.reason || 'Chưa cấp quyền chạy nền GPS.');
      }
    }
  };

  const handlePinWidget = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setMoreOpen(false);
    const ok = await pinLagoWidgetToHomeScreen();
    if (ok) {
      if (geoPhotos.length > 0) {
        syncPhotoToHomeWidget(geoPhotos[0], telemetry);
      }
      showToast('🧩 Đã mở hộp thoại ghim Lago Widget 2×2 ra Màn hình chính!');
    } else {
      showToast('Nhấn giữ màn hình chính Android → Tiện ích (Widgets) → chọn Lago');
    }
  };

  const handleSelectPrivacy = async (next: PrivacyMode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setPrivacyMode(next);
    await setBackgroundSleepFlag(next === 'sleeping');

    if (session?.user?.id && isSupabaseConfigured && next !== 'sleeping') {
      try {
        const updated = await updateMyPrivacyMode(session.user.id, next);
        setProfile(updated);
        showToast(`Server đã áp dụng → ${PRIVACY_LABELS[next].title}`);
      } catch {
        showToast('Lỗi đồng bộ quyền riêng tư lên server.');
      }
    } else {
      showToast(`Đã chuyển → ${PRIVACY_LABELS[next].title}`);
    }
  };

  const handleLocateFriend = (friendId: string) => {
    const found = peers.find((p) => p.user_id === friendId);
    if (!found) return;
    mapRef.current?.flyTo(found.lng, found.lat, 15.5);
    setSelectedPeer(found);
  };

  const handleStartRoute = async (
    dest: { lat: number; lng: number; name: string },
    modeOverride?: RouteVehicleMode
  ) => {
    if (!telemetry) {
      showToast('Chưa bắt được GPS hiện tại để dò đường.');
      return;
    }
    const mode = modeOverride ?? vehicleMode;
    setVehicleMode(mode);
    setRouteLoading(true);
    const modeLabel = mode === 'car' ? '🚗 Ô tô' : '🏍️ Xe máy';
    showToast(`${modeLabel} · Đang dò đường tới ${dest.name}...`);
    try {
      const route = await fetchDrivingRoute(
        { lat: telemetry.lat, lng: telemetry.lng },
        dest,
        mode
      );
      setActiveRoute(route);
      mapRef.current?.flyTo(dest.lng, dest.lat, 13.2);
      showToast(
        `${modeLabel} · ${route.distanceKm.toFixed(1)} km (~${formatDurationMinutes(route.durationMin)})${
          route.options.length > 1 ? ` · ${route.options.length} tuyến` : ''
        }`
      );
    } finally {
      setRouteLoading(false);
    }
  };

  const handleSwitchActiveRouteVehicle = async (nextMode: RouteVehicleMode) => {
    if (!activeRoute || nextMode === activeRoute.vehicleMode || routeLoading) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await handleStartRoute(
      {
        lat: activeRoute.destinationLat,
        lng: activeRoute.destinationLng,
        name: activeRoute.destinationName,
      },
      nextMode
    );
  };

  const handleSetConvoyDestination = async (place: PlaceSearchResult) => {
    if (!activeTrip) return;
    try {
      await setTripDestination(activeTrip.room.id, {
        name: place.name,
        lat: place.lat,
        lng: place.lng,
      });
      onNotifyTripUpdate(activeTrip.room.id);
      await onRefreshCircle();
      await handleStartRoute(place);
      showToast(`📍 Đã đặt Điểm tập kết chung: ${place.name}`);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Không thể đặt Điểm tập kết.');
    }
  };

  const handleSyncSoloMyMap = (map: CustomMyMapData) => {
    setSoloMyMap(map);
    saveSoloMyMap(map);
    if (map.center) {
      mapRef.current?.flyTo(map.center.lng, map.center.lat, 12.2);
    }
    showToast(
      `🗺️ Đã tải "${map.title}" (${map.lines.length} tuyến · ${map.pins.length} điểm)`
    );
  };

  const handleSyncConvoyMyMap = async (map: CustomMyMapData) => {
    if (!activeTrip) return;
    await setTripCustomMap(activeTrip.room.id, map);
    onNotifyTripUpdate(activeTrip.room.id);
    await onRefreshCircle();
    if (map.center) {
      mapRef.current?.flyTo(map.center.lng, map.center.lat, 12.2);
    }
    showToast(`🏍️ Đã đồng bộ "${map.title}" cho cả đoàn!`);
  };

  const handleClearMyMap = async (target: 'solo' | 'convoy') => {
    if (target === 'convoy' && activeTrip) {
      try {
        await setTripCustomMap(activeTrip.room.id, null);
        onNotifyTripUpdate(activeTrip.room.id);
        await onRefreshCircle();
        showToast('Đã gỡ cung Google My Maps khỏi phòng đoàn.');
      } catch (e: unknown) {
        showToast(e instanceof Error ? e.message : 'Không thể gỡ bản đồ đoàn.');
      }
    } else {
      setSoloMyMap(null);
      await saveSoloMyMap(null);
      showToast('Đã gỡ lớp Google My Maps cá nhân.');
    }
  };

  const handleSelectMyMapPin = (pin: MyMapPin) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    handleStartRoute({ lat: pin.lat, lng: pin.lng, name: pin.name });
  };

  const handleToggleMySos = async () => {
    if (!activeTrip) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    const nextSos = !mySosActive;
    try {
      await toggleTripSos(
        activeTrip.room.id,
        nextSos,
        nextSos ? 'Hỏng xe / Cần hỗ trợ' : undefined
      );
      onNotifyTripUpdate(activeTrip.room.id);
      await onRefreshCircle();
      showToast(
        nextSos
          ? '🆘 Đã phát cảnh báo Cần hỗ trợ tới toàn đoàn!'
          : '✅ Đã tắt cảnh báo hỗ trợ.'
      );
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Không thể gửi tín hiệu SOS.');
    }
  };

  const handleDropWaypoint = async (type: WaypointType, label: string) => {
    if (!activeTrip || !telemetry) {
      showToast('Chưa có tọa độ GPS để ghim điểm nóng.');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const wp = await addTripWaypoint(
        activeTrip.room.id,
        type,
        telemetry.lat,
        telemetry.lng
      );
      prependTripWaypoint(wp);
      onNotifyTripUpdate(activeTrip.room.id);
      showToast(`Đã ghim ${label} lên bản đồ đoàn!`);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Không thể ghim điểm cảnh báo.');
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await stopBackgroundTracking().catch(() => {});
    await supabase.auth.signOut();
  };

  const handleDeleteAccount = async () => {
    const uid = session?.user?.id;
    if (!uid) return;
    await stopBackgroundTracking().catch(() => {});
    await saveSoloMyMap(null);
    setSoloMyMap(null);
    await deleteMyAccount(uid);
  };

  const speedKmh = telemetry?.speedKmh ?? 0;
  const isHighSpeed = telemetry?.isHighSpeed ?? false;
  const privacyMeta = PRIVACY_LABELS[privacyMode];
  const initials = (profile?.display_name || 'B').slice(0, 2).toUpperCase();

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* 100% Full-Screen Dark-First Vector Map (MapLibre Native 60fps, zero live trail clutter) */}
      <LagoMapView
        ref={mapRef}
        selfInitials={initials}
        selfTelemetry={telemetry}
        selfBattery={batteryLevel}
        selfCharging={isCharging}
        selfPrivacy={privacyMode}
        peers={peers}
        photoClusters={photoClusters}
        waypoints={activeTrip?.waypoints ?? []}
        activeRoute={activeRoute}
        convoyDestination={activeTrip?.room.destination ?? null}
        customMyMap={activeMyMap}
        onSelectPeer={(peer) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          setSelectedPeer(peer);
        }}
        onSelectPhotoCluster={(cluster) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          setSelectedClusterId(cluster.id);
        }}
        onSelectWaypoint={(wp) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          showToast(`📍 ${wp.creator_name} vừa báo điểm nóng tại đây`);
        }}
        onSelectDestination={(dest) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          handleStartRoute(dest);
        }}
        onSelectMyMapPin={handleSelectMyMapPin}
      />

      {/* Floating Overlay HUD & Thumb-Zone UI (pointerEvents="box-none" lets map pan freely) */}
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        {/* Top Floating HUD */}
        <View style={styles.topHud} pointerEvents="box-none">
          <Pressable
            style={styles.modePill}
            onPress={() => {
              if (isSupabaseConfigured) setFriendsOpen(true);
            }}
          >
            <View style={[styles.statusDot, { backgroundColor: privacyMeta.badgeColor }]} />
            <Text style={styles.modePillText}>
              {profile
                ? `@${profile.username} · ${peers.length}/${friends.length} online`
                : 'LAGO · Dark Map'}
            </Text>
          </Pressable>

          <View style={styles.topRightRow}>
            <Pressable
              style={[styles.iconPill, activeMyMap && { borderColor: '#FBBF24' }]}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setRouteModalTab('mymaps');
                setRouteSearchOpen(true);
              }}
            >
              <Text style={styles.privacyShortcutIcon}>{activeMyMap ? '🗺️' : '🧭'}</Text>
            </Pressable>
            <Pressable style={styles.iconPill} onPress={handleRecenter}>
              <Text style={styles.iconPillText}>⌖</Text>
            </Pressable>
            <Pressable
              style={styles.iconPill}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onRefreshCircle();
                showToast('Đã làm mới vị trí bạn bè');
              }}
            >
              <Text style={styles.iconPillText}>↻</Text>
            </Pressable>
            <Pressable
              style={styles.iconPill}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setMoreOpen(true);
              }}
            >
              <Text style={styles.privacyShortcutIcon}>{privacyMeta.icon}</Text>
            </Pressable>
          </View>
        </View>

        {/* Compact Synced Google My Maps Banner */}
        {activeMyMap && !activeRoute ? (
          <Pressable
            style={styles.myMapPillBanner}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setRouteModalTab('mymaps');
              setRouteSearchOpen(true);
            }}
          >
            <Text style={styles.myMapPillText} numberOfLines={1}>
              🗺️ {activeMyMap.title} · {activeMyMap.lines.length} tuyến · {activeMyMap.pins.length} điểm
            </Text>
            <Text style={styles.myMapPillAction}>Chi tiết ›</Text>
          </Pressable>
        ) : null}

        {/* Active Navigation Road Route Banner (Motorbike / Car + Route Alternatives) */}
        {activeRoute ? (
          <View
            style={[
              styles.routeBanner,
              activeRoute.vehicleMode === 'car' && styles.routeBannerCar,
            ]}
          >
            <View style={styles.routeTopRow}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.routeBannerTitle,
                    activeRoute.vehicleMode === 'car' && { color: '#38BDF8' },
                  ]}
                  numberOfLines={1}
                >
                  {activeRoute.vehicleMode === 'car' ? '🚗' : '🏍️'}{' '}
                  {activeRoute.distanceKm.toFixed(1)} km · ~{formatDurationMinutes(activeRoute.durationMin)}
                  {activeRoute.options[activeRoute.selectedIndex]?.hasHighway
                    ? ' · Có cao tốc'
                    : activeRoute.vehicleMode === 'motorcycle'
                      ? ' · Tránh cao tốc'
                      : ''}
                </Text>
                <Text style={styles.routeBannerSub} numberOfLines={1}>
                  Tới {activeRoute.destinationName}
                </Text>
              </View>
              <Pressable
                style={styles.routeClearBtn}
                onPress={() => setActiveRoute(null)}
              >
                <Text style={styles.routeClearText}>✕ Tắt</Text>
              </Pressable>
            </View>

            {/* 1-Tap Vehicle Mode & Alternative Routes Switcher */}
            <View style={styles.routeControlsRow}>
              <View style={styles.routeModeToggle}>
                <Pressable
                  style={[
                    styles.routeModePill,
                    activeRoute.vehicleMode === 'motorcycle' && styles.routeModePillMoto,
                  ]}
                  onPress={() => handleSwitchActiveRouteVehicle('motorcycle')}
                  disabled={routeLoading}
                >
                  <Text style={styles.routeModeText}>🏍️ Xe máy</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.routeModePill,
                    activeRoute.vehicleMode === 'car' && styles.routeModePillCar,
                  ]}
                  onPress={() => handleSwitchActiveRouteVehicle('car')}
                  disabled={routeLoading}
                >
                  <Text style={styles.routeModeText}>🚗 Ô tô</Text>
                </Pressable>
              </View>

              {activeRoute.options.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6 }}
                >
                  {activeRoute.options.map((opt, idx) => {
                    const active = idx === activeRoute.selectedIndex;
                    return (
                      <Pressable
                        key={opt.id}
                        style={[
                          styles.routeAltPill,
                          active && styles.routeAltPillActive,
                        ]}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          setActiveRoute(selectRouteOption(activeRoute, idx));
                        }}
                      >
                        <Text
                          style={[
                            styles.routeAltText,
                            active && styles.routeAltTextActive,
                          ]}
                        >
                          {opt.label} · {opt.distanceKm}km ({formatDurationMinutes(opt.durationMin)})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Active Convoy Mode Banner (M7 / Convoy Pro) */}
        {activeTrip ? (
          <Pressable
            style={styles.convoyBanner}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setTripOpen(true);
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
                {activeTrip.room.destination ? ` · 📍 ${activeTrip.room.destination.name}` : ' · Chạm gửi link Zalo / QR'}
              </Text>
            </View>
            <Text style={styles.convoyChevron}>›</Text>
          </Pressable>
        ) : null}

        {/* SOS Emergency Banner (Hỏng xe / Cần hỗ trợ) */}
        {sosMembers.length > 0 ? (
          <View style={styles.sosBanner}>
            <Text style={styles.sosText} numberOfLines={2}>
              🆘 {sosMembers[0].display_name}: {sosMembers[0].sos_note || 'Cần hỗ trợ / Kiểm tra xe!'}
            </Text>
            {sosMembers[0].user_id !== session?.user?.id ? (
              <Pressable
                style={styles.sosRouteBtn}
                onPress={() => {
                  const targetPeer = peers.find((p) => p.user_id === sosMembers[0].user_id);
                  if (targetPeer) {
                    handleStartRoute({
                      lat: targetPeer.lat,
                      lng: targetPeer.lng,
                      name: `Hỗ trợ ${targetPeer.display_name}`,
                    });
                  }
                }}
              >
                <Text style={styles.sosRouteText}>🧭 Dò đường</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {/* Convoy Separation / Unusual Stop Alert Banner */}
        {primaryAlert && activeAlertKey !== dismissedAlertKey ? (
          <View style={styles.alertBanner}>
            <Text style={styles.alertText}>⚠️ {primaryAlert.message}</Text>
            <Pressable onPress={() => setDismissedAlertKey(activeAlertKey)}>
              <Text style={styles.alertClose}>✕</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Incoming Walkie-Talkie Voice Banner */}
        {incomingWalkie ? (
          <View style={styles.walkieBanner}>
            <Pressable
              style={styles.walkiePlayArea}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                playWalkieAudio(incomingWalkie.audio_url);
              }}
            >
              <Text style={styles.walkieBannerText} numberOfLines={1}>
                🔊 {incomingWalkie.from_name} nói ({incomingWalkie.duration_sec}s) · ▶ Phát ngay
              </Text>
            </Pressable>
            <Pressable onPress={() => setIncomingWalkie(null)}>
              <Text style={styles.alertClose}>✕</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Incoming Live Emoji Notification */}
        {incomingEmoji ? (
          <View style={styles.emojiBanner}>
            <Text style={styles.emojiBannerText}>
              {incomingEmoji.emoji} {incomingEmoji.from_name} vừa thả cảm xúc cho bạn!
            </Text>
          </View>
        ) : null}

        {/* Optional Floating Toast */}
        {toastMessage ? (
          <Pressable style={styles.toastBanner} onPress={() => setToastMessage(null)}>
            <Text style={styles.toastText}>{toastMessage}</Text>
          </Pressable>
        ) : null}

        {/* Spacer pushes telemetry + dock into Thumb-Zone (bottom 1/3) */}
        <View style={{ flex: 1 }} pointerEvents="none" />

        {/* Quick Waypoints + 1-Tap SOS Strip (visible when in an active Convoy / Trip Room) */}
        {activeTrip ? (
          <View style={styles.waypointsStrip}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              <Pressable
                style={[styles.wpChip, mySosActive ? styles.sosChipActive : styles.sosChip]}
                onPress={handleToggleMySos}
              >
                <Text style={styles.wpChipText}>
                  {mySosActive ? '✅ Đang báo hỗ trợ (Tắt)' : '🔧 Hỏng xe / Hỗ trợ'}
                </Text>
              </Pressable>
              {QUICK_WAYPOINTS.map((wp) => (
                <Pressable
                  key={wp.type}
                  style={styles.wpChip}
                  onPress={() => handleDropWaypoint(wp.type, wp.label)}
                >
                  <Text style={styles.wpChipText}>{wp.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Quick 24h Geo-Photos Strip (clustered within 5m; tap to flip cards!) */}
        {photoClusters.length > 0 ? (
          <View style={styles.photoStripWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.photoStripContent}
            >
              {photoClusters.slice(0, 12).map((cluster) => {
                const cover = cluster.photos[0];
                const stackCount = cluster.photos.length;
                return (
                  <Pressable
                    key={cluster.id}
                    style={styles.photoStripSlot}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      setSelectedClusterId(cluster.id);
                    }}
                  >
                    {stackCount > 1 ? <View style={styles.photoStripBackCard} /> : null}
                    <View style={styles.photoStripItem}>
                      <Image
                        source={{ uri: cover.thumb_url }}
                        style={styles.photoStripImg}
                        resizeMode="cover"
                      />
                      <View style={styles.photoStripBadge}>
                        <Text style={styles.photoStripBadgeText} numberOfLines={1}>
                          {`${(cover.sender_name || 'B').slice(0, 2).toUpperCase()}${stackCount > 1 ? ` ×${stackCount}` : ''}`}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Self Telemetry Bar */}
        <View style={styles.selfTelemetryBar}>
          <View style={[styles.speedBox, isHighSpeed && styles.speedBoxHigh]}>
            <Text style={[styles.speedNumber, isHighSpeed && styles.speedNumberHigh]}>
              {privacyMode === 'live' ? speedKmh : '--'}
            </Text>
            <Text style={styles.speedUnit}>km/h</Text>
          </View>
          <View style={styles.selfMeta}>
            <Text style={styles.selfPrimaryText} numberOfLines={1}>
              {privacyMeta.icon} {privacyMeta.title}
            </Text>
            <Text style={styles.selfSecondaryText} numberOfLines={1}>
              {isHighSpeed
                ? '🔥 Tốc độ cao (> 60 km/h)'
                : `${realtimeConnected ? '⚡ Realtime' : '⏳ Offline'}${
                    bgTrackingEnabled ? ' · 🛰️ Nền' : ''
                  }${offlineBufferedCount > 0 ? ` · Đệm ${offlineBufferedCount}` : ''}${
                    lastSyncedAt
                      ? ` · ${new Date(lastSyncedAt).toTimeString().slice(0, 5)}`
                      : ''
                  } · ${isCharging ? '⚡' : '🔋'}${batteryLevel ?? '--'}%`}
            </Text>
          </View>
        </View>

        {/* Thumb-Zone Dock */}
        <View style={styles.thumbDock}>
          <Pressable
            style={styles.dockBtn}
            onPress={() => {
              if (!isSupabaseConfigured) {
                triggerToast('Điền mobile/.env Supabase để mở Vòng tròn bạn bè');
                return;
              }
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setFriendsOpen(true);
            }}
          >
            <View>
              <Text style={styles.dockIcon}>👥</Text>
              {incomingRequests.length > 0 ? <View style={styles.badgeDot} /> : null}
            </View>
            <Text style={styles.dockLabel}>Bạn bè</Text>
          </Pressable>

          <Pressable
            style={styles.dockBtn}
            onPress={() => {
              if (!isSupabaseConfigured || !session?.user?.id) {
                triggerToast('Đăng nhập Supabase để tạo/vào phòng lập đoàn');
                return;
              }
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setTripOpen(true);
            }}
          >
            <View>
              <Text style={styles.dockIcon}>🏍️</Text>
              {activeTrip ? <View style={styles.convoyDot} /> : null}
            </View>
            <Text style={[styles.dockLabel, activeTrip && { color: colors.orange }]}>
              {activeTrip ? 'Đang đoàn' : 'Lập đoàn'}
            </Text>
          </Pressable>

          <Pressable
            style={styles.shutterBtn}
            onPress={() => {
              if (!isSupabaseConfigured || !session?.user?.id) {
                triggerToast('Đăng nhập Supabase để chụp & ghim Geo-Photo');
                return;
              }
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              setCameraOpen(true);
            }}
          >
            <View style={styles.shutterInner} />
          </Pressable>

          <Pressable
            style={styles.dockBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setRecapOpen(true);
            }}
          >
            <Text style={styles.dockIcon}>🗺️</Text>
            <Text style={styles.dockLabel}>Recap</Text>
          </Pressable>

          <Pressable
            style={styles.dockBtn}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setMoreOpen(true);
            }}
          >
            <Text style={styles.dockIcon}>☰</Text>
            <Text style={styles.dockLabel}>Xem thêm</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {/* Modals */}
      <FriendsFeedModal
        visible={friendsOpen}
        onClose={() => setFriendsOpen(false)}
        onChanged={onRefreshCircle}
        onOpenCamera={() => setCameraOpen(true)}
        onLocateFriend={handleLocateFriend}
        onLocatePhoto={(p) => mapRef.current?.flyTo(p.lng, p.lat, 16)}
        onReactNotify={(p, emoji) => {
          showToast(`Đã thả ${emoji} lên ảnh của ${p.sender_name}`);
          if (p.sender_id !== session?.user?.id) {
            onSendLiveEmoji(p.sender_id, emoji);
          }
        }}
        onSendVoice={(toUserId, displayName, audioUrl, durationSec) => {
          onSendWalkieVoice({ toUserId, audioUrl, durationSec });
          showToast(`🎙️ Đã gửi bộ đàm (${durationSec}s) tới ${displayName}`);
        }}
        onToast={showToast}
      />

      <MoreMenuModal
        visible={moreOpen}
        profile={profile}
        currentPrivacy={privacyMode}
        bgTrackingEnabled={bgTrackingEnabled}
        isSignedIn={Boolean(session)}
        onSelectPrivacy={handleSelectPrivacy}
        onToggleBgTracking={handleToggleBgTracking}
        onPinWidget={handlePinWidget}
        onSignOut={handleSignOut}
        onDeleteAccount={handleDeleteAccount}
        onClose={() => setMoreOpen(false)}
      />

      <PeerDetailModal
        peer={selectedPeer}
        userId={session?.user?.id ?? null}
        selfTelemetry={telemetry}
        onClose={() => setSelectedPeer(null)}
        onFocusMap={(p) => {
          mapRef.current?.flyTo(p.lng, p.lat, 16);
          setSelectedPeer(null);
        }}
        onRouteToPeer={(p) => {
          setSelectedPeer(null);
          handleStartRoute({ lat: p.lat, lng: p.lng, name: p.display_name });
        }}
        onSendEmoji={(p, emoji) => {
          onSendLiveEmoji(p.user_id, emoji);
          showToast(`Đã gửi ${emoji} tới ${p.display_name}`);
          setSelectedPeer(null);
        }}
        onSendVoice={(p, audioUrl, durationSec) => {
          onSendWalkieVoice({ toUserId: p.user_id, audioUrl, durationSec });
          showToast(`🎙️ Đã gửi bộ đàm (${durationSec}s) tới ${p.display_name}`);
          setSelectedPeer(null);
        }}
        onVoiceError={(msg) => showToast(msg)}
      />

      <TripRoomModal
        visible={tripOpen}
        userId={session?.user?.id ?? null}
        activeTrip={activeTrip}
        selfTelemetry={telemetry}
        peers={peers}
        onClose={() => setTripOpen(false)}
        onTripChanged={onRefreshCircle}
        onTripEnded={() => setRecapOpen(true)}
        onOpenDestinationPicker={() => {
          setRouteModalTab('search');
          setRouteSearchOpen(true);
        }}
        onOpenMyMapsSync={() => {
          setRouteModalTab('mymaps');
          setRouteSearchOpen(true);
        }}
        onRouteToDestination={() => {
          if (activeTrip?.room.destination) {
            handleStartRoute(activeTrip.room.destination);
          }
        }}
        onSendConvoyVoice={(audioUrl, durationSec) => {
          if (activeTrip) {
            onSendWalkieVoice({
              tripRoomId: activeTrip.room.id,
              audioUrl,
              durationSec,
            });
          }
        }}
        onToast={showToast}
      />

      <RouteSearchModal
        visible={routeSearchOpen}
        initialTab={routeModalTab}
        isConvoyHost={Boolean(activeTrip && activeTrip.room.host_id === session?.user?.id)}
        hasActiveConvoy={Boolean(activeTrip)}
        vehicleMode={vehicleMode}
        activeMyMap={activeMyMap}
        isConvoyMyMap={isConvoyMyMap}
        onChangeVehicleMode={setVehicleMode}
        onClose={() => setRouteSearchOpen(false)}
        onRouteToPlace={(place, mode) => handleStartRoute(place, mode)}
        onSetConvoyDestination={handleSetConvoyDestination}
        onSyncSoloMyMap={handleSyncSoloMyMap}
        onSyncConvoyMyMap={handleSyncConvoyMyMap}
        onClearMyMap={handleClearMyMap}
        onFocusPin={(pin) => {
          mapRef.current?.flyTo(pin.lng, pin.lat, 15.5);
          showToast(`📌 ${pin.name}`);
        }}
      />

      <TripRecapModal
        visible={recapOpen}
        username={profile?.username}
        sessionTrack={sessionTrack}
        recentPhotos={geoPhotos}
        activeTripTitle={activeTrip?.room.title ?? null}
        activeTripRoomId={activeTrip?.room.id ?? null}
        onClose={() => setRecapOpen(false)}
        onToast={showToast}
      />

      <CameraCaptureModal
        visible={cameraOpen}
        userId={session?.user?.id ?? null}
        tripRoomId={activeTrip?.room.id ?? null}
        telemetry={telemetry}
        onClose={() => setCameraOpen(false)}
        onPublished={(newPhoto) => {
          prependGeoPhoto(newPhoto);
          onNotifyNewGeoPhoto(newPhoto.id);
          syncPhotoToHomeWidget(newPhoto, telemetry);
          mapRef.current?.flyTo(newPhoto.lng, newPhoto.lat, 15.5);
          showToast('📸 Đã ghim Geo-Photo lên Bản đồ + Home Screen Widget!');
        }}
      />

      <GeoPhotoModal
        photos={selectedClusterPhotos}
        visible={selectedClusterPhotos.length > 0}
        selfTelemetry={telemetry}
        onClose={() => setSelectedClusterId(null)}
        onFocusMap={(p) => {
          mapRef.current?.flyTo(p.lng, p.lat, 16);
          setSelectedClusterId(null);
        }}
        onReactionsUpdated={updateGeoPhotoReactions}
        onReactNotify={(p, emoji) => {
          showToast(`Đã thả ${emoji} lên ảnh của ${p.sender_name}`);
          if (p.sender_id !== session?.user?.id) {
            onSendLiveEmoji(p.sender_id, emoji);
          }
        }}
      />
    </View>
  );
}

function LagoRoot() {
  useLiveDeviceTelemetry();
  const {
    refreshCircle,
    sendLiveEmoji,
    notifyNewGeoPhoto,
    notifyTripUpdate,
    sendWalkieVoice,
  } = useSupabaseSync();

  const authReady = useLagoStore((s) => s.authReady);
  const profileLoaded = useLagoStore((s) => s.profileLoaded);
  const session = useLagoStore((s) => s.session);
  const profile = useLagoStore((s) => s.profile);

  if (isSupabaseConfigured) {
    if (!authReady || (session && !profileLoaded)) {
      return (
        <View style={styles.loadingScreen}>
          <Text style={styles.splashBrand}>⚡ LAGO</Text>
          <ActivityIndicator size="small" color={colors.cyan} style={{ marginTop: 12 }} />
        </View>
      );
    }
    if (!session) {
      return <AuthScreen />;
    }
    if (!profile) {
      return <ProfileSetupScreen />;
    }
  }

  return (
    <LagoHomeScreen
      onRefreshCircle={refreshCircle}
      onSendLiveEmoji={sendLiveEmoji}
      onNotifyNewGeoPhoto={notifyNewGeoPhoto}
      onNotifyTripUpdate={notifyTripUpdate}
      onSendWalkieVoice={sendWalkieVoice}
    />
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <LagoRoot />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: colors.bgApp,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashBrand: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 3,
  },
  overlay: {
    flex: 1,
    paddingHorizontal: 14,
  },
  topHud: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(11, 15, 25, 0.88)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  modePillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  iconPill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(11, 15, 25, 0.88)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillText: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  privacyShortcutIcon: {
    fontSize: 14,
  },
  signOutPill: {
    backgroundColor: 'rgba(40, 12, 22, 0.88)',
    borderColor: 'rgba(255, 46, 84, 0.45)',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  signOutText: {
    color: '#FF7A92',
    fontSize: 11.5,
    fontWeight: '700',
  },
  toastBanner: {
    alignSelf: 'center',
    marginTop: 10,
    backgroundColor: 'rgba(10, 16, 28, 0.92)',
    borderColor: 'rgba(34, 211, 238, 0.5)',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  toastText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  emojiBanner: {
    alignSelf: 'center',
    marginTop: 10,
    backgroundColor: 'rgba(244, 114, 182, 0.22)',
    borderColor: '#F472B6',
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  emojiBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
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
  routeBanner: {
    marginTop: 10,
    gap: 8,
    backgroundColor: 'rgba(6, 32, 26, 0.95)',
    borderColor: colors.emerald,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  myMapPillBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(34, 24, 6, 0.92)',
    borderColor: 'rgba(251, 191, 36, 0.6)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  myMapPillText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 11.5,
    fontWeight: '700',
  },
  myMapPillAction: {
    color: '#FBBF24',
    fontSize: 11.5,
    fontWeight: '800',
  },
  routeBannerCar: {
    backgroundColor: 'rgba(8, 28, 44, 0.95)',
    borderColor: '#38BDF8',
  },
  routeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  routeBannerTitle: {
    color: '#34D399',
    fontSize: 13,
    fontWeight: '800',
  },
  routeBannerSub: {
    color: colors.textPrimary,
    fontSize: 11.5,
  },
  routeControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  routeModeToggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: radius.pill,
    padding: 2,
    gap: 2,
  },
  routeModePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  routeModePillMoto: {
    backgroundColor: 'rgba(16, 185, 129, 0.32)',
  },
  routeModePillCar: {
    backgroundColor: 'rgba(56, 189, 248, 0.32)',
  },
  routeModeText: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  routeAltPill: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  routeAltPillActive: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderColor: '#FFFFFF',
  },
  routeAltText: {
    color: colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '700',
  },
  routeAltTextActive: {
    color: colors.textPrimary,
  },
  routeClearBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  routeClearText: {
    color: colors.textPrimary,
    fontSize: 11,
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
  sosChip: {
    backgroundColor: 'rgba(255, 46, 84, 0.2)',
    borderColor: colors.red,
  },
  sosChipActive: {
    backgroundColor: colors.red,
    borderColor: '#FFFFFF',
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
  walkieBanner: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(8, 34, 48, 0.94)',
    borderColor: colors.cyan,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  walkiePlayArea: {
    flex: 1,
  },
  walkieBannerText: {
    color: '#CFFAFE',
    fontSize: 12,
    fontWeight: '800',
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
  convoyDot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.orange,
  },
  photoStripWrap: {
    marginBottom: 10,
  },
  photoStripContent: {
    gap: 12,
    paddingHorizontal: 4,
    paddingTop: 4,
  },
  photoStripSlot: {
    width: 60,
    height: 60,
  },
  photoStripBackCard: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 15,
    backgroundColor: '#1E293B',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.6)',
    transform: [{ rotate: '8deg' }, { translateX: 4 }, { translateY: -3 }],
  },
  photoStripItem: {
    width: 58,
    height: 58,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    backgroundColor: colors.bgSurface,
  },
  photoStripImg: {
    width: '100%',
    height: '100%',
  },
  photoStripBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    backgroundColor: 'rgba(6, 9, 16, 0.85)',
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  photoStripBadgeText: {
    color: colors.cyan,
    fontSize: 9,
    fontWeight: '800',
  },
  selfTelemetryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(10, 14, 24, 0.9)',
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  speedBox: {
    minWidth: 84,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: 'rgba(34, 211, 238, 0.35)',
    borderWidth: 1,
  },
  speedBoxHigh: {
    backgroundColor: 'rgba(255, 46, 84, 0.24)',
    borderColor: colors.red,
  },
  speedNumber: {
    color: colors.cyan,
    fontSize: 24,
    fontWeight: '800',
  },
  speedNumberHigh: {
    color: colors.red,
  },
  speedUnit: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  selfMeta: {
    flex: 1,
    gap: 2,
  },
  selfPrimaryText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  selfSecondaryText: {
    color: colors.textSecondary,
    fontSize: 11.5,
  },
  thumbDock: {
    height: 74,
    backgroundColor: colors.bgDock,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
    marginBottom: 8,
  },
  dockBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 54,
  },
  dockIcon: {
    fontSize: 19,
  },
  badgeDot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.red,
  },
  dockLabel: {
    color: colors.textSecondary,
    fontSize: 10.5,
    fontWeight: '600',
  },
  shutterBtn: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ translateY: -10 }],
  },
  shutterInner: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
  },
});

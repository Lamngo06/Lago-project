// Must be imported at top-level so TaskManager registers background GPS on OS wakeup
import './src/features/map/services/backgroundLocationTask';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AuthScreen } from './src/features/auth/screens/AuthScreen';
import { ProfileSetupScreen } from './src/features/auth/screens/ProfileSetupScreen';
import {
  ConvoyQuickStrip,
  ConvoyTopBanners,
} from './src/features/convoy/components/ConvoyHudOverlay';
import { TripRoomModal } from './src/features/convoy/components/TripRoomModal';
import {
  addTripWaypoint,
  computeConvoySpreadKm,
  detectConvoyAnomalies,
  setTripCustomMap,
  setTripDestination,
  toggleTripSos,
} from './src/features/convoy/services/tripService';
import { playWalkieAudio } from './src/features/convoy/services/walkieService';
import { LagoMapView, type LagoMapHandle } from './src/features/map/components/LagoMapView';
import {
  LiveNotificationBanners,
  MapRightFabs,
  MapTopHud,
} from './src/features/map/components/MapTopHud';
import { PeerDetailModal } from './src/features/map/components/PeerDetailModal';
import { TelemetryDock } from './src/features/map/components/TelemetryDock';
import { useLiveDeviceTelemetry } from './src/features/map/hooks/useLiveDeviceTelemetry';
import {
  setBackgroundDisabledByUser,
  setBackgroundSleepFlag,
  startBackgroundTracking,
  stopBackgroundTracking,
} from './src/features/map/services/backgroundLocationTask';
import { shouldRecordTrailPoint } from './src/features/map/services/telemetryFilter';
import { CameraCaptureModal } from './src/features/photos/components/CameraCaptureModal';
import { FriendsFeedModal } from './src/features/photos/components/FriendsFeedModal';
import { GeoPhotoModal } from './src/features/photos/components/GeoPhotoModal';
import { PhotoClusterStrip } from './src/features/photos/components/PhotoClusterStrip';
import { clusterGeoPhotos, type PhotoCluster } from './src/features/photos/services/photoClustering';
import {
  pinLagoWidgetToHomeScreen,
  syncPhotoToHomeWidget,
} from './src/features/photos/widget/widgetStorage';
import { TripRecapModal } from './src/features/recap/components/TripRecapModal';
import { ActiveRouteBanner } from './src/features/routing/components/ActiveRouteBanner';
import { RouteSearchModal } from './src/features/routing/components/RouteSearchModal';
import {
  loadSavedSoloMyMap,
  saveSoloMyMap,
  snapMyMapToOsmRoads,
} from './src/features/routing/services/myMapsService';
import {
  fetchDrivingRoute,
  formatDurationMinutes,
  selectRouteOption,
  type ActiveNavigationRoute,
  type PlaceSearchResult,
  type RouteVehicleMode,
} from './src/features/routing/services/routeService';
import { MoreMenuModal } from './src/features/settings/components/MoreMenuModal';
import { useSupabaseSync } from './src/shared/hooks/useSupabaseSync';
import { isSupabaseConfigured, supabase } from './src/shared/lib/supabase';
import { deleteMyAccount, updateMyPrivacyMode } from './src/shared/services/lagoApi';
import { useLagoStore } from './src/shared/store/useLagoStore';
import { colors } from './src/shared/theme/tokens';
import type {
  CustomMyMapData,
  GeoPhotoItem,
  MyMapPin,
  PrivacyMode,
  RecordedTrackPoint,
  VisiblePeerLocation,
  WaypointType,
} from './src/shared/types/lago';

const PRIVACY_LABELS: Record<PrivacyMode, { icon: string; title: string; badgeColor: string }> = {
  live: { icon: '🟢', title: 'Live · Chính xác', badgeColor: colors.emerald },
  blurred: { icon: '🟣', title: 'Blurred · ~750m', badgeColor: colors.purple },
  frozen: { icon: '🧊', title: 'Frozen · Đóng băng', badgeColor: colors.iceBlue },
  sleeping: { icon: '💤', title: 'Sleep · Ngắt GPS', badgeColor: colors.textMuted },
};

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
  const deviceHeading = useLagoStore((s) => s.deviceHeading);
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
  const [compassLocked, setCompassLocked] = useState(false);
  const [activeRoute, setActiveRoute] = useState<ActiveNavigationRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [dismissedAlertKey, setDismissedAlertKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadSavedSoloMyMap().then(async (saved) => {
      if (!saved || !active) return;
      setSoloMyMap(saved);
      // Auto-upgrade legacy unsnapped My Maps onto exact OSM roads so lines never drift off-road
      if (!saved.osm_snapped && saved.lines.length > 0) {
        const snapped = await snapMyMapToOsmRoads(saved);
        if (active) {
          setSoloMyMap(snapped);
          saveSoloMyMap(snapped);
        }
      }
    });
    return () => {
      active = false;
    };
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
  const visiblePrimaryAlert =
    primaryAlert && activeAlertKey !== dismissedAlertKey ? primaryAlert : null;

  const photoClusters: PhotoCluster[] = useMemo(
    () => clusterGeoPhotos(geoPhotos, 5),
    [geoPhotos]
  );
  const selectedClusterPhotos: GeoPhotoItem[] = useMemo(() => {
    if (!selectedClusterId) return [];
    return photoClusters.find((c) => c.id === selectedClusterId)?.photos ?? [];
  }, [photoClusters, selectedClusterId]);

  // Record anti-drift track in memory only for Trip Recap
  useEffect(() => {
    if (!telemetry) return;
    setSessionTrack((prev) => {
      const last =
        prev.length > 0
          ? { lat: prev[prev.length - 1].lat, lng: prev[prev.length - 1].lng }
          : null;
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
      const next = [
        ...prev,
        {
          lat: telemetry.lat,
          lng: telemetry.lng,
          speedKmh: telemetry.speedKmh,
          timestampMs: telemetry.updatedAt,
        },
      ];
      return next.length > 600 ? next.slice(next.length - 600) : next;
    });
  }, [telemetry]);

  const showToast = (msg: string) => setToastMessage(msg);
  const triggerToast = (msg: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    showToast(msg);
  };

  const handleRecenter = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setCompassLocked(false);
    if (telemetry) {
      mapRef.current?.flyTo(telemetry.lng, telemetry.lat, 15.5);
    } else if (peers.length > 0) {
      mapRef.current?.flyTo(peers[0].lng, peers[0].lat, 14);
    } else {
      showToast('Đang bắt tín hiệu GPS...');
    }
  };

  const handleToggleCompassLock = () => {
    if (!telemetry) {
      showToast('Chưa bắt được GPS hiện tại để khóa hướng.');
      return;
    }
    setCompassLocked((prev) => {
      const next = !prev;
      showToast(
        next
          ? '🧭 Đã bật Khóa hướng 3D (xoay theo điện thoại & chế độ xe máy)'
          : '🗺️ Đã tắt Khóa hướng (Bắc ở trên)'
      );
      return next;
    });
  };

  const handleToggleBgTracking = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (bgTrackingEnabled) {
      await setBackgroundDisabledByUser(true);
      await stopBackgroundTracking();
      setBgTrackingEnabled(false);
      showToast('Đã tắt chạy nền GPS (sẽ không tự bật lại)');
    } else {
      await setBackgroundDisabledByUser(false);
      const res = await startBackgroundTracking();
      if (res.ok) {
        setBgTrackingEnabled(true);
        showToast('🛰️ Đã bật chạy nền GPS mặc định tiết kiệm pin');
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
      if (geoPhotos.length > 0) syncPhotoToHomeWidget(geoPhotos[0], telemetry);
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
      await setTripDestination(activeTrip.room.id, place);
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
    if (map.center) mapRef.current?.flyTo(map.center.lng, map.center.lat, 12.2);
    showToast(`🗺️ Đã tải "${map.title}" (${map.lines.length} tuyến · ${map.pins.length} điểm)`);
  };

  const handleSyncConvoyMyMap = async (map: CustomMyMapData) => {
    if (!activeTrip) return;
    await setTripCustomMap(activeTrip.room.id, map);
    onNotifyTripUpdate(activeTrip.room.id);
    await onRefreshCircle();
    if (map.center) mapRef.current?.flyTo(map.center.lng, map.center.lat, 12.2);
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
        nextSos ? '🆘 Đã phát cảnh báo Cần hỗ trợ tới toàn đoàn!' : '✅ Đã tắt cảnh báo hỗ trợ.'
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
      const wp = await addTripWaypoint(activeTrip.room.id, type, telemetry.lat, telemetry.lng);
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

  const privacyMeta = PRIVACY_LABELS[privacyMode];
  const initials = (profile?.display_name || 'B').slice(0, 2).toUpperCase();

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      <LagoMapView
        ref={mapRef}
        selfInitials={initials}
        selfTelemetry={telemetry}
        selfDeviceHeading={deviceHeading}
        compassLocked={compassLocked}
        vehicleMode={vehicleMode}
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
        onSelectMyMapPin={(pin: MyMapPin) => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          handleStartRoute({ lat: pin.lat, lng: pin.lng, name: pin.name });
        }}
      />

      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <MapTopHud
          username={profile?.username}
          onlinePeersCount={peers.length}
          totalFriendsCount={friends.length}
          privacyIcon={privacyMeta.icon}
          privacyBadgeColor={privacyMeta.badgeColor}
          onOpenFriends={() => {
            if (isSupabaseConfigured) setFriendsOpen(true);
          }}
          onRefresh={() => {
            onRefreshCircle();
            showToast('Đã làm mới vị trí bạn bè');
          }}
          onOpenMore={() => setMoreOpen(true)}
        />

        {activeRoute ? (
          <ActiveRouteBanner
            route={activeRoute}
            loading={routeLoading}
            onSwitchVehicle={handleSwitchActiveRouteVehicle}
            onSelectOption={(idx) => setActiveRoute(selectRouteOption(activeRoute, idx))}
            onClear={() => setActiveRoute(null)}
          />
        ) : null}

        {activeTrip ? (
          <ConvoyTopBanners
            activeTrip={activeTrip}
            currentUserId={session?.user?.id ?? null}
            convoySpreadKm={convoySpreadKm}
            sosMembers={sosMembers}
            primaryAlert={visiblePrimaryAlert}
            onOpenTripModal={() => setTripOpen(true)}
            onRouteToSosMember={(member) => {
              const targetPeer = peers.find((p) => p.user_id === member.user_id);
              if (targetPeer) {
                handleStartRoute({
                  lat: targetPeer.lat,
                  lng: targetPeer.lng,
                  name: `Hỗ trợ ${targetPeer.display_name}`,
                });
              }
            }}
            onDismissAlert={() => setDismissedAlertKey(activeAlertKey)}
          />
        ) : null}

        <LiveNotificationBanners
          activeMyMap={activeMyMap}
          hasActiveRoute={Boolean(activeRoute)}
          incomingWalkie={incomingWalkie}
          incomingEmoji={incomingEmoji}
          toastMessage={toastMessage}
          onOpenMyMapDetails={() => {
            setRouteModalTab('mymaps');
            setRouteSearchOpen(true);
          }}
          onPlayWalkie={playWalkieAudio}
          onDismissWalkie={() => setIncomingWalkie(null)}
          onDismissToast={() => setToastMessage(null)}
        />

        <View style={styles.midSpacer} pointerEvents="box-none">
          <MapRightFabs
            hasActiveMyMap={Boolean(activeMyMap)}
            compassLocked={compassLocked}
            deviceHeading={deviceHeading}
            onRecenter={handleRecenter}
            onToggleCompassLock={handleToggleCompassLock}
            onOpenMyMaps={() => {
              setRouteModalTab('mymaps');
              setRouteSearchOpen(true);
            }}
          />
        </View>

        {activeTrip ? (
          <ConvoyQuickStrip
            mySosActive={mySosActive}
            onToggleSos={handleToggleMySos}
            onDropWaypoint={handleDropWaypoint}
          />
        ) : null}

        <PhotoClusterStrip
          clusters={photoClusters}
          onSelectCluster={setSelectedClusterId}
        />

        <TelemetryDock
          speedKmh={telemetry?.speedKmh ?? 0}
          isHighSpeed={telemetry?.isHighSpeed ?? false}
          privacyMode={privacyMode}
          privacyIcon={privacyMeta.icon}
          privacyTitle={privacyMeta.title}
          realtimeConnected={realtimeConnected}
          bgTrackingEnabled={bgTrackingEnabled}
          offlineBufferedCount={offlineBufferedCount}
          lastSyncedAt={lastSyncedAt}
          batteryLevel={batteryLevel}
          isCharging={isCharging}
          incomingRequestCount={incomingRequests.length}
          hasActiveTrip={Boolean(activeTrip)}
          onPressFriends={() => {
            if (!isSupabaseConfigured) {
              triggerToast('Điền mobile/.env Supabase để mở Vòng tròn bạn bè');
              return;
            }
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setFriendsOpen(true);
          }}
          onPressTrip={() => {
            if (!isSupabaseConfigured || !session?.user?.id) {
              triggerToast('Đăng nhập Supabase để tạo/vào phòng lập đoàn');
              return;
            }
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setTripOpen(true);
          }}
          onPressShutter={() => {
            if (!isSupabaseConfigured || !session?.user?.id) {
              triggerToast('Đăng nhập Supabase để chụp & ghim Geo-Photo');
              return;
            }
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            setCameraOpen(true);
          }}
          onPressRecap={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setRecapOpen(true);
          }}
          onPressMore={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setMoreOpen(true);
          }}
        />
      </SafeAreaView>

      {/* Feature Modals */}
      <FriendsFeedModal
        visible={friendsOpen}
        onClose={() => setFriendsOpen(false)}
        onChanged={onRefreshCircle}
        onOpenCamera={() => setCameraOpen(true)}
        onLocateFriend={(friendId) => {
          const found = peers.find((p) => p.user_id === friendId);
          if (!found) return;
          mapRef.current?.flyTo(found.lng, found.lat, 15.5);
          setSelectedPeer(found);
        }}
        onLocatePhoto={(p) => mapRef.current?.flyTo(p.lng, p.lat, 16)}
        onReactNotify={(p, emoji) => {
          showToast(`Đã thả ${emoji} lên ảnh của ${p.sender_name}`);
          if (p.sender_id !== session?.user?.id) onSendLiveEmoji(p.sender_id, emoji);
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
        onVoiceError={showToast}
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
          if (activeTrip?.room.destination) handleStartRoute(activeTrip.room.destination);
        }}
        onSendConvoyVoice={(audioUrl, durationSec) => {
          if (activeTrip) {
            onSendWalkieVoice({ tripRoomId: activeTrip.room.id, audioUrl, durationSec });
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
          if (p.sender_id !== session?.user?.id) onSendLiveEmoji(p.sender_id, emoji);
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
    if (!session) return <AuthScreen />;
    if (!profile) return <ProfileSetupScreen />;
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
  midSpacer: {
    flex: 1,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    paddingBottom: 12,
  },
});

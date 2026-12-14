import { useCallback, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RealtimeChannel } from '@supabase/supabase-js';
import * as Haptics from 'expo-haptics';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  fetchVisiblePeers,
  getMyProfile,
  listFriendsAndRequests,
  syncMyLocation,
} from '../services/lagoApi';
import { getBufferedBreadcrumbCount } from '../../features/map/services/offlineBreadcrumbQueue';
import { isBackgroundTrackingRunning } from '../../features/map/services/backgroundLocationTask';
import { fetchVisibleGeoPhotos } from '../../features/photos/services/photoService';
import { registerPushTokenIfAvailable } from '../services/pushService';
import { fetchMyActiveTrip } from '../../features/convoy/services/tripService';
import { useLagoStore } from '../store/useLagoStore';
import { syncPhotoToHomeWidget } from '../../features/photos/widget/widgetStorage';
import type {
  ActivityType,
  RealtimeEmojiBroadcast,
  RealtimeLocationBroadcast,
  RealtimeWalkieBroadcast,
} from '../types/lago';

const HOT_BROADCAST_INTERVAL_MS = 3_000;
const COLD_DB_SYNC_INTERVAL_MS = 20_000;
const PEER_POLL_INTERVAL_MS = 12_000;
const CACHED_PROFILE_KEY = '@lago:cached_profile_v1';

export function useSupabaseSync() {
  const session = useLagoStore((s) => s.session);
  const profile = useLagoStore((s) => s.profile);
  const telemetry = useLagoStore((s) => s.telemetry);
  const batteryLevel = useLagoStore((s) => s.batteryLevel);
  const isCharging = useLagoStore((s) => s.isCharging);
  const privacyMode = useLagoStore((s) => s.privacyMode);

  const setAuthState = useLagoStore((s) => s.setAuthState);
  const setProfile = useLagoStore((s) => s.setProfile);
  const setProfileLoaded = useLagoStore((s) => s.setProfileLoaded);
  const setSocialData = useLagoStore((s) => s.setSocialData);
  const setPeers = useLagoStore((s) => s.setPeers);
  const setGeoPhotos = useLagoStore((s) => s.setGeoPhotos);
  const setActiveTrip = useLagoStore((s) => s.setActiveTrip);
  const applyPeerBroadcast = useLagoStore((s) => s.applyPeerBroadcast);
  const setLastSyncedAt = useLagoStore((s) => s.setLastSyncedAt);
  const setRealtimeConnected = useLagoStore((s) => s.setRealtimeConnected);
  const setIncomingEmoji = useLagoStore((s) => s.setIncomingEmoji);
  const setIncomingWalkie = useLagoStore((s) => s.setIncomingWalkie);
  const setOfflineBufferedCount = useLagoStore((s) => s.setOfflineBufferedCount);
  const setBgTrackingEnabled = useLagoStore((s) => s.setBgTrackingEnabled);
  const resetOnSignOut = useLagoStore((s) => s.resetOnSignOut);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastBroadcastAtRef = useRef(0);
  const lastColdUploadAtRef = useRef(0);
  const lastActivityRef = useRef<ActivityType | null>(null);

  // 1. Bootstrap Auth session + check background GPS state
  useEffect(() => {
    isBackgroundTrackingRunning().then(setBgTrackingEnabled);
    getBufferedBreadcrumbCount().then(setOfflineBufferedCount);

    if (!isSupabaseConfigured || !supabase) {
      setAuthState(null, true);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) setAuthState(data.session ?? null, true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      if (!nextSession) {
        AsyncStorage.removeItem(CACHED_PROFILE_KEY).catch(() => {});
        resetOnSignOut();
      }
      setAuthState(nextSession, true);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [resetOnSignOut, setAuthState, setBgTrackingEnabled, setOfflineBufferedCount]);

  // 2. Load Profile whenever signed in (instant cache hydration + server verify = zero username screen flash)
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid || !isSupabaseConfigured) {
      setProfile(null);
      setProfileLoaded(true);
      return;
    }

    let cancelled = false;
    setProfileLoaded(false);

    (async () => {
      // Fast-path: hydrate cached profile for this exact userId immediately so map opens with zero flash
      try {
        const cachedRaw = await AsyncStorage.getItem(CACHED_PROFILE_KEY);
        if (!cancelled && cachedRaw) {
          const cached = JSON.parse(cachedRaw) as { id?: string; username?: string };
          if (cached?.id === uid && cached?.username) {
            setProfile(cached as typeof profile);
          }
        }
      } catch {
        // Ignore cache error
      }

      // Authoritative fetch from Supabase
      try {
        const fresh = await getMyProfile(uid);
        if (cancelled) return;
        setProfile(fresh);
        if (fresh) {
          AsyncStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(fresh)).catch(() => {});
          registerPushTokenIfAvailable();
        } else {
          AsyncStorage.removeItem(CACHED_PROFILE_KEY).catch(() => {});
        }
      } catch {
        // If offline and we already hydrated cached profile, stay on map; otherwise finish loading
        if (!cancelled) {
          setProfileLoaded(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, setProfile, setProfileLoaded]);

  // 3. Refresh friends, visible peers, 24h geo-photos & active trip (no live breadcrumb query to save battery & DB quota)
  const refreshCircle = useCallback(async () => {
    const uid = useLagoStore.getState().session?.user?.id;
    if (!uid || !isSupabaseConfigured) return;

    try {
      const [{ friends, incoming }, peers, geoPhotos, activeTrip] =
        await Promise.all([
          listFriendsAndRequests(uid),
          fetchVisiblePeers(),
          fetchVisibleGeoPhotos().catch(() => []),
          fetchMyActiveTrip().catch(() => null),
        ]);
      setSocialData(friends, incoming);
      setPeers(peers);
      setGeoPhotos(geoPhotos);
      setActiveTrip(activeTrip);

      // Dual-Delivery: Keep Android Home Screen Widget synced with newest Geo-Photo
      if (geoPhotos.length > 0) {
        syncPhotoToHomeWidget(geoPhotos[0], useLagoStore.getState().telemetry);
      }
    } catch {
      // Retry on next poll
    }
  }, [setActiveTrip, setGeoPhotos, setPeers, setSocialData]);

  // 4. Poll server state periodically (keeps privacy modes & battery accurate)
  useEffect(() => {
    if (!session?.user?.id || !profile || !isSupabaseConfigured) return;
    refreshCircle();
    const timer = setInterval(refreshCircle, PEER_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [session?.user?.id, profile, refreshCircle]);

  // 5. HOT PATH: Supabase Realtime Broadcast channel (low-latency in-memory)
  useEffect(() => {
    if (!session?.user?.id || !profile || !isSupabaseConfigured || !supabase) return;

    const myId = session.user.id;
    const channel = supabase.channel('lago:live:broadcast', {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'location_ping' }, ({ payload }) => {
        if (payload && typeof payload === 'object') {
          applyPeerBroadcast(payload as RealtimeLocationBroadcast);
        }
      })
      .on('broadcast', { event: 'emoji_ping' }, ({ payload }) => {
        const msg = payload as RealtimeEmojiBroadcast | undefined;
        if (msg && msg.to_user_id === myId) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setIncomingEmoji(msg);
          setTimeout(() => {
            const cur = useLagoStore.getState().incomingEmoji;
            if (cur?.sent_at === msg.sent_at) {
              setIncomingEmoji(null);
            }
          }, 3500);
        }
      })
      .on('broadcast', { event: 'new_geo_photo' }, () => {
        // Trigger immediate refresh so friends see new Geo-Photo Pin within ~1s
        refreshCircle();
      })
      .on('broadcast', { event: 'trip_update' }, () => {
        refreshCircle();
      })
      .on('broadcast', { event: 'walkie_voice' }, ({ payload }) => {
        const voice = payload as RealtimeWalkieBroadcast | undefined;
        if (!voice) return;
        const curTripId = useLagoStore.getState().activeTrip?.room.id ?? null;
        const isDirectForMe = voice.to_user_id === myId;
        const isMyConvoy = Boolean(voice.trip_room_id && voice.trip_room_id === curTripId);
        if (isDirectForMe || isMyConvoy) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setIncomingWalkie(voice);
        }
      })
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    channelRef.current = channel;
    return () => {
      setRealtimeConnected(false);
      channelRef.current = null;
      supabase?.removeChannel(channel);
    };
  }, [session?.user?.id, profile, applyPeerBroadcast, setIncomingEmoji, setRealtimeConnected]);

  // 6. Send Hot Path Broadcast (every 3s when Live) + Cold Path DB Sync (every 20s) + Offline Breadcrumb Queue
  useEffect(() => {
    if (!session?.user?.id || !profile || !telemetry || !isSupabaseConfigured) return;
    if (privacyMode === 'sleeping') return;

    const now = Date.now();
    const myId = session.user.id;

    // 6a. HOT PATH: Only broadcast when user's global privacy is strictly 'live'
    // AND no friend has custom 'blurred'/'frozen' override (prevents any WS leak!)
    const hasRestrictedFriend = useLagoStore
      .getState()
      .friends.some((f) => f.custom_privacy === 'blurred' || f.custom_privacy === 'frozen');

    if (
      privacyMode === 'live' &&
      !hasRestrictedFriend &&
      channelRef.current &&
      now - lastBroadcastAtRef.current >= HOT_BROADCAST_INTERVAL_MS
    ) {
      lastBroadcastAtRef.current = now;
      const packet: RealtimeLocationBroadcast = {
        user_id: myId,
        lat: telemetry.lat,
        lng: telemetry.lng,
        speed_kmh: telemetry.speedKmh,
        heading: telemetry.heading,
        activity_type: telemetry.activityType,
        battery_level: batteryLevel,
        is_charging: isCharging,
        updated_at: new Date(telemetry.updatedAt).toISOString(),
      };
      channelRef.current.send({
        type: 'broadcast',
        event: 'location_ping',
        payload: packet,
      });
    }

    // 6b. COLD PATH: Persist live_locations every 20s or on activity change (still <-> riding)
    const activityChanged =
      lastActivityRef.current !== null && lastActivityRef.current !== telemetry.activityType;
    if (activityChanged || now - lastColdUploadAtRef.current >= COLD_DB_SYNC_INTERVAL_MS) {
      lastColdUploadAtRef.current = now;
      lastActivityRef.current = telemetry.activityType;

      syncMyLocation(telemetry, batteryLevel, isCharging)
        .then(() => setLastSyncedAt(Date.now()))
        .catch(() => {
          lastColdUploadAtRef.current = now - COLD_DB_SYNC_INTERVAL_MS / 2;
        });
    }
  }, [
    session?.user?.id,
    profile,
    telemetry,
    batteryLevel,
    isCharging,
    privacyMode,
    setLastSyncedAt,
  ]);

  const sendLiveEmoji = useCallback((toUserId: string, emoji: string) => {
    const state = useLagoStore.getState();
    const myId = state.session?.user?.id;
    const myName = state.profile?.display_name ?? 'Bạn bè';
    if (!myId || !channelRef.current) return;

    const payload: RealtimeEmojiBroadcast = {
      from_user_id: myId,
      from_name: myName,
      to_user_id: toUserId,
      emoji,
      sent_at: new Date().toISOString(),
    };
    channelRef.current.send({
      type: 'broadcast',
      event: 'emoji_ping',
      payload,
    });
  }, []);

  const notifyNewGeoPhoto = useCallback((photoId: string) => {
    if (!channelRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'new_geo_photo',
      payload: { photo_id: photoId, sent_at: new Date().toISOString() },
    });
  }, []);

  const notifyTripUpdate = useCallback((roomId: string) => {
    if (!channelRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'trip_update',
      payload: { room_id: roomId, sent_at: new Date().toISOString() },
    });
  }, []);

  const sendWalkieVoice = useCallback(
    (opts: {
      toUserId?: string | null;
      tripRoomId?: string | null;
      audioUrl: string;
      durationSec: number;
    }) => {
      const state = useLagoStore.getState();
      const myId = state.session?.user?.id;
      const myName = state.profile?.display_name ?? 'Đồng đội';
      if (!myId || !channelRef.current) return;

      const payload: RealtimeWalkieBroadcast = {
        id: `wk_${Date.now()}`,
        from_user_id: myId,
        from_name: myName,
        to_user_id: opts.toUserId ?? null,
        trip_room_id: opts.tripRoomId ?? null,
        audio_url: opts.audioUrl,
        duration_sec: opts.durationSec,
        sent_at: new Date().toISOString(),
      };
      channelRef.current.send({
        type: 'broadcast',
        event: 'walkie_voice',
        payload,
      });
    },
    []
  );

  return {
    refreshCircle,
    sendLiveEmoji,
    notifyNewGeoPhoto,
    notifyTripUpdate,
    sendWalkieVoice,
  };
}

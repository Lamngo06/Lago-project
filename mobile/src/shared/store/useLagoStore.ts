import type { Session } from '@supabase/supabase-js';
import type { LngLat } from '@maplibre/maplibre-react-native';
import { create } from 'zustand';
import type {
  ActiveTripState,
  FilteredTelemetry,
  FriendItem,
  GeoPhotoItem,
  IncomingFriendRequest,
  PrivacyMode,
  RealtimeEmojiBroadcast,
  RealtimeLocationBroadcast,
  RealtimeWalkieBroadcast,
  TripWaypoint,
  UserProfile,
  VisiblePeerLocation,
} from '../types/lago';

interface LagoState {
  // Auth & Profile (M1)
  authReady: boolean;
  profileLoaded: boolean;
  session: Session | null;
  profile: UserProfile | null;

  // Device Telemetry & Background Engine (M0 / M3)
  privacyMode: PrivacyMode;
  telemetry: FilteredTelemetry | null;
  deviceHeading: number | null;
  batteryLevel: number | null;
  isCharging: boolean;
  locationPermission: 'unknown' | 'granted' | 'denied';
  bgTrackingEnabled: boolean;
  offlineBufferedCount: number;

  // Daily Circle, Live Peers, Geo-Photos, Trip Mode & Breadcrumb Trails (M1-M7)
  friends: FriendItem[];
  incomingRequests: IncomingFriendRequest[];
  peers: VisiblePeerLocation[];
  geoPhotos: GeoPhotoItem[];
  activeTrip: ActiveTripState | null;
  trailsByUser: Record<string, LngLat[]>;
  lastSyncedAt: number | null;
  realtimeConnected: boolean;
  incomingEmoji: RealtimeEmojiBroadcast | null;
  incomingWalkie: RealtimeWalkieBroadcast | null;

  // Setters
  setAuthState: (session: Session | null, authReady?: boolean) => void;
  setProfile: (profile: UserProfile | null) => void;
  setProfileLoaded: (loaded: boolean) => void;
  setPrivacyMode: (mode: PrivacyMode) => void;
  setTelemetry: (telemetry: FilteredTelemetry) => void;
  setDeviceHeading: (heading: number | null) => void;
  setBattery: (level: number | null, isCharging: boolean) => void;
  setLocationPermission: (status: 'unknown' | 'granted' | 'denied') => void;
  setBgTrackingEnabled: (enabled: boolean) => void;
  setOfflineBufferedCount: (count: number) => void;
  setSocialData: (friends: FriendItem[], incomingRequests: IncomingFriendRequest[]) => void;
  setPeers: (peers: VisiblePeerLocation[]) => void;
  setGeoPhotos: (photos: GeoPhotoItem[]) => void;
  prependGeoPhoto: (photo: GeoPhotoItem) => void;
  updateGeoPhotoReactions: (photoId: string, reactions: Record<string, number>) => void;
  setActiveTrip: (trip: ActiveTripState | null) => void;
  prependTripWaypoint: (wp: TripWaypoint) => void;
  setTrailsByUser: (trails: Record<string, LngLat[]>) => void;
  appendTrailPoint: (userId: string, pt: LngLat) => void;
  applyPeerBroadcast: (payload: RealtimeLocationBroadcast) => void;
  setLastSyncedAt: (ts: number | null) => void;
  setRealtimeConnected: (connected: boolean) => void;
  setIncomingEmoji: (payload: RealtimeEmojiBroadcast | null) => void;
  setIncomingWalkie: (payload: RealtimeWalkieBroadcast | null) => void;
  resetOnSignOut: () => void;
}

const MAX_TRAIL_POINTS_PER_USER = 160;

export const useLagoStore = create<LagoState>((set) => ({
  authReady: false,
  profileLoaded: false,
  session: null,
  profile: null,
  privacyMode: 'live',
  telemetry: null,
  deviceHeading: null,
  batteryLevel: null,
  isCharging: false,
  locationPermission: 'unknown',
  bgTrackingEnabled: false,
  offlineBufferedCount: 0,
  friends: [],
  incomingRequests: [],
  peers: [],
  geoPhotos: [],
  activeTrip: null,
  trailsByUser: {},
  lastSyncedAt: null,
  realtimeConnected: false,
  incomingEmoji: null,
  incomingWalkie: null,

  setAuthState: (session, authReady = true) =>
    set((prev) => ({
      session,
      authReady,
      // Reset profileLoaded whenever switching to a new user or signing out
      profileLoaded:
        !session
          ? true
          : prev.session?.user?.id === session.user.id
            ? prev.profileLoaded
            : false,
    })),
  setProfile: (profile) =>
    set((prev) => ({
      profile,
      profileLoaded: true,
      privacyMode:
        prev.privacyMode === 'sleeping'
          ? 'sleeping'
          : (profile?.privacy_mode ?? prev.privacyMode),
    })),
  setProfileLoaded: (profileLoaded) => set({ profileLoaded }),
  setPrivacyMode: (privacyMode) => set({ privacyMode }),
  setTelemetry: (telemetry) => set({ telemetry }),
  setDeviceHeading: (deviceHeading) => set({ deviceHeading }),
  setBattery: (batteryLevel, isCharging) => set({ batteryLevel, isCharging }),
  setLocationPermission: (locationPermission) => set({ locationPermission }),
  setBgTrackingEnabled: (bgTrackingEnabled) => set({ bgTrackingEnabled }),
  setOfflineBufferedCount: (offlineBufferedCount) => set({ offlineBufferedCount }),
  setSocialData: (friends, incomingRequests) => set({ friends, incomingRequests }),
  setPeers: (peers) => set({ peers }),
  setGeoPhotos: (geoPhotos) => set({ geoPhotos }),
  prependGeoPhoto: (photo) =>
    set((state) => {
      const filtered = state.geoPhotos.filter((p) => p.id !== photo.id);
      return { geoPhotos: [photo, ...filtered].slice(0, 60) };
    }),
  updateGeoPhotoReactions: (photoId, reactions) =>
    set((state) => ({
      geoPhotos: state.geoPhotos.map((p) =>
        p.id === photoId ? { ...p, reactions } : p
      ),
    })),
  setActiveTrip: (activeTrip) => set({ activeTrip }),
  prependTripWaypoint: (wp) =>
    set((state) => {
      if (!state.activeTrip || state.activeTrip.room.id !== wp.room_id) return state;
      const filtered = state.activeTrip.waypoints.filter((w) => w.id !== wp.id);
      return {
        activeTrip: {
          ...state.activeTrip,
          waypoints: [wp, ...filtered],
        },
      };
    }),
  setTrailsByUser: (trailsByUser) => set({ trailsByUser }),
  appendTrailPoint: (userId, pt) =>
    set((state) => {
      const existing = state.trailsByUser[userId] ?? [];
      const next = [...existing, pt];
      const trimmed =
        next.length > MAX_TRAIL_POINTS_PER_USER
          ? next.slice(next.length - MAX_TRAIL_POINTS_PER_USER)
          : next;
      return {
        trailsByUser: {
          ...state.trailsByUser,
          [userId]: trimmed,
        },
      };
    }),
  applyPeerBroadcast: (payload) =>
    set((state) => {
      // Only update known peers whose server-resolved privacy is 'live'
      const idx = state.peers.findIndex(
        (p) => p.user_id === payload.user_id && p.effective_privacy === 'live'
      );
      if (idx === -1) return state;

      const updatedPeers = [...state.peers];
      updatedPeers[idx] = {
        ...updatedPeers[idx],
        lat: payload.lat,
        lng: payload.lng,
        speed_kmh: payload.speed_kmh,
        heading: payload.heading,
        activity_type: payload.activity_type,
        battery_level: payload.battery_level,
        is_charging: payload.is_charging,
        updated_at: payload.updated_at,
      };

      const existingTrail = state.trailsByUser[payload.user_id] ?? [];
      const nextTrail: LngLat[] = [...existingTrail, [payload.lng, payload.lat]];
      const trimmedTrail =
        nextTrail.length > MAX_TRAIL_POINTS_PER_USER
          ? nextTrail.slice(nextTrail.length - MAX_TRAIL_POINTS_PER_USER)
          : nextTrail;

      return {
        peers: updatedPeers,
        trailsByUser: {
          ...state.trailsByUser,
          [payload.user_id]: trimmedTrail,
        },
      };
    }),
  setLastSyncedAt: (lastSyncedAt) => set({ lastSyncedAt }),
  setRealtimeConnected: (realtimeConnected) => set({ realtimeConnected }),
  setIncomingEmoji: (incomingEmoji) => set({ incomingEmoji }),
  setIncomingWalkie: (incomingWalkie) => set({ incomingWalkie }),
  resetOnSignOut: () =>
    set({
      session: null,
      profile: null,
      profileLoaded: false,
      friends: [],
      incomingRequests: [],
      peers: [],
      geoPhotos: [],
      activeTrip: null,
      trailsByUser: {},
      lastSyncedAt: null,
      realtimeConnected: false,
      incomingEmoji: null,
      incomingWalkie: null,
      privacyMode: 'live',
    }),
}));

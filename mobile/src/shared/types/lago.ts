export type PrivacyMode = 'live' | 'blurred' | 'frozen' | 'sleeping';
export type ServerPrivacyMode = 'live' | 'blurred' | 'frozen';
export type CustomPrivacy = 'default' | 'live' | 'blurred' | 'frozen';
export type ActivityType = 'still' | 'walking' | 'riding' | 'sleeping';
export type WaypointType = 'fuel' | 'rest' | 'hazard' | 'traffic' | 'meetup';

export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  privacy_mode: ServerPrivacyMode;
  frozen_at: string | null;
}

export interface FriendItem {
  friend_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  custom_privacy: CustomPrivacy;
}

export interface IncomingFriendRequest {
  requester_id: string;
  username: string;
  display_name: string;
  created_at: string;
}

export interface TelemetrySample {
  lat: number;
  lng: number;
  /** Raw speed from GPS in m/s (can be null or negative on some devices) */
  rawSpeedMs: number | null;
  heading: number | null;
  accuracyM: number | null;
  timestampMs: number;
}

export interface FilteredTelemetry {
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number | null;
  activityType: ActivityType;
  isHighSpeed: boolean;
  accuracyM: number | null;
  updatedAt: number;
}

/** Matches return type of Postgres RPC public.get_visible_locations() */
export interface VisiblePeerLocation {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  effective_privacy: ServerPrivacyMode;
  lat: number;
  lng: number;
  blur_radius_m: number;
  speed_kmh: number | null;
  heading: number | null;
  activity_type: ActivityType;
  battery_level: number | null;
  is_charging: boolean;
  updated_at: string;
  shared_trip_room_id: string | null;
}

export interface BreadcrumbPoint {
  lat: number;
  lng: number;
  speed_kmh: number;
  recorded_at: string;
  trip_room_id?: string | null;
}

export interface PeerBreadcrumbRow {
  user_id: string;
  lat: number;
  lng: number;
  speed_kmh: number;
  recorded_at: string;
}

export interface RealtimeLocationBroadcast {
  user_id: string;
  lat: number;
  lng: number;
  speed_kmh: number;
  heading: number | null;
  activity_type: ActivityType;
  battery_level: number | null;
  is_charging: boolean;
  updated_at: string;
}

export interface RealtimeEmojiBroadcast {
  from_user_id: string;
  from_name: string;
  to_user_id: string;
  emoji: string;
  sent_at: string;
}

export interface GeoPhotoItem {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_username: string;
  image_url: string;
  thumb_url: string;
  lat: number;
  lng: number;
  speed_at_capture: number | null;
  location_name: string | null;
  show_telemetry: boolean;
  created_at: string;
  expires_at: string;
  reactions: Record<string, number>;
}

export interface TripDestination {
  name: string;
  lat: number;
  lng: number;
}

export interface MyMapLine {
  id: string;
  name: string;
  /** Array of [lng, lat] */
  coordinates: [number, number][];
}

export interface MyMapPin {
  id: string;
  name: string;
  description: string | null;
  lat: number;
  lng: number;
}

export interface CustomMyMapData {
  title: string;
  source_url: string;
  lines: MyMapLine[];
  pins: MyMapPin[];
  center: { lat: number; lng: number } | null;
  synced_at: string;
  osm_snapped?: boolean;
}

export interface TripRoom {
  id: string;
  room_code: string;
  title: string;
  host_id: string;
  status: 'active' | 'ended';
  separation_alert_m: number;
  destination?: TripDestination | null;
  custom_map?: CustomMyMapData | null;
  started_at: string;
  last_activity_at: string;
}

export interface TripMember {
  user_id: string;
  role: 'host' | 'sweep' | 'member';
  display_name: string;
  username: string;
  sos_active?: boolean;
  sos_note?: string | null;
  sos_at?: string | null;
  joined_at: string;
}

export interface TripWaypoint {
  id: string;
  room_id: string;
  creator_id: string;
  creator_name: string;
  waypoint_type: WaypointType;
  note: string | null;
  lat: number;
  lng: number;
  created_at: string;
  expires_at: string;
}

export interface ActiveTripState {
  room: TripRoom;
  members: TripMember[];
  waypoints: TripWaypoint[];
}

export interface ConvoyAlert {
  user_id: string;
  display_name: string;
  kind: 'separated' | 'stopped';
  distanceKm: number;
  message: string;
}

export interface RealtimeWalkieBroadcast {
  id: string;
  from_user_id: string;
  from_name: string;
  to_user_id: string | null; // Null when broadcast to entire trip room
  trip_room_id: string | null;
  audio_url: string;
  duration_sec: number;
  sent_at: string;
}

export interface RecordedTrackPoint {
  lat: number;
  lng: number;
  speedKmh: number;
  timestampMs: number;
}

export interface TripRecapPhoto {
  id: string;
  image_url: string;
  thumb_url: string;
  lat: number;
  lng: number;
  speed_at_capture: number | null;
  location_name: string | null;
  created_at: string;
}

export interface TripRecapItem {
  id: string;
  title: string;
  trip_room_id: string | null;
  member_count?: number;
  distance_km: number;
  max_speed_kmh: number;
  avg_speed_kmh: number;
  duration_sec: number;
  started_at: string;
  ended_at: string;
  /** Array of [lng, lat] */
  route_coords: [number, number][];
  photos: TripRecapPhoto[];
}

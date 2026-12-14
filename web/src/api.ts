import { createClient } from '@supabase/supabase-js';
import type {
  ActiveNavigationRoute,
  ActiveTripState,
  CustomPrivacy,
  FriendItem,
  GeoPhotoItem,
  IncomingFriendRequest,
  LiveTelemetry,
  PhotoCluster,
  PlaceSearchResult,
  ServerPrivacyMode,
  TripRecapItem,
  TripRoom,
  TripWaypoint,
  UserProfile,
  VisiblePeerLocation,
  WaypointType,
} from './types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabaseAnonKey && !supabaseUrl.includes('your-project-id')
);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export function formatError(err: unknown, fallback = 'Đã xảy ra lỗi.'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null) {
    const e = err as { message?: string; code?: string; details?: string };
    const parts = [e.code ? `[${e.code}]` : null, e.message, e.details].filter(Boolean);
    if (parts.length > 0) return parts.join(' — ');
  }
  return fallback;
}

export function normalizeUsername(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '');
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function shouldRecordTrailPoint(
  last: { lat: number; lng: number } | null,
  next: { lat: number; lng: number; speedKmh: number; accuracyM: number | null }
): boolean {
  if (next.accuracyM != null && next.accuracyM > 25) return false;
  if (!last) return next.speedKmh >= 5 || (next.accuracyM != null && next.accuracyM <= 15);
  const movedKm = haversineKm(last.lat, last.lng, next.lat, next.lng);
  if (movedKm > 1.5) return false;
  if (next.speedKmh >= 5) return movedKm >= 0.025;
  return movedKm >= 0.045 && (next.accuracyM == null || next.accuracyM <= 18);
}

export async function fetchDrivingRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number; name: string }
): Promise<ActiveNavigationRoute> {
  const fallbackDist = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const fallbackMin = Math.max(1, Math.round((fallbackDist / 32) * 60));
  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('OSRM error');
    const json = (await res.json()) as {
      routes?: Array<{ distance: number; duration: number; geometry: { coordinates: [number, number][] } }>;
    };
    const r = json.routes?.[0];
    if (!r?.geometry?.coordinates?.length) throw new Error('No route');
    return {
      destinationName: to.name,
      destinationLat: to.lat,
      destinationLng: to.lng,
      coordinates: r.geometry.coordinates,
      distanceKm: Math.round((r.distance / 1000) * 10) / 10,
      durationMin: Math.max(1, Math.round(r.duration / 60)),
      isRoadMatched: true,
    };
  } catch {
    return {
      destinationName: to.name,
      destinationLat: to.lat,
      destinationLng: to.lng,
      coordinates: [[from.lng, from.lat], [to.lng, to.lat]],
      distanceKm: Math.round(fallbackDist * 10) / 10,
      durationMin: fallbackMin,
      isRoadMatched: false,
    };
  }
}

export async function searchVietnamPlaces(query: string): Promise<PlaceSearchResult[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=vn&accept-language=vi&limit=6&q=${encodeURIComponent(clean)}`
  );
  if (!res.ok) return [];
  const rows = (await res.json()) as Array<{ place_id: number; name?: string; display_name: string; lat: string; lon: string }>;
  return rows.map((r) => {
    const parts = r.display_name.split(',').map((s) => s.trim());
    return {
      id: String(r.place_id),
      name: r.name || parts[0] || clean,
      subtitle: parts.slice(1, 4).join(', '),
      lat: Number(r.lat),
      lng: Number(r.lon),
    };
  });
}

export function clusterGeoPhotos(photos: GeoPhotoItem[], radiusMeters = 5): PhotoCluster[] {
  const radiusKm = radiusMeters / 1000;
  const sorted = [...photos].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const clusters: PhotoCluster[] = [];

  for (const photo of sorted) {
    let matched: PhotoCluster | null = null;
    for (const c of clusters) {
      if (haversineKm(c.lat, c.lng, photo.lat, photo.lng) <= radiusKm) {
        matched = c;
        break;
      }
    }
    const reacts = Object.values(photo.reactions || {}).reduce((s, n) => s + n, 0);
    if (matched) {
      matched.photos.push(photo);
      matched.totalReactions += reacts;
    } else {
      clusters.push({
        id: photo.id,
        lat: photo.lat,
        lng: photo.lng,
        photos: [photo],
        totalReactions: reacts,
      });
    }
  }
  return clusters;
}

export function formatTimeAgo(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  return `${Math.floor(diffMin / 60)} giờ trước`;
}

function reqClient() {
  if (!supabase) throw new Error('Thiếu VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY trong web/.env');
  return supabase;
}

// ---------------- AUTH & PROFILE ----------------

export async function getMyProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await reqClient()
    .from('users')
    .select('id, username, display_name, avatar_url, privacy_mode, frozen_at')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as UserProfile | null;
}

export async function createMyProfile(rawUsername: string, displayName: string): Promise<UserProfile> {
  const username = normalizeUsername(rawUsername);
  if (username.length < 3) throw new Error('Username cần ít nhất 3 ký tự không dấu.');
  const { data, error } = await reqClient().rpc('create_my_profile', {
    p_username: username,
    p_display_name: displayName.trim() || username,
  });
  if (error) throw new Error(formatError(error, 'Không thể tạo hồ sơ.'));
  const row = Array.isArray(data) ? data[0] : data;
  return row as UserProfile;
}

export async function updateMyPrivacy(userId: string, mode: ServerPrivacyMode): Promise<UserProfile> {
  const { data, error } = await reqClient()
    .from('users')
    .update({ privacy_mode: mode })
    .eq('id', userId)
    .select('id, username, display_name, avatar_url, privacy_mode, frozen_at')
    .single();
  if (error) throw error;
  return data as UserProfile;
}

// ---------------- TELEMETRY & BREADCRUMBS ----------------

export async function syncMyLocation(t: LiveTelemetry, battery: number | null, charging: boolean) {
  const { error } = await reqClient().rpc('upsert_live_location', {
    p_lat: t.lat,
    p_lng: t.lng,
    p_speed_kmh: t.speedKmh,
    p_heading: t.heading,
    p_accuracy_m: t.accuracyM,
    p_activity_type: t.activityType,
    p_battery_level: battery,
    p_is_charging: charging,
  });
  if (error) throw error;
}

export async function fetchVisiblePeers(): Promise<VisiblePeerLocation[]> {
  const { data, error } = await reqClient().rpc('get_visible_locations');
  if (error) throw error;
  return (data ?? []) as VisiblePeerLocation[];
}

export async function fetchRecentBreadcrumbs(hours = 2) {
  const { data, error } = await reqClient().rpc('get_recent_breadcrumbs', { p_hours: hours });
  if (error) return [];
  return (data ?? []) as Array<{ user_id: string; lat: number; lng: number }>;
}

// ---------------- FRIENDS ----------------

export async function listFriendsAndRequests(myId: string): Promise<{
  friends: FriendItem[];
  incoming: IncomingFriendRequest[];
}> {
  const client = reqClient();
  const [accRes, incRes] = await Promise.all([
    client.from('friendships').select('friend_id, custom_privacy').eq('user_id', myId).eq('status', 'accepted'),
    client.from('friendships').select('user_id, created_at').eq('friend_id', myId).eq('status', 'pending'),
  ]);
  if (accRes.error) throw accRes.error;
  if (incRes.error) throw incRes.error;

  const ids = Array.from(
    new Set([
      ...(accRes.data ?? []).map((r) => r.friend_id as string),
      ...(incRes.data ?? []).map((r) => r.user_id as string),
    ])
  );
  const map = new Map<string, { username: string; display_name: string; avatar_url: string | null }>();
  if (ids.length > 0) {
    const { data: users } = await client
      .from('users')
      .select('id, username, display_name, avatar_url')
      .in('id', ids);
    for (const u of users ?? []) {
      map.set(u.id as string, {
        username: u.username as string,
        display_name: u.display_name as string,
        avatar_url: (u.avatar_url as string | null) ?? null,
      });
    }
  }

  return {
    friends: (accRes.data ?? []).map((r) => {
      const p = map.get(r.friend_id as string);
      return {
        friend_id: r.friend_id as string,
        username: p?.username ?? 'user',
        display_name: p?.display_name ?? 'Bạn bè',
        avatar_url: p?.avatar_url ?? null,
        custom_privacy: (r.custom_privacy as CustomPrivacy) ?? 'default',
      };
    }),
    incoming: (incRes.data ?? []).map((r) => {
      const p = map.get(r.user_id as string);
      return {
        requester_id: r.user_id as string,
        username: p?.username ?? 'user',
        display_name: p?.display_name ?? 'Người dùng mới',
        created_at: r.created_at as string,
      };
    }),
  };
}

export async function sendFriendRequestByUsername(myId: string, raw: string): Promise<string> {
  const username = normalizeUsername(raw.replace(/^@/, ''));
  if (!username) throw new Error('Hãy nhập @username.');
  const client = reqClient();
  const { data: target, error } = await client
    .from('users')
    .select('id, display_name')
    .eq('username', username)
    .maybeSingle();
  if (error) throw error;
  if (!target) throw new Error(`Không tìm thấy @${username}.`);
  if (target.id === myId) throw new Error('Không thể tự kết bạn với chính mình.');
  const { error: insErr } = await client.from('friendships').upsert(
    { user_id: myId, friend_id: target.id, status: 'pending', custom_privacy: 'default' },
    { onConflict: 'user_id,friend_id' }
  );
  if (insErr) throw insErr;
  return target.display_name as string;
}

export async function acceptFriendRequest(requesterId: string) {
  const { error } = await reqClient().rpc('accept_friend_request', { p_requester_id: requesterId });
  if (error) throw new Error(formatError(error));
}

export async function setFriendPrivacy(myId: string, friendId: string, privacy: CustomPrivacy) {
  const { error } = await reqClient()
    .from('friendships')
    .update({ custom_privacy: privacy, updated_at: new Date().toISOString() })
    .eq('user_id', myId)
    .eq('friend_id', friendId);
  if (error) throw error;
}

export async function removeFriend(targetId: string) {
  const { error } = await reqClient().rpc('remove_friendship', { p_target_id: targetId });
  if (error) throw error;
}

// ---------------- GEO-PHOTOS ----------------

export async function fetchVisibleGeoPhotos(): Promise<GeoPhotoItem[]> {
  const { data, error } = await reqClient().rpc('get_visible_geo_photos');
  if (error) return [];
  return (data ?? []) as GeoPhotoItem[];
}

export async function togglePhotoReaction(photoId: string, emoji: string): Promise<Record<string, number>> {
  const { data, error } = await reqClient().rpc('toggle_photo_reaction', {
    p_photo_id: photoId,
    p_emoji: emoji,
  });
  if (error) throw error;
  return (data ?? {}) as Record<string, number>;
}

async function compressCanvasBlob(source: HTMLCanvasElement, maxSize: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxSize / Math.max(source.width, source.height));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(source.width * scale));
  out.height = Math.max(1, Math.round(source.height * scale));
  const ctx = out.getContext('2d')!;
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return await new Promise<Blob>((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('Không nén được ảnh'))), 'image/jpeg', quality);
  });
}

export async function publishGeoPhotoFromCanvas(params: {
  userId: string;
  canvas: HTMLCanvasElement;
  lat: number;
  lng: number;
  speedKmh: number;
  showTelemetry: boolean;
  tripRoomId?: string | null;
}): Promise<GeoPhotoItem> {
  const client = reqClient();
  const ts = Date.now();

  const [fullBlob, thumbBlob] = await Promise.all([
    compressCanvasBlob(params.canvas, 1080, 0.74),
    compressCanvasBlob(params.canvas, 360, 0.64),
  ]);

  const fullPath = `${params.userId}/${ts}_full.jpg`;
  const thumbPath = `${params.userId}/${ts}_thumb.jpg`;

  const [upFull, upThumb] = await Promise.all([
    client.storage.from('geo-photos').upload(fullPath, fullBlob, { contentType: 'image/jpeg' }),
    client.storage.from('geo-photos').upload(thumbPath, thumbBlob, { contentType: 'image/jpeg' }),
  ]);
  if (upFull.error) throw new Error(formatError(upFull.error, 'Lỗi tải ảnh lên Storage.'));
  if (upThumb.error) throw new Error(formatError(upThumb.error, 'Lỗi tải thumbnail lên Storage.'));

  const imageUrl = client.storage.from('geo-photos').getPublicUrl(fullPath).data.publicUrl;
  const thumbUrl = client.storage.from('geo-photos').getPublicUrl(thumbPath).data.publicUrl;

  const { data, error } = await client.rpc('create_geo_photo', {
    p_image_url: imageUrl,
    p_thumb_url: thumbUrl,
    p_lat: params.lat,
    p_lng: params.lng,
    p_speed_at_capture: params.showTelemetry ? params.speedKmh : null,
    p_location_name: `${params.lat.toFixed(4)}, ${params.lng.toFixed(4)}`,
    p_show_telemetry: params.showTelemetry,
    p_trip_room_id: params.tripRoomId ?? null,
  });
  if (error) throw new Error(formatError(error, 'Lỗi lưu Geo-Photo.'));
  const row = Array.isArray(data) ? data[0] : data;
  return row as GeoPhotoItem;
}

// ---------------- TRIP / CONVOY & RECAPS ----------------

export async function fetchMyActiveTrip(): Promise<ActiveTripState | null> {
  const { data, error } = await reqClient().rpc('get_my_active_trip');
  if (error || !data) return null;
  return data as ActiveTripState;
}

export async function createTripRoom(title: string, separationAlertM = 2000): Promise<TripRoom> {
  const { data, error } = await reqClient().rpc('create_trip_room', {
    p_title: title.trim() || 'Chuyến đi cuối tuần',
    p_separation_alert_m: separationAlertM,
  });
  if (error) throw new Error(formatError(error));
  return (Array.isArray(data) ? data[0] : data) as TripRoom;
}

export async function joinTripRoom(rawCode: string): Promise<TripRoom> {
  const code = rawCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
  if (code.length !== 6) throw new Error('Mã phòng gồm đúng 6 ký tự.');
  const { data, error } = await reqClient().rpc('join_trip_room_by_code', { p_room_code: code });
  if (error) throw new Error(formatError(error));
  return (Array.isArray(data) ? data[0] : data) as TripRoom;
}

export async function dropTripWaypoint(roomId: string, type: WaypointType, lat: number, lng: number): Promise<TripWaypoint> {
  const { data, error } = await reqClient().rpc('add_trip_waypoint', {
    p_room_id: roomId,
    p_type: type,
    p_lat: lat,
    p_lng: lng,
    p_note: null,
  });
  if (error) throw new Error(formatError(error));
  return data as TripWaypoint;
}

export async function setTripSweep(roomId: string, targetUserId: string) {
  const { error } = await reqClient().rpc('set_trip_sweep', {
    p_room_id: roomId,
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(formatError(error));
}

export async function setTripDestination(
  roomId: string,
  dest: { name: string; lat: number; lng: number } | null
) {
  const { error } = await reqClient().rpc('set_trip_destination', {
    p_room_id: roomId,
    p_name: dest?.name ?? null,
    p_lat: dest?.lat ?? null,
    p_lng: dest?.lng ?? null,
  });
  if (error) throw new Error(formatError(error));
}

export async function toggleTripSos(roomId: string, active: boolean, note?: string) {
  const { error } = await reqClient().rpc('toggle_trip_sos', {
    p_room_id: roomId,
    p_active: active,
    p_note: note ?? null,
  });
  if (error) throw new Error(formatError(error));
}

export function computeConvoySpreadKm(
  activeTrip: ActiveTripState | null,
  selfId: string | null,
  selfTelemetry: LiveTelemetry | null,
  peers: VisiblePeerLocation[]
): number | null {
  if (!activeTrip || activeTrip.members.length < 2) return null;
  const peerMap = new Map(peers.map((p) => [p.user_id, p]));
  const getPos = (uid: string) => {
    if (uid === selfId && selfTelemetry) return { lat: selfTelemetry.lat, lng: selfTelemetry.lng };
    const p = peerMap.get(uid);
    return p ? { lat: p.lat, lng: p.lng } : null;
  };
  const hostPos = getPos(activeTrip.room.host_id);
  if (!hostPos) return null;
  const sweep = activeTrip.members.find((m) => m.role === 'sweep');
  if (sweep) {
    const sp = getPos(sweep.user_id);
    if (sp) return haversineKm(hostPos.lat, hostPos.lng, sp.lat, sp.lng);
  }
  let maxD = 0;
  let found = false;
  for (const m of activeTrip.members) {
    if (m.user_id === activeTrip.room.host_id) continue;
    const p = getPos(m.user_id);
    if (p) {
      found = true;
      maxD = Math.max(maxD, haversineKm(hostPos.lat, hostPos.lng, p.lat, p.lng));
    }
  }
  return found ? maxD : null;
}

export async function leaveOrEndTrip(roomId: string, endForAll: boolean) {
  const { error } = await reqClient().rpc('leave_or_end_trip_room', {
    p_room_id: roomId,
    p_end_for_all: endForAll,
  });
  if (error) throw new Error(formatError(error));
}

export async function fetchMyTripRecaps(): Promise<TripRecapItem[]> {
  const { data, error } = await reqClient().rpc('get_my_trip_recaps');
  if (error) return [];
  return Array.isArray(data) ? (data as TripRecapItem[]) : [];
}

export async function saveTripRecap(params: {
  title: string;
  coords: [number, number][];
  distanceKm: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  durationSec: number;
  startedAt: string;
  endedAt: string;
  tripRoomId?: string | null;
}) {
  const { error } = await reqClient().rpc('save_trip_recap', {
    p_title: params.title,
    p_points: params.coords,
    p_distance_km: params.distanceKm,
    p_max_speed_kmh: params.maxSpeedKmh,
    p_avg_speed_kmh: params.avgSpeedKmh,
    p_duration_sec: params.durationSec,
    p_started_at: params.startedAt,
    p_ended_at: params.endedAt,
    p_trip_room_id: params.tripRoomId ?? null,
  });
  if (error) throw new Error(formatError(error));
}

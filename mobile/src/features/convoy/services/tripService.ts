import { supabase } from '../../../shared/lib/supabase';
import type {
  ActiveTripState,
  ConvoyAlert,
  CustomMyMapData,
  FilteredTelemetry,
  TripRoom,
  TripWaypoint,
  VisiblePeerLocation,
  WaypointType,
} from '../../../shared/types/lago';
import { formatError } from '../../../shared/services/lagoApi';
import { haversineKm } from '../../map/services/telemetryFilter';

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase chưa được cấu hình.');
  }
  return supabase;
}

/** Extracts clean 6-character PIN from raw input or `lago://trip/XXXXXX` QR deep link */
export function extractTripCode(raw: string): string {
  const trimmed = raw.trim();
  const deepLinkMatch = trimmed.match(/lago:\/\/trip\/([A-Za-z0-9]{6})/i);
  if (deepLinkMatch) return deepLinkMatch[1].toUpperCase();
  return trimmed.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
}

export async function createTripRoom(
  title: string,
  separationAlertM = 2000
): Promise<TripRoom> {
  const client = requireClient();
  const { data, error } = await client.rpc('create_trip_room', {
    p_title: title.trim() || 'Chuyến đi mới',
    p_separation_alert_m: separationAlertM,
  });
  if (error) throw new Error(formatError(error, 'Không thể tạo phòng chuyến đi.'));
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Không nhận được thông tin phòng vừa tạo.');
  return row as TripRoom;
}

export async function joinTripRoomByCode(rawCode: string): Promise<TripRoom> {
  const client = requireClient();
  const code = extractTripCode(rawCode);
  if (code.length !== 6) {
    throw new Error('Mã phòng phải gồm đúng 6 ký tự (hoặc quét mã QR Lago).');
  }

  const { data, error } = await client.rpc('join_trip_room_by_code', {
    p_room_code: code,
  });
  if (error) throw new Error(formatError(error, 'Không thể tham gia chuyến đi.'));
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('Mã phòng không tồn tại hoặc chuyến đi đã kết thúc.');
  return row as TripRoom;
}

export async function fetchMyActiveTrip(): Promise<ActiveTripState | null> {
  const client = requireClient();
  const { data, error } = await client.rpc('get_my_active_trip');
  if (error) throw error;
  if (!data) return null;
  return data as ActiveTripState;
}

export async function addTripWaypoint(
  roomId: string,
  type: WaypointType,
  lat: number,
  lng: number,
  note?: string
): Promise<TripWaypoint> {
  const client = requireClient();
  const { data, error } = await client.rpc('add_trip_waypoint', {
    p_room_id: roomId,
    p_type: type,
    p_lat: lat,
    p_lng: lng,
    p_note: note ?? null,
  });
  if (error) throw new Error(formatError(error, 'Không thể ghim điểm cảnh báo.'));
  return data as TripWaypoint;
}

export const LAGO_WEB_APP_URL = 'https://web-ten-eta-trj34e1gsa.vercel.app';

export function buildTripInviteLink(roomCode: string): string {
  return `${LAGO_WEB_APP_URL}/?trip=${roomCode.toUpperCase()}`;
}

export async function setTripSweep(roomId: string, targetUserId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('set_trip_sweep', {
    p_room_id: roomId,
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(formatError(error, 'Không thể chỉ định Chốt đoàn.'));
}

export async function setTripDestination(
  roomId: string,
  dest: { name: string; lat: number; lng: number } | null
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('set_trip_destination', {
    p_room_id: roomId,
    p_name: dest?.name ?? null,
    p_lat: dest?.lat ?? null,
    p_lng: dest?.lng ?? null,
  });
  if (error) throw new Error(formatError(error, 'Không thể cập nhật Điểm tập kết.'));
}

export async function setTripCustomMap(
  roomId: string,
  customMap: CustomMyMapData | null
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('set_trip_custom_map', {
    p_room_id: roomId,
    p_custom_map: customMap,
  });
  if (error) throw new Error(formatError(error, 'Không thể đồng bộ Google My Maps cho đoàn.'));
}

export async function toggleTripSos(
  roomId: string,
  active: boolean,
  note?: string
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('toggle_trip_sos', {
    p_room_id: roomId,
    p_active: active,
    p_note: note ?? null,
  });
  if (error) throw new Error(formatError(error, 'Không thể gửi tín hiệu hỗ trợ.'));
}

/**
 * Computes convoy formation spread (Lead <-> Sweep or Lead <-> farthest rider) in km.
 */
export function computeConvoySpreadKm(
  activeTrip: ActiveTripState | null,
  selfId: string | null,
  selfTelemetry: FilteredTelemetry | null,
  peers: VisiblePeerLocation[]
): number | null {
  if (!activeTrip || activeTrip.members.length < 2) return null;
  const peerMap = new Map(peers.map((p) => [p.user_id, p]));

  const resolvePos = (uid: string): { lat: number; lng: number } | null => {
    if (uid === selfId && selfTelemetry) {
      return { lat: selfTelemetry.lat, lng: selfTelemetry.lng };
    }
    const p = peerMap.get(uid);
    return p ? { lat: p.lat, lng: p.lng } : null;
  };

  const hostPos = resolvePos(activeTrip.room.host_id);
  if (!hostPos) return null;

  const sweepMember = activeTrip.members.find((m) => m.role === 'sweep');
  if (sweepMember) {
    const sweepPos = resolvePos(sweepMember.user_id);
    if (sweepPos) return haversineKm(hostPos.lat, hostPos.lng, sweepPos.lat, sweepPos.lng);
  }

  let maxDist = 0;
  let foundAny = false;
  for (const m of activeTrip.members) {
    if (m.user_id === activeTrip.room.host_id) continue;
    const pos = resolvePos(m.user_id);
    if (pos) {
      foundAny = true;
      maxDist = Math.max(maxDist, haversineKm(hostPos.lat, hostPos.lng, pos.lat, pos.lng));
    }
  }
  return foundAny ? maxDist : null;
}

export async function leaveOrEndTripRoom(
  roomId: string,
  endForAll: boolean
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('leave_or_end_trip_room', {
    p_room_id: roomId,
    p_end_for_all: endForAll,
  });
  if (error) throw new Error(formatError(error, 'Không thể rời hoặc kết thúc chuyến đi.'));
}

/**
 * Checks Convoy formation safety:
 * 1) Separation alert: member distance from host exceeds room.separation_alert_m (default 2km)
 * 2) Unusual stop alert: member stopped (< 3 km/h) for >= 6 minutes while >= 400m behind host
 */
export function detectConvoyAnomalies(
  activeTrip: ActiveTripState | null,
  selfId: string | null,
  selfTelemetry: FilteredTelemetry | null,
  peers: VisiblePeerLocation[]
): ConvoyAlert[] {
  if (!activeTrip) return [];

  const { room, members } = activeTrip;
  const thresholdKm = room.separation_alert_m / 1000;
  const peerMap = new Map(peers.map((p) => [p.user_id, p]));

  // Resolve host reference coordinate (either self if host, or peer location of host)
  let hostPos: { lat: number; lng: number } | null = null;
  if (room.host_id === selfId && selfTelemetry) {
    hostPos = { lat: selfTelemetry.lat, lng: selfTelemetry.lng };
  } else {
    const hostPeer = peerMap.get(room.host_id);
    if (hostPeer) hostPos = { lat: hostPeer.lat, lng: hostPeer.lng };
  }
  if (!hostPos) return [];

  const alerts: ConvoyAlert[] = [];

  for (const m of members) {
    if (m.user_id === room.host_id) continue;

    let pos: { lat: number; lng: number; speedKmh: number; updatedAtMs: number } | null = null;
    if (m.user_id === selfId && selfTelemetry) {
      pos = {
        lat: selfTelemetry.lat,
        lng: selfTelemetry.lng,
        speedKmh: selfTelemetry.speedKmh,
        updatedAtMs: selfTelemetry.updatedAt,
      };
    } else {
      const p = peerMap.get(m.user_id);
      if (p) {
        pos = {
          lat: p.lat,
          lng: p.lng,
          speedKmh: p.speed_kmh ?? 0,
          updatedAtMs: new Date(p.updated_at).getTime(),
        };
      }
    }

    if (!pos) continue;

    const distKm = haversineKm(hostPos.lat, hostPos.lng, pos.lat, pos.lng);
    const staleMin = Math.max(0, Math.floor((Date.now() - pos.updatedAtMs) / 60_000));

    if (distKm > thresholdKm) {
      alerts.push({
        user_id: m.user_id,
        display_name: m.display_name,
        kind: 'separated',
        distanceKm: distKm,
        message: `${m.display_name} đang tách đoàn ${distKm.toFixed(1)} km (> ${thresholdKm.toFixed(1)} km)`,
      });
    } else if (distKm >= 0.4 && pos.speedKmh < 3 && staleMin >= 6) {
      alerts.push({
        user_id: m.user_id,
        display_name: m.display_name,
        kind: 'stopped',
        distanceKm: distKm,
        message: `${m.display_name} dừng bất thường (${staleMin}p) cách đoàn ${distKm.toFixed(1)} km`,
      });
    }
  }

  return alerts;
}

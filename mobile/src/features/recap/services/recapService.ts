import { supabase } from '../../../shared/lib/supabase';
import type {
  GeoPhotoItem,
  RecordedTrackPoint,
  TripRecapItem,
} from '../../../shared/types/lago';
import { formatError } from '../../../shared/services/lagoApi';
import { haversineKm } from '../../map/services/telemetryFilter';

export interface ComputedTripStats {
  distanceKm: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  durationSec: number;
  startedAtIso: string;
  endedAtIso: string;
  routeCoords: [number, number][];
}

/**
 * Computes total distance, max speed, avg speed, and duration from recorded track points.
 */
export function computeTripStats(points: RecordedTrackPoint[]): ComputedTripStats {
  if (points.length === 0) {
    const nowIso = new Date().toISOString();
    return {
      distanceKm: 0,
      maxSpeedKmh: 0,
      avgSpeedKmh: 0,
      durationSec: 0,
      startedAtIso: nowIso,
      endedAtIso: nowIso,
      routeCoords: [],
    };
  }

  let distanceKm = 0;
  let maxSpeedKmh = 0;
  let movingSpeedSum = 0;
  let movingSpeedCount = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.speedKmh > maxSpeedKmh) maxSpeedKmh = p.speedKmh;
    if (p.speedKmh >= 3) {
      movingSpeedSum += p.speedKmh;
      movingSpeedCount += 1;
    }
    if (i > 0) {
      const prev = points[i - 1];
      const seg = haversineKm(prev.lat, prev.lng, p.lat, p.lng);
      // Ignore single-step GPS teleport glitches > 2km
      if (seg < 2) distanceKm += seg;
    }
  }

  const startMs = points[0].timestampMs;
  const endMs = points[points.length - 1].timestampMs;
  const durationSec = Math.max(1, Math.round((endMs - startMs) / 1000));
  const avgSpeedKmh =
    movingSpeedCount > 0
      ? movingSpeedSum / movingSpeedCount
      : durationSec > 0
        ? (distanceKm / durationSec) * 3600
        : 0;

  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    maxSpeedKmh: Math.round(maxSpeedKmh),
    avgSpeedKmh: Math.round(avgSpeedKmh),
    durationSec,
    startedAtIso: new Date(startMs).toISOString(),
    endedAtIso: new Date(endMs).toISOString(),
    routeCoords: points.map((p) => [p.lng, p.lat]),
  };
}

/**
 * Product Spec Auto Trip Detection rule:
 * Automatically recognizes a trip when continuous travel > 5 km followed by >= 30 min stopped.
 */
export function shouldAutoCreateTrip(
  points: RecordedTrackPoint[],
  stoppedMinutes: number
): boolean {
  if (points.length < 2 || stoppedMinutes < 30) return false;
  const stats = computeTripStats(points);
  return stats.distanceKm > 5;
}

export function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins}p`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${h}h${rem < 10 ? `0${rem}` : rem}p` : `${h}h`;
}

function requireClient() {
  if (!supabase) throw new Error('Supabase chưa được cấu hình.');
  return supabase;
}

export async function saveTripRecapToServer(params: {
  title: string;
  stats: ComputedTripStats;
  tripRoomId?: string | null;
}): Promise<string> {
  const client = requireClient();
  const { data, error } = await client.rpc('save_trip_recap', {
    p_title: params.title,
    p_points: params.stats.routeCoords,
    p_distance_km: params.stats.distanceKm,
    p_max_speed_kmh: params.stats.maxSpeedKmh,
    p_avg_speed_kmh: params.stats.avgSpeedKmh,
    p_duration_sec: params.stats.durationSec,
    p_started_at: params.stats.startedAtIso,
    p_ended_at: params.stats.endedAtIso,
    p_trip_room_id: params.tripRoomId ?? null,
  });

  if (error) throw new Error(formatError(error, 'Không thể lưu thẻ hành trình.'));
  return data as string;
}

export async function fetchMyTripRecaps(): Promise<TripRecapItem[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('get_my_trip_recaps');
  if (error) throw error;
  return Array.isArray(data) ? (data as TripRecapItem[]) : [];
}

export async function deleteTripRecap(recapId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('delete_trip_recap', { p_recap_id: recapId });
  if (error) throw new Error(formatError(error, 'Không thể xóa thẻ hành trình.'));
}

/**
 * Generates a ready-to-preview 9:16 sample Trip Recap (using user's real recent photos if available)
 * so users can test exporting & sharing right away even before riding > 5km.
 */
export function buildSampleRecap(recentPhotos: GeoPhotoItem[]): TripRecapItem {
  const now = Date.now();
  return {
    id: 'sample_recap_9x16',
    title: 'Chiều Quận 1 → Cầu Thủ Thiêm',
    trip_room_id: null,
    distance_km: 14.8,
    max_speed_kmh: 68,
    avg_speed_kmh: 36,
    duration_sec: 2460,
    started_at: new Date(now - 2460 * 1000).toISOString(),
    ended_at: new Date(now).toISOString(),
    route_coords: [
      [106.696, 10.772],
      [106.701, 10.775],
      [106.705, 10.779],
      [106.709, 10.785],
      [106.716, 10.788],
      [106.723, 10.783],
      [106.731, 10.778],
      [106.736, 10.784],
    ],
    photos: recentPhotos.slice(0, 3).map((p) => ({
      id: p.id,
      image_url: p.image_url,
      thumb_url: p.thumb_url,
      lat: p.lat,
      lng: p.lng,
      speed_at_capture: p.speed_at_capture,
      location_name: p.location_name,
      created_at: p.created_at,
    })),
  };
}

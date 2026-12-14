import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import * as Location from 'expo-location';
import { supabase } from '../../../shared/lib/supabase';
import type { GeoPhotoItem } from '../../../shared/types/lago';
import { formatError } from '../../../shared/services/lagoApi';

const STORAGE_BUCKET = 'geo-photos';

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase chưa được cấu hình.');
  }
  return supabase;
}

/**
 * Reverse geocodes a human-friendly street / district label using native Android/iOS geocoder ($0).
 */
export async function resolveLocationLabel(lat: number, lng: number): Promise<string> {
  try {
    const places = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    if (places && places.length > 0) {
      const p = places[0];
      const parts = [p.street || p.name, p.district || p.subregion || p.city].filter(
        (v): v is string => Boolean(v && v.trim())
      );
      if (parts.length > 0) {
        return Array.from(new Set(parts)).slice(0, 2).join(' · ');
      }
    }
  } catch {
    // Fallback below if offline or geocoder unavailable
  }
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

async function uriToArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  return await response.arrayBuffer();
}

export interface PublishGeoPhotoInput {
  userId: string;
  localUri: string;
  lat: number;
  lng: number;
  speedKmh: number;
  showTelemetry: boolean;
  locationName?: string;
  tripRoomId?: string | null;
}

/**
 * Compresses photo into full (~120KB) + thumb (~20KB for M5 Widget),
 * uploads to Supabase Storage, and persists PostGIS Geo-Photo record (24h TTL).
 */
export async function publishGeoPhoto(input: PublishGeoPhotoInput): Promise<GeoPhotoItem> {
  const client = requireClient();
  const ts = Date.now();

  // 1. Compress full image + thumbnail in parallel
  const [fullImg, thumbImg, resolvedLabel] = await Promise.all([
    manipulateAsync(input.localUri, [{ resize: { width: 1080 } }], {
      compress: 0.72,
      format: SaveFormat.JPEG,
    }),
    manipulateAsync(input.localUri, [{ resize: { width: 360 } }], {
      compress: 0.62,
      format: SaveFormat.JPEG,
    }),
    input.locationName
      ? Promise.resolve(input.locationName)
      : resolveLocationLabel(input.lat, input.lng),
  ]);

  const fullPath = `${input.userId}/${ts}_full.jpg`;
  const thumbPath = `${input.userId}/${ts}_thumb.jpg`;

  // 2. Read local files as ArrayBuffer & upload to Storage
  const [fullBuf, thumbBuf] = await Promise.all([
    uriToArrayBuffer(fullImg.uri),
    uriToArrayBuffer(thumbImg.uri),
  ]);

  const [fullUpload, thumbUpload] = await Promise.all([
    client.storage.from(STORAGE_BUCKET).upload(fullPath, fullBuf, {
      contentType: 'image/jpeg',
      upsert: false,
    }),
    client.storage.from(STORAGE_BUCKET).upload(thumbPath, thumbBuf, {
      contentType: 'image/jpeg',
      upsert: false,
    }),
  ]);

  if (fullUpload.error) {
    throw new Error(formatError(fullUpload.error, 'Không thể tải ảnh lên Storage.'));
  }
  if (thumbUpload.error) {
    throw new Error(formatError(thumbUpload.error, 'Không thể tải thumbnail lên Storage.'));
  }

  const imageUrl = client.storage.from(STORAGE_BUCKET).getPublicUrl(fullPath).data.publicUrl;
  const thumbUrl = client.storage.from(STORAGE_BUCKET).getPublicUrl(thumbPath).data.publicUrl;

  // 3. Persist Geo-Photo row via PostGIS RPC
  const { data, error } = await client.rpc('create_geo_photo', {
    p_image_url: imageUrl,
    p_thumb_url: thumbUrl,
    p_lat: input.lat,
    p_lng: input.lng,
    p_speed_at_capture: input.showTelemetry ? input.speedKmh : null,
    p_location_name: resolvedLabel,
    p_show_telemetry: input.showTelemetry,
    p_trip_room_id: input.tripRoomId ?? null,
  });

  if (error) {
    throw new Error(formatError(error, 'Không thể lưu Geo-Photo vào cơ sở dữ liệu.'));
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new Error('Không nhận được phản hồi ảnh mới từ server.');
  }
  return row as GeoPhotoItem;
}

export async function fetchVisibleGeoPhotos(): Promise<GeoPhotoItem[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('get_visible_geo_photos');
  if (error) throw error;
  return (data ?? []) as GeoPhotoItem[];
}

export async function toggleGeoPhotoReaction(
  photoId: string,
  emoji: string
): Promise<Record<string, number>> {
  const client = requireClient();
  const { data, error } = await client.rpc('toggle_photo_reaction', {
    p_photo_id: photoId,
    p_emoji: emoji,
  });
  if (error) throw new Error(formatError(error, 'Không thể thả cảm xúc.'));
  return (data ?? {}) as Record<string, number>;
}
